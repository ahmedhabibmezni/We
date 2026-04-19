import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY!;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment');
}

// RULE: All wallet and transaction operations MUST use supabaseAdmin (serviceRole).
// The serviceRole key bypasses RLS — this is intentional for financial operations
// that need to read/write across users (e.g. tontine payouts debit all members
// and credit the recipient in a single atomic SQL function call).
// NEVER expose this client or its key to the frontend.
export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

// Use supabaseAnon only for operations that must respect RLS:
// - Verifying a user JWT token
// - Reading public tontine listings
// - Any operation where you want Supabase to enforce row-level ownership
export const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

// Default export kept as admin for backwards-compat with existing route stubs.
// Prefer explicit supabaseAdmin / supabaseAnon imports in new code.
export const supabase = supabaseAdmin;
