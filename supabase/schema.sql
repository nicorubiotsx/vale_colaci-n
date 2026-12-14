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
-- 6. USUARIOS Y ROLES (admin = oficina/secretaria, portero = celular casino,
--    casino = concesionario, solo lectura de reportes)
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text check (role in ('admin', 'portero', 'casino')), -- NULL = sin acceso hasta que un admin lo asigne
  created_at timestamptz not null default now()
);

-- Rol del usuario conectado (security definer evita recursión en las políticas RLS)
create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

-- Crea el perfil automáticamente al crear un usuario en Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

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
set search_path = public
as $$
declare
  v_quota public.daily_quotas%rowtype;
  v_existing_log public.meal_logs%rowtype;
  v_remaining int;
  v_new_log_id uuid;
begin
  -- 0. Solo administración y portería pueden descontar raciones
  if coalesce(public.current_app_role(), '') not in ('admin', 'portero') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;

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

revoke all on function public.consume_meal_atomic(date, uuid, uuid, text, text, int, text) from public, anon;
grant execute on function public.consume_meal_atomic(date, uuid, uuid, text, text, int, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Deshacer / corregir un registro de consumo de comida de forma atómica
-- ---------------------------------------------------------------------------
create or replace function public.undo_meal_log_atomic(
  p_log_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_app_role();
  v_log public.meal_logs%rowtype;
begin
  if v_role not in ('admin', 'portero') then
    return jsonb_build_object(
      'ok', false,
      'code', 'FORBIDDEN',
      'message', 'Solo administración o portería pueden deshacer registros.'
    );
  end if;

  select *
  into v_log
  from public.meal_logs
  where id = p_log_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'code', 'NOT_FOUND',
      'message', 'El registro ya fue eliminado o no existe.'
    );
  end if;

  if v_role = 'portero' and now() - v_log.scanned_at > interval '90 seconds' then
    return jsonb_build_object(
      'ok', false,
      'code', 'WINDOW_EXPIRED',
      'message', 'Solo puedes deshacer un escaneo dentro de los primeros 60 segundos.'
    );
  end if;

  update public.daily_quotas
  set
    almuerzo_used = case
      when v_log.meal_type = 'almuerzo' then greatest(0, almuerzo_used - v_log.quantity)
      else almuerzo_used
    end,
    colacion_used = case
      when v_log.meal_type = 'colacion' then greatest(0, colacion_used - v_log.quantity)
      else colacion_used
    end
  where quota_date = v_log.quota_date
    and area_id = v_log.area_id;

  delete from public.meal_logs where id = p_log_id;

  return jsonb_build_object(
    'ok', true,
    'meal_type', v_log.meal_type,
    'quantity', v_log.quantity,
    'pass_label', v_log.pass_label
  );
end;
$$;

revoke all on function public.undo_meal_log_atomic(uuid) from public, anon;
grant execute on function public.undo_meal_log_atomic(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Ping anti-pausa para Vercel Cron (Supabase free tier)
-- ---------------------------------------------------------------------------
create or replace function public.keepalive_ping()
returns boolean
language sql
security definer
set search_path = public
as $$
  select true;
$$;

grant execute on function public.keepalive_ping() to anon, authenticated;

-- Habilitar Realtime (idempotente: se puede volver a ejecutar el script)
do $$
begin
  alter publication supabase_realtime add table public.daily_quotas;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.meal_logs;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.qr_passes;
exception when duplicate_object then null;
end $$;

-- =============================================================================
-- POLÍTICAS RLS POR ROL
--   admin   -> lee y modifica todo
--   portero -> lee cupos/pases; descuenta SOLO vía consume_meal_atomic
--   casino  -> solo lectura de cupos y consumos (sin RUT de trabajadores)
--   anon    -> sin acceso
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.areas enable row level security;
alter table public.qr_passes enable row level security;
alter table public.daily_quotas enable row level security;
alter table public.meal_logs enable row level security;

-- Eliminar políticas abiertas de la versión anterior
drop policy if exists "Acceso operativo lectura/escritura" on public.categories;
drop policy if exists "Acceso operativo lectura/escritura" on public.areas;
drop policy if exists "Acceso operativo lectura/escritura" on public.qr_passes;
drop policy if exists "Acceso operativo lectura/escritura" on public.daily_quotas;
drop policy if exists "Acceso operativo lectura/escritura" on public.meal_logs;

-- profiles
drop policy if exists "perfil propio o admin" on public.profiles;
create policy "perfil propio o admin" on public.profiles for select to authenticated
  using (id = auth.uid() or public.current_app_role() = 'admin');
drop policy if exists "admin gestiona perfiles" on public.profiles;
create policy "admin gestiona perfiles" on public.profiles for update to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

-- categories / areas / daily_quotas: lectura para cualquier rol, escritura solo admin
drop policy if exists "lectura con rol" on public.categories;
create policy "lectura con rol" on public.categories for select to authenticated
  using (public.current_app_role() is not null);
drop policy if exists "admin escribe" on public.categories;
create policy "admin escribe" on public.categories for all to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

drop policy if exists "lectura con rol" on public.areas;
create policy "lectura con rol" on public.areas for select to authenticated
  using (public.current_app_role() is not null);
drop policy if exists "admin escribe" on public.areas;
create policy "admin escribe" on public.areas for all to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

drop policy if exists "lectura con rol" on public.daily_quotas;
create policy "lectura con rol" on public.daily_quotas for select to authenticated
  using (public.current_app_role() is not null);
drop policy if exists "admin escribe" on public.daily_quotas;
create policy "admin escribe" on public.daily_quotas for all to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

-- qr_passes: contiene RUT -> solo admin y portería
drop policy if exists "lectura admin y porteria" on public.qr_passes;
create policy "lectura admin y porteria" on public.qr_passes for select to authenticated
  using (public.current_app_role() in ('admin', 'portero'));
drop policy if exists "admin escribe" on public.qr_passes;
create policy "admin escribe" on public.qr_passes for all to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

-- meal_logs: solo lectura; las inserciones pasan por consume_meal_atomic
drop policy if exists "lectura con rol" on public.meal_logs;
create policy "lectura con rol" on public.meal_logs for select to authenticated
  using (public.current_app_role() is not null);

-- =============================================================================
-- ALTA DE USUARIOS (hacer en el panel de Supabase):
--   1. Authentication -> Sign In / Providers -> desactivar "Allow new users to sign up"
--   2. Authentication -> Users -> Add user (correo + contraseña, marcar Auto Confirm)
--   3. Asignar rol en SQL Editor, por ejemplo:
--      update public.profiles set role = 'admin'   where email = 'tu-correo@empresa.cl';
--      update public.profiles set role = 'portero' where email = 'porteria@empresa.cl';
--      update public.profiles set role = 'casino'  where email = 'casino@empresa.cl';
-- =============================================================================
