# WE Backend — Node.js/Express API

## Database setup

### 1. Create a Supabase project

Go to [supabase.com](https://supabase.com) → New Project. Note the project URL and keys.

### 2. Run the SQL schema

Open the **SQL Editor** in your Supabase dashboard and paste the entire contents of:

```
backend/src/scripts/setup-db.sql
```

Run it. This creates all 8 tables, indexes, check constraints, RLS policies, triggers, and
the two atomic wallet functions (`wallet_credit`, `wallet_debit`).

### 3. Configure environment variables

Copy `.env.example` (root) to `backend/.env` and fill in your values:

```env
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here   # Settings > API > service_role
SUPABASE_ANON_KEY=your_anon_key_here                   # Settings > API > anon public
JWT_SECRET=at_least_32_random_characters_here
JWT_EXPIRES_IN=7d
PORT=3000
NODE_ENV=development
```

### 4. Test the connection

```bash
npm run db:test
```

Expected output: all 8 tables listed as ✓.

## Development

```bash
npm install
npm run dev        # ts-node-dev with hot reload on port 3000
```

## Key architecture notes

| Supabase client | When to use |
|---|---|
| `supabaseAdmin` (serviceRole) | All wallet/transaction operations, seed scripts, admin routes |
| `supabaseAnon` | Verifying user JWTs, reading public tontine listings |

**Never** use the anon client for wallet mutations — RLS will block cross-user operations
that are required for tontine payout logic.

Atomic wallet operations use PostgreSQL functions (`wallet_credit` / `wallet_debit`) defined
in `setup-db.sql`. Call them via `supabaseAdmin.rpc(...)` to guarantee balance consistency
under concurrent requests.
