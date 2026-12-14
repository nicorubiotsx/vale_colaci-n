export interface AppEnvConfig {
  readonly supabaseUrl: string | null;
  readonly supabaseAnonKey: string | null;
  readonly isCloudEnabled: boolean;
}

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const envConfig: AppEnvConfig = {
  supabaseUrl: rawUrl.length > 0 ? rawUrl : null,
  supabaseAnonKey: rawKey.length > 0 ? rawKey : null,
  isCloudEnabled: rawUrl.length > 0 && rawKey.length > 0,
};
