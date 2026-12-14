-- =============================================================================
-- SISTEMA CERO VALES CASINO — ESQUEMA POSTGRESQL / SUPABASE (2026)
-- Incluye bloqueo atómico antifraude (Candado 1: No-repetición / Candado 2: Cupo)
-- y publicación en Supabase Realtime para sincronización < 1 seg Oficina <-> Casino
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Categorías (Las ~6 hojas del antiguo Excel: Oro Verde Packing, Fundo, Contratistas...)
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text not null unique,
  color text not null default '#059669',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 2. Áreas por Categoría (Oficina, Mantención, Riego, Selección, Cuadrilla 1...)
create table if not exists public.areas (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  name text not null,
  code text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (category_id, name)
);

-- 3. Pases QR Permanentes (Nominales con RUT/Carnet, Numerados para Contratistas o Capataz)
create table if not exists public.qr_passes (
  id uuid primary key default gen_random_uuid(),
  qr_token text not null unique,
  category_id uuid not null references public.categories(id) on delete cascade,
  area_id uuid not null references public.areas(id) on delete cascade,
  label text not null, -- Nombre del trabajador o "Pase #01"
  rut text,            -- RUT normalizado (ej: 12345678-9) compatible con QR de Carnet Chileno
  pass_type text not null check (pass_type in ('personal', 'numbered', 'supervisor')),
  default_meal text check (default_meal in ('almuerzo', 'colacion')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_qr_passes_rut on public.qr_passes(rut) where rut is not null;
create index if not exists idx_qr_passes_area on public.qr_passes(area_id);

-- 4. Cupos Diarios cargados desde el Excel de la Secretaria
create table if not exists public.daily_quotas (
  id uuid primary key default gen_random_uuid(),
  quota_date date not null,
  area_id uuid not null references public.areas(id) on delete cascade,
  almuerzo_limit int not null default 0 check (almuerzo_limit >= 0),
  colacion_limit int not null default 0 check (colacion_limit >= 0),
  almuerzo_used int not null default 0 check (almuerzo_used >= 0),
  colacion_used int not null default 0 check (colacion_used >= 0),
  updated_at timestamptz not null default now(),
  unique (quota_date, area_id)
);

create index if not exists idx_daily_quotas_date on public.daily_quotas(quota_date);

-- 5. Registro de Consumos Escaneados en Puerta del Casino
create table if not exists public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  quota_date date not null,
  scanned_at timestamptz not null default now(),
  area_id uuid not null references public.areas(id) on delete cascade,
  pass_id uuid references public.qr_passes(id) on delete set null,
  pass_label text not null,
  meal_type text not null check (meal_type in ('almuerzo', 'colacion')),
  quantity int not null default 1 check (quantity >= 1),
  notes text
);

create index if not exists idx_meal_logs_date on public.meal_logs(quota_date);

-- CANDADO 1 A NIVEL MOTOR SQL: Un pase individual jamás puede escanearse 2 veces el mismo día
create unique index if not exists idx_unique_individual_pass_per_day
  on public.meal_logs (quota_date, pass_id)
  where pass_id is not null and quantity = 1;

-- =============================================================================
-- FUNCIÓN RPC TRANSACCIONAL ATÓMICA (CANDADO 1 + CANDADO 2 CON ROW LOCKING)
-- Evita condiciones de carrera incluso si hay 2 celulares escaneando en paralelo
-- =============================================================================
create or replace function public.consume_meal_atomic(
  p_quota_date date,
  p_area_id uuid,
  p_pass_id uuid,
  p_pass_label text,
  p_meal_type text,
  p_quantity int default 1,
  p_notes text default null
) returns jsonb
language plpgsql
security definer
as $$
declare
  v_quota public.daily_quotas%rowtype;
  v_existing_log public.meal_logs%rowtype;
  v_remaining int;
  v_new_log_id uuid;
begin
  -- 1. Verificar Candado 1 (No repetición del mismo QR individual en el día)
  if p_pass_id is not null and p_quantity = 1 then
    select * into v_existing_log
    from public.meal_logs
    where quota_date = p_quota_date and pass_id = p_pass_id and quantity = 1
    limit 1;

    if found then
      return jsonb_build_object(
        'ok', false,
        'code', 'ALREADY_USED',
        'used_at', v_existing_log.scanned_at,
        'used_meal', v_existing_log.meal_type
      );
    end if;
  end if;

  -- 2. Bloquear fila del cupo del área (FOR UPDATE) y verificar Candado 2 (Saldo disponible)
  select * into v_quota
  from public.daily_quotas
  where quota_date = p_quota_date and area_id = p_area_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'code', 'NO_QUOTA_FOR_AREA'
    );
  end if;

  if p_meal_type = 'almuerzo' then
    v_remaining := v_quota.almuerzo_limit - v_quota.almuerzo_used;
    if v_remaining < p_quantity then
      return jsonb_build_object(
        'ok', false,
        'code', 'QUOTA_EXHAUSTED',
        'limit', v_quota.almuerzo_limit,
        'used', v_quota.almuerzo_used
      );
    end if;

    update public.daily_quotas
    set almuerzo_used = almuerzo_used + p_quantity,
        updated_at = now()
    where id = v_quota.id;
    v_remaining := v_remaining - p_quantity;
  else
    v_remaining := v_quota.colacion_limit - v_quota.colacion_used;
    if v_remaining < p_quantity then
      return jsonb_build_object(
        'ok', false,
        'code', 'QUOTA_EXHAUSTED',
        'limit', v_quota.colacion_limit,
        'used', v_quota.colacion_used
      );
    end if;

    update public.daily_quotas
    set colacion_used = colacion_used + p_quantity,
        updated_at = now()
    where id = v_quota.id;
    v_remaining := v_remaining - p_quantity;
  end if;

  -- 3. Insertar registro auditable
  insert into public.meal_logs (
    quota_date, area_id, pass_id, pass_label, meal_type, quantity, notes
  ) values (
    p_quota_date, p_area_id, p_pass_id, p_pass_label, p_meal_type, p_quantity, p_notes
  ) returning id into v_new_log_id;

  return jsonb_build_object(
    'ok', true,
    'log_id', v_new_log_id,
    'remaining', v_remaining
  );
end;
$$;

-- Habilitar Realtime
alter publication supabase_realtime add table public.daily_quotas;
alter publication supabase_realtime add table public.meal_logs;

-- Políticas RLS básicas (ajustar con roles autenticados en producción)
alter table public.categories enable row level security;
alter table public.areas enable row level security;
alter table public.qr_passes enable row level security;
alter table public.daily_quotas enable row level security;
alter table public.meal_logs enable row level security;

create policy "Acceso operativo lectura/escritura" on public.categories for all using (true) with check (true);
create policy "Acceso operativo lectura/escritura" on public.areas for all using (true) with check (true);
create policy "Acceso operativo lectura/escritura" on public.qr_passes for all using (true) with check (true);
create policy "Acceso operativo lectura/escritura" on public.daily_quotas for all using (true) with check (true);
create policy "Acceso operativo lectura/escritura" on public.meal_logs for all using (true) with check (true);
