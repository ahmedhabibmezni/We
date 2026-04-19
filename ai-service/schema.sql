-- =============================================================================
-- DATABASE SCHEMA
-- =============================================================================

-- ─── EXTENSIONS ──────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =============================================================================
-- TABLES
-- =============================================================================

-- ─── USERS ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.users (
    id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    phone                   VARCHAR(20) UNIQUE NOT NULL,
    full_name               VARCHAR(100),
    cin                     VARCHAR(20) UNIQUE,
    ehouwiya_id             VARCHAR(100) UNIQUE,
    ehouwiya_verified       BOOLEAN DEFAULT FALSE,
    role                    VARCHAR(20) DEFAULT 'member',
    reliability_score       INTEGER DEFAULT 50,
    total_cycles_completed  INTEGER DEFAULT 0,
    total_cycles_defaulted  INTEGER DEFAULT 0,
    profile_picture_url     TEXT,
    is_active               BOOLEAN DEFAULT TRUE,
    created_at              TIMESTAMPTZ DEFAULT NOW(),
    updated_at              TIMESTAMPTZ DEFAULT NOW()
);

-- ─── WALLETS ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.wallets (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID REFERENCES public.users(id) ON DELETE CASCADE,
    balance         DECIMAL(12, 3) DEFAULT 0.000,
    frozen_balance  DECIMAL(12, 3) DEFAULT 0.000,
    total_deposited DECIMAL(12, 3) DEFAULT 0.000,
    total_withdrawn DECIMAL(12, 3) DEFAULT 0.000,
    is_active       BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id)
);

-- ─── TONTINES ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tontines (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name                VARCHAR(100) NOT NULL,
    description         TEXT,
    creator_id          UUID REFERENCES public.users(id),
    amount_per_cycle    DECIMAL(10, 3) NOT NULL,
    total_members       INTEGER NOT NULL,
    current_members     INTEGER DEFAULT 0,
    cycle_duration_days INTEGER DEFAULT 30,
    start_date          DATE,
    end_date            DATE,
    current_cycle       INTEGER DEFAULT 0,
    status              VARCHAR(20) DEFAULT 'recruiting',
    ai_optimized        BOOLEAN DEFAULT FALSE,
    late_fee_percent    DECIMAL(5, 2) DEFAULT 5.0,
    mutual_fund_percent DECIMAL(5, 2) DEFAULT 2.0,
    is_sharia_compliant BOOLEAN DEFAULT TRUE,
    created_at          TIMESTAMPTZ DEFAULT NOW(),
    updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- ─── TONTINE MEMBERS ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tontine_members (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tontine_id          UUID REFERENCES public.tontines(id) ON DELETE CASCADE,
    user_id             UUID REFERENCES public.users(id) ON DELETE CASCADE,
    pass_order          INTEGER,
    ai_suggested_order  INTEGER,
    desired_pass_month  INTEGER,
    urgency_level       INTEGER DEFAULT 3,
    status              VARCHAR(20) DEFAULT 'active',
    joined_at           TIMESTAMPTZ DEFAULT NOW(),
    contract_signed     BOOLEAN DEFAULT FALSE,
    contract_url        TEXT,
    contract_signed_at  TIMESTAMPTZ,
    UNIQUE (tontine_id, user_id),
    UNIQUE (tontine_id, pass_order)
);

-- ─── TONTINE CYCLES ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tontine_cycles (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tontine_id      UUID REFERENCES public.tontines(id) ON DELETE CASCADE,
    cycle_number    INTEGER,
    start_date      DATE,
    end_date        DATE,
    payout_user_id  UUID REFERENCES public.users(id),
    total_collected DECIMAL(12, 3),
    status          VARCHAR(20) DEFAULT 'pending',
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tontine_id, cycle_number)
);

-- ─── PAYMENT SCHEDULE ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tontine_payments_schedule (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tontine_id  UUID REFERENCES public.tontines(id) ON DELETE CASCADE,
    cycle_id    UUID REFERENCES public.tontine_cycles(id) ON DELETE CASCADE,
    user_id     UUID REFERENCES public.users(id) ON DELETE CASCADE,
    amount_due  DECIMAL(10, 3),
    due_date    DATE,
    status      VARCHAR(20) DEFAULT 'pending',
    paid_at     TIMESTAMPTZ,
    delay_days  INTEGER DEFAULT 0,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── TRANSACTIONS ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.transactions (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id      UUID REFERENCES public.wallets(id),
    tontine_id     UUID REFERENCES public.tontines(id),
    cycle_id       UUID,
    type           VARCHAR(30) NOT NULL,
    amount         DECIMAL(10, 3) NOT NULL,
    direction      VARCHAR(10) NOT NULL,
    balance_before DECIMAL(12, 3),
    balance_after  DECIMAL(12, 3),
    reference      VARCHAR(100),
    description    TEXT,
    status         VARCHAR(20) DEFAULT 'completed',
    metadata       JSONB,
    created_at     TIMESTAMPTZ DEFAULT NOW()
);

-- ─── AI USER FEATURES (ML INPUT — Model 1 features) ──────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_user_features (
    id                        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id                   UUID REFERENCES public.users(id) ON DELETE CASCADE,
    balance_avg               DECIMAL(12, 3),
    balance_volatility        DECIMAL(10, 3),
    monthly_inflow            DECIMAL(12, 3),
    monthly_outflow           DECIMAL(12, 3),
    savings_ratio             DECIMAL(5, 3),
    missed_payments           INTEGER DEFAULT 0,
    avg_payment_delay         INTEGER DEFAULT 0,
    on_time_payment_rate      DECIMAL(5, 2),
    transaction_count         INTEGER DEFAULT 0,
    activity_score            INTEGER DEFAULT 50,
    liquidity_score           DECIMAL(5, 3),
    behavioral_risk_score     DECIMAL(5, 3),
    financial_stability_score DECIMAL(5, 3),
    computed_at               TIMESTAMPTZ DEFAULT NOW()
);

-- ─── AI SCORES (Model 1 output) ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_scores (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id          UUID REFERENCES public.users(id),
    score            INTEGER NOT NULL,
    score_components JSONB,
    model_version    VARCHAR(20),
    calculated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ─── TONTINE GROUPS (Model 2 output — AI matching) ───────────────────────────
CREATE TABLE IF NOT EXISTS public.tontine_groups (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tontine_id          UUID REFERENCES public.tontines(id) ON DELETE CASCADE,
    name                VARCHAR(100),
    avg_risk_score      DECIMAL(5, 2),
    avg_stability_score DECIMAL(5, 2),
    group_strategy      VARCHAR(30),
    created_by          VARCHAR(20) DEFAULT 'ai',
    group_health_score  DECIMAL(5, 2),
    created_at          TIMESTAMPTZ DEFAULT NOW()
);

-- ─── GROUP MEMBERS ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.group_members (
    id                            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id                      UUID REFERENCES public.tontine_groups(id) ON DELETE CASCADE,
    user_id                       UUID REFERENCES public.users(id) ON DELETE CASCADE,
    risk_score_at_assignment      DECIMAL(5, 2),
    stability_score_at_assignment DECIMAL(5, 2),
    role_in_group                 VARCHAR(20),
    assigned_at                   TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (group_id, user_id)
);

-- ─── GROUP RISK HISTORY (Model 3 evaluation) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.group_risk_history (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id            UUID REFERENCES public.tontine_groups(id),
    predicted_risk      DECIMAL(5, 2),
    actual_default_rate DECIMAL(5, 2),
    accuracy_score      DECIMAL(5, 2),
    evaluated_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ─── USER WALLET ACTIVITY ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_wallet_activity (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id    UUID REFERENCES public.users(id),
    event_type VARCHAR(30),
    amount     DECIMAL(12, 3),
    timestamp  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── PAYMENT EVENTS ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payment_events (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id    UUID REFERENCES public.users(id),
    tontine_id UUID REFERENCES public.tontines(id),
    cycle_id   UUID REFERENCES public.tontine_cycles(id),
    status     VARCHAR(20),
    delay_days INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─── CONTRACTS ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.contracts (
    id                       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tontine_id               UUID REFERENCES public.tontines(id),
    member_id                UUID REFERENCES public.users(id),
    tontine_member_id        UUID REFERENCES public.tontine_members(id),
    contract_version         VARCHAR(10) DEFAULT 'v1.0',
    pdf_url                  TEXT,
    ehouwiya_signature_token TEXT,
    signed_at                TIMESTAMPTZ,
    expires_at               TIMESTAMPTZ,
    is_valid                 BOOLEAN DEFAULT TRUE,
    contract_hash            VARCHAR(64),
    created_at               TIMESTAMPTZ DEFAULT NOW()
);

-- ─── NOTIFICATIONS ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notifications (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id    UUID REFERENCES public.users(id),
    type       VARCHAR(50),
    title      VARCHAR(200),
    body       TEXT,
    data       JSONB,
    is_read    BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- TRIGGERS
-- =============================================================================

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS users_updated_at ON public.users;
CREATE TRIGGER users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS wallets_updated_at ON public.wallets;
CREATE TRIGGER wallets_updated_at
    BEFORE UPDATE ON public.wallets
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS tontines_updated_at ON public.tontines;
CREATE TRIGGER tontines_updated_at
    BEFORE UPDATE ON public.tontines
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- =============================================================================
-- AUTO WALLET CREATION ON USER SIGNUP
-- =============================================================================

CREATE OR REPLACE FUNCTION public.create_wallet_on_signup()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.wallets (user_id) VALUES (NEW.id);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS on_user_created ON public.users;
CREATE TRIGGER on_user_created
    AFTER INSERT ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.create_wallet_on_signup();

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_transactions_wallet_id    ON public.transactions(wallet_id);
CREATE INDEX IF NOT EXISTS idx_transactions_tontine_id   ON public.transactions(tontine_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at   ON public.transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_tontine_members_user_id   ON public.tontine_members(user_id);
CREATE INDEX IF NOT EXISTS idx_tontine_members_tontine   ON public.tontine_members(tontine_id);
CREATE INDEX IF NOT EXISTS idx_payment_schedule_user_id  ON public.tontine_payments_schedule(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_schedule_status   ON public.tontine_payments_schedule(status);
CREATE INDEX IF NOT EXISTS idx_payment_schedule_due_date ON public.tontine_payments_schedule(due_date);
CREATE INDEX IF NOT EXISTS idx_ai_user_features_user_id  ON public.ai_user_features(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_user_features_computed ON public.ai_user_features(computed_at);
CREATE INDEX IF NOT EXISTS idx_ai_scores_user_id         ON public.ai_scores(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_user_id    ON public.payment_events(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id     ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read     ON public.notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_group_members_user_id     ON public.group_members(user_id);
CREATE INDEX IF NOT EXISTS idx_group_risk_history_group  ON public.group_risk_history(group_id);