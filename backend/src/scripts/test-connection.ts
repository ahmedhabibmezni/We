import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { supabaseAdmin } from '../services/supabase';

const EXPECTED_TABLES = [
  'users',
  'wallets',
  'tontines',
  'tontine_members',
  'transactions',
  'contracts',
  'ai_scores',
  'notifications',
];

async function testConnection(): Promise<void> {
  console.log('Testing Supabase connection...\n');
  console.log(`URL: ${process.env.SUPABASE_URL}\n`);

  const { data, error } = await supabaseAdmin
    .from('information_schema.tables')
    .select('table_name')
    .eq('table_schema', 'public')
    .order('table_name');

  if (error) {
    console.error('Connection FAILED:', error.message);
    console.error('\nCheck that SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set in backend/.env');
    process.exit(1);
  }

  const tableNames = (data ?? []).map((r: { table_name: string }) => r.table_name);

  console.log('Connected. Tables found in public schema:');
  tableNames.forEach((name: string) => console.log(`  ✓ ${name}`));

  console.log('\nChecking required tables:');
  let allPresent = true;
  for (const expected of EXPECTED_TABLES) {
    if (tableNames.includes(expected)) {
      console.log(`  ✓ ${expected}`);
    } else {
      console.log(`  ✗ ${expected}  ← MISSING — run setup-db.sql in Supabase SQL Editor`);
      allPresent = false;
    }
  }

  if (allPresent) {
    console.log('\nAll required tables present. Database is ready.');
  } else {
    console.log('\nSome tables are missing. Run backend/src/scripts/setup-db.sql in the Supabase SQL Editor.');
    process.exit(1);
  }
}

testConnection().catch((err: Error) => {
  console.error('Unexpected error:', err.message);
  process.exit(1);
});
