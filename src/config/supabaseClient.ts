import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { envConfig } from './env';

export const supabaseClient: SupabaseClient | null =
  envConfig.isCloudEnabled && envConfig.supabaseUrl && envConfig.supabaseAnonKey
    ? createClient(envConfig.supabaseUrl, envConfig.supabaseAnonKey)
    : null;
