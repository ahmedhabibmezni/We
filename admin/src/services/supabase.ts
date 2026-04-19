import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

// Admin UI uses anon key only — privileged data is fetched through the backend
// /api/admin/* routes (which use serviceRole on the server side).
export const supabase = createClient(supabaseUrl, supabaseAnonKey);
