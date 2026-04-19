-- =============================================================================
-- TONTINE AI — FULL SYNTHETIC ML DATA GENERATOR (FIXED VERSION)
-- =============================================================================

BEGIN;

-- =============================================================================
-- RESET EVERYTHING (SAFE FOR ML TRAINING)
-- =============================================================================

TRUNCATE TABLE
    public.contracts,
    public.notifications,
    public.payment_events,
    public.user_wallet_activity,
    public.ai_scores,
    public.ai_user_features,
    public.transactions,
    public.tontine_payments_schedule,
    public.group_members,
    public.tontine_groups,
    public.tontine_cycles,
    public.tontine_members,
    public.tontines,
    public.wallets,
    public.users
RESTART IDENTITY CASCADE;

-- =============================================================================
-- USERS (50 realistic profiles)
-- =============================================================================

INSERT INTO public.users (id, phone, full_name, cin, reliability_score)
SELECT
    uuid_generate_v4(),
    '+216' || (70000000 + gs)::text,
    'User ' || gs,
    'CIN' || gs,
    CASE
        WHEN gs <= 15 THEN 80 + floor(random()*15)::int
        WHEN gs <= 35 THEN 50 + floor(random()*20)::int
        ELSE 20 + floor(random()*30)::int
    END
FROM generate_series(1, 400) gs;

-- =============================================================================
-- WALLETS (NO DUPLICATES SAFE)
-- =============================================================================

INSERT INTO public.wallets (user_id, balance, total_deposited)
SELECT
    u.id,

    CASE
        WHEN u.reliability_score > 80 THEN 1200 + random()*2000
        WHEN u.reliability_score > 50 THEN 500 + random()*1000
        ELSE 100 + random()*400
    END,

    CASE
        WHEN u.reliability_score > 80 THEN 4000 + random()*3000
        WHEN u.reliability_score > 50 THEN 2000 + random()*2000
        ELSE 500 + random()*1000
    END

FROM public.users u

ON CONFLICT (user_id)
DO NOTHING;

-- =============================================================================
-- TONTINES
-- =============================================================================

INSERT INTO public.tontines (id, name, amount_per_cycle, total_members, status)
VALUES
(uuid_generate_v4(), 'Stable Savers Group', 100, 20, 'active'),
(uuid_generate_v4(), 'Balanced Circle', 200, 20, 'active'),
(uuid_generate_v4(), 'High Risk Pool', 300, 10, 'recruiting');

-- =============================================================================
-- MEMBERS 
-- =============================================================================

WITH ranked AS (
    SELECT
        u.id AS user_id,
        t.id AS tontine_id,
        ROW_NUMBER() OVER (
            PARTITION BY t.id
            ORDER BY random()
        ) AS pass_order
    FROM public.users u
    CROSS JOIN (SELECT id FROM public.tontines) t
    WHERE random() < 0.6
)
INSERT INTO public.tontine_members (
    tontine_id,
    user_id,
    pass_order,
    urgency_level
)
SELECT
    tontine_id,
    user_id,
    pass_order,
    CASE
        WHEN random() < 0.3 THEN 5
        WHEN random() < 0.6 THEN 3
        ELSE 1
    END
FROM ranked;

-- =============================================================================
-- CYCLES
-- =============================================================================

INSERT INTO public.tontine_cycles (tontine_id, cycle_number, start_date, status)
SELECT
    id,
    1,
    CURRENT_DATE,
    'pending'
FROM public.tontines;

-- =============================================================================
-- PAYMENT SCHEDULE (realistic behavior)
-- =============================================================================

INSERT INTO public.tontine_payments_schedule (
    tontine_id,
    user_id,
    amount_due,
    due_date,
    status,
    delay_days
)
SELECT
    tm.tontine_id,
    tm.user_id,

    100 + floor(random()*200),

    CURRENT_DATE + (floor(random()*30)::int),

    CASE
        WHEN u.reliability_score > 80 THEN
            CASE
                WHEN random() < 0.85 THEN 'paid'
                WHEN random() < 0.95 THEN 'late'
                ELSE 'missed'
            END

        WHEN u.reliability_score > 50 THEN
            CASE
                WHEN random() < 0.65 THEN 'paid'
                WHEN random() < 0.85 THEN 'late'
                ELSE 'missed'
            END

        ELSE
            CASE
                WHEN random() < 0.35 THEN 'paid'
                WHEN random() < 0.65 THEN 'late'
                ELSE 'missed'
            END
    END AS status,

    CASE
        WHEN u.reliability_score > 80 THEN floor(random()*2)
        WHEN u.reliability_score > 50 THEN floor(random()*5)
        ELSE floor(random()*10)
    END AS delay_days

FROM public.tontine_members tm
JOIN public.users u ON u.id = tm.user_id;

-- =============================================================================
-- TRANSACTIONS
-- =============================================================================

INSERT INTO public.transactions (
    wallet_id,
    type,
    amount,
    direction,
    balance_before,
    balance_after
)
SELECT
    w.id,
    CASE WHEN random() < 0.5 THEN 'deposit' ELSE 'payment' END,
    CASE
        WHEN random() < 0.5 THEN 100 + random()*400
        ELSE 50 + random()*250
    END,
    CASE WHEN random() < 0.5 THEN 'in' ELSE 'out' END,
    w.balance,
    w.balance + (random()*200 - 100)
FROM public.wallets w;

-- =============================================================================
-- AI FEATURES (ML-ready behavioral dataset)
-- =============================================================================
INSERT INTO public.ai_user_features (
    user_id,
    balance_avg,
    balance_volatility,
    monthly_inflow,
    monthly_outflow,
    savings_ratio,
    missed_payments,
    avg_payment_delay,
    on_time_payment_rate,
    transaction_count,
    activity_score,
    liquidity_score,
    behavioral_risk_score,
    financial_stability_score
)
SELECT
    u.id,
    random()*2000 + 300,
    random()*400,

    CASE
        WHEN u.reliability_score > 80 THEN 1500 + random()*1000
        WHEN u.reliability_score > 50 THEN 800 + random()*800
        ELSE 300 + random()*500
    END,

    CASE
        WHEN u.reliability_score > 80 THEN 400 + random()*300
        WHEN u.reliability_score > 50 THEN 400 + random()*400
        ELSE 300 + random()*600
    END,

    random()*0.7,

    CASE
        WHEN u.reliability_score > 80 THEN floor(random()*2)
        WHEN u.reliability_score > 50 THEN floor(random()*5)
        ELSE floor(random()*10)
    END,

    floor(random()*7),

    random()*100,

    floor(random()*50 + 10),

    random(),

    (100 - u.reliability_score)/100.0,

    u.reliability_score/100.0,

    u.reliability_score/100.0  
FROM public.users u;
-- =============================================================================
-- AI SCORES
-- =============================================================================

INSERT INTO public.ai_scores (user_id, score, model_version)
SELECT
    user_id,
    floor(behavioral_risk_score * 100)::int,
    'v1.0'
FROM public.ai_user_features;

-- =============================================================================
-- NOTIFICATIONS
-- =============================================================================

INSERT INTO public.notifications (user_id, type, title, body)
SELECT
    id,
    'system',
    'Welcome',
    'Your tontine profile is ready'
FROM public.users;

COMMIT;