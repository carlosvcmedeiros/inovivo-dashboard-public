import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Primeiro tenta via .env de Vite. Se ausente, cai no window.SUPABASE_CONFIG
const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const envAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const cfg = (typeof window !== 'undefined' ? (window as any).SUPABASE_CONFIG : undefined) || {};
const url = envUrl || (cfg?.url as string | undefined);
const anonKey = envAnonKey || (cfg?.anonKey as string | undefined);

export const hasSupabase = Boolean(url && anonKey);
export const supabase: SupabaseClient | null = hasSupabase ? createClient(url!, anonKey!) : null;