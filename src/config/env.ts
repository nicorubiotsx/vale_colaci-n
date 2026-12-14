export interface AppEnvConfig {
  readonly supabaseUrl: string | null;
  readonly supabaseAnonKey: string | null;
  readonly isCloudEnabled: boolean;
  readonly adminPin: string;
}

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';
const rawPin = (import.meta.env.VITE_ADMIN_PIN as string | undefined)?.trim() ?? '1234';

export const envConfig: AppEnvConfig = {
  supabaseUrl: rawUrl.length > 0 ? rawUrl : null,
  supabaseAnonKey: rawKey.length > 0 ? rawKey : null,
  isCloudEnabled: rawUrl.length > 0 && rawKey.length > 0,
  adminPin: rawPin.length > 0 ? rawPin : '1234',
};
