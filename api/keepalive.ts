import { handleSchedule } from '@vercel/schedules';

function getEnvVar(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name];
}

export const POST = handleSchedule(async () => {
  const supabaseUrl = getEnvVar('SUPABASE_URL') ?? getEnvVar('VITE_SUPABASE_URL');
  const supabaseKey = getEnvVar('SUPABASE_ANON_KEY') ?? getEnvVar('VITE_SUPABASE_ANON_KEY');

  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY para keepalive.');
  }

  const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/keepalive_ping`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });

  if (!response.ok) {
    const bodyText = await response.text();
    throw new Error(`Keepalive RPC falló (${response.status}): ${bodyText}`);
  }
});
