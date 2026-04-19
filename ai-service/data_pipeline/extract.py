"""
extract.py — Pull raw data from the PostgreSQL database.

All queries match the exact schema in database/schema.sql.
Tables: public.users, public.wallets, public.transactions,
        public.tontine_payments_schedule, public.tontine_members,
        public.tontine_cycles, public.tontines,
        public.ai_user_features, public.ai_scores,
        public.payment_events, public.user_wallet_activity,
        public.tontine_groups, public.group_members, public.group_risk_history

All functions return plain pandas DataFrames.
Connection is established via SQLAlchemy engine built from DATABASE_URL.
"""

from __future__ import annotations

import os
import logging
from typing import Optional

import pandas as pd
from sqlalchemy import create_engine, text

logger = logging.getLogger(__name__)

_ENGINE = None


def get_engine():
    """Lazy-initialise and reuse a SQLAlchemy engine."""
    global _ENGINE
    if _ENGINE is None:
        url = os.environ.get("DATABASE_URL")
        if not url:
            raise EnvironmentError("DATABASE_URL environment variable is not set.")
        _ENGINE = create_engine(url, pool_pre_ping=True)
    return _ENGINE


# =============================================================================
# USER & WALLET
# =============================================================================

def extract_users(user_ids: Optional[list] = None) -> pd.DataFrame:
    """
    Fetch user profile data needed for ML features.

    Columns returned:
        user_id, phone, full_name, ehouwiya_verified, role,
        reliability_score, total_cycles_completed, total_cycles_defaulted,
        is_active, created_at
    """
    query = """
        SELECT
            id                     AS user_id,
            phone,
            full_name,
            ehouwiya_verified,
            role,
            reliability_score,
            total_cycles_completed,
            total_cycles_defaulted,
            is_active,
            created_at
        FROM public.users
        {where}
        ORDER BY created_at
    """
    return _run(query, "id", user_ids)


def extract_wallets(user_ids: Optional[list] = None) -> pd.DataFrame:
    """
    Fetch wallet balances and totals per user.

    Columns returned:
        user_id, balance, frozen_balance, total_deposited,
        total_withdrawn, is_active, created_at
    """
    query = """
        SELECT
            user_id,
            balance,
            frozen_balance,
            total_deposited,
            total_withdrawn,
            is_active,
            created_at
        FROM public.wallets
        {where}
        ORDER BY user_id
    """
    return _run(query, "user_id", user_ids)


# =============================================================================
# TRANSACTIONS
# =============================================================================

def extract_transactions(user_ids: Optional[list] = None) -> pd.DataFrame:
    """
    Fetch all wallet transactions joined to their owner.

    Columns returned:
        user_id, wallet_id, tontine_id, type, amount, direction,
        balance_before, balance_after, status, created_at
    """
    query = """
        SELECT
            w.user_id,
            t.wallet_id,
            t.tontine_id,
            t.type,
            t.amount,
            t.direction,
            t.balance_before,
            t.balance_after,
            t.status,
            t.created_at
        FROM public.transactions t
        JOIN public.wallets w ON w.id = t.wallet_id
        {where}
        ORDER BY t.created_at
    """
    return _run(query, "w.user_id", user_ids)


# =============================================================================
# PAYMENT SCHEDULE  (main source for payment behavior features)
# =============================================================================

def extract_payment_schedule(user_ids: Optional[list] = None) -> pd.DataFrame:
    """
    Fetch tontine payment schedule records per user.
    This is the primary table for computing missed_payments,
    avg_payment_delay, and on_time_payment_rate.

    Columns returned:
        user_id, tontine_id, cycle_id, amount_due, due_date,
        status, paid_at, delay_days, created_at
    """
    query = """
        SELECT
            ps.user_id,
            ps.tontine_id,
            ps.cycle_id,
            ps.amount_due,
            ps.due_date,
            ps.status,
            ps.paid_at,
            ps.delay_days,
            ps.created_at
        FROM public.tontine_payments_schedule ps
        {where}
        ORDER BY ps.user_id, ps.due_date
    """
    return _run(query, "ps.user_id", user_ids)


# =============================================================================
# PAYMENT EVENTS  (behavioral signal: defaulted / late / paid events)
# =============================================================================

def extract_payment_events(user_ids: Optional[list] = None) -> pd.DataFrame:
    """
    Fetch payment event records — used as a behavioral signal for
    default_history and delay_history features in Model 3.

    Columns returned:
        user_id, tontine_id, cycle_id, status, delay_days, created_at
    """
    query = """
        SELECT
            pe.user_id,
            pe.tontine_id,
            pe.cycle_id,
            pe.status,
            pe.delay_days,
            pe.created_at
        FROM public.payment_events pe
        {where}
        ORDER BY pe.user_id, pe.created_at
    """
    return _run(query, "pe.user_id", user_ids)


# =============================================================================
# TONTINE MEMBERS  (Model 2 matching features)
# =============================================================================

def extract_tontine_members(
    tontine_id: Optional[str] = None,
    user_ids: Optional[list] = None,
) -> pd.DataFrame:
    """
    Fetch tontine membership and preference data for the matching model.

    Columns returned:
        user_id, tontine_id, pass_order, ai_suggested_order,
        desired_pass_month, urgency_level, status, contract_signed,
        joined_at, amount_per_cycle, total_members, cycle_duration_days
    """
    conditions = []
    params: dict = {}

    if tontine_id is not None:
        conditions.append("tm.tontine_id = :tontine_id")
        params["tontine_id"] = tontine_id

    if user_ids:
        conditions.append("tm.user_id = ANY(:user_ids)")
        params["user_ids"] = user_ids

    where = ("WHERE " + " AND ".join(conditions)) if conditions else ""

    query = f"""
        SELECT
            tm.user_id,
            tm.tontine_id,
            tm.pass_order,
            tm.ai_suggested_order,
            tm.desired_pass_month,
            tm.urgency_level,
            tm.status,
            tm.contract_signed,
            tm.joined_at,
            t.amount_per_cycle,
            t.total_members,
            t.cycle_duration_days
        FROM public.tontine_members tm
        JOIN public.tontines t ON t.id = tm.tontine_id
        {where}
        ORDER BY tm.tontine_id, tm.pass_order
    """
    return _run_raw(query, params)


# =============================================================================
# TONTINE CYCLES  (Model 3 simulation input)
# =============================================================================

def extract_tontine_cycles(tontine_id: Optional[str] = None) -> pd.DataFrame:
    """
    Fetch cycle-level data for a tontine — used by the simulation model.

    Columns returned:
        tontine_id, cycle_number, start_date, end_date,
        payout_user_id, total_collected, status, created_at
    """
    query = """
        SELECT
            tontine_id,
            cycle_number,
            start_date,
            end_date,
            payout_user_id,
            total_collected,
            status,
            created_at
        FROM public.tontine_cycles
        {where}
        ORDER BY tontine_id, cycle_number
    """
    if tontine_id is not None:
        where = "WHERE tontine_id = :param"
        return _run_raw(query.format(where=where), {"param": tontine_id})
    return _run_raw(query.format(where=""), {})


# =============================================================================
# TONTINES
# =============================================================================

def extract_tontines(status: Optional[str] = None) -> pd.DataFrame:
    """
    Fetch tontine definitions.

    Args:
        status: Optional filter — 'recruiting' | 'active' | 'completed' | 'cancelled'

    Columns returned:
        id, name, creator_id, amount_per_cycle, total_members,
        current_members, cycle_duration_days, start_date, end_date,
        current_cycle, status, ai_optimized, late_fee_percent,
        mutual_fund_percent, is_sharia_compliant, created_at
    """
    query = """
        SELECT
            id,
            name,
            creator_id,
            amount_per_cycle,
            total_members,
            current_members,
            cycle_duration_days,
            start_date,
            end_date,
            current_cycle,
            status,
            ai_optimized,
            late_fee_percent,
            mutual_fund_percent,
            is_sharia_compliant,
            created_at
        FROM public.tontines
        {where}
        ORDER BY created_at
    """
    if status is not None:
        return _run_raw(query.format(where="WHERE status = :param"), {"param": status})
    return _run_raw(query.format(where=""), {})


# =============================================================================
# AI USER FEATURES  (Model 1 — precomputed feature store)
# =============================================================================

def extract_ai_features(user_ids: Optional[list] = None) -> pd.DataFrame:
    """
    Fetch the latest precomputed AI feature vector per user.
    Used as the direct input to Model 1 (risk prediction).

    Columns returned (all 14 Model 1 features + metadata):
        user_id, balance_avg, balance_volatility, monthly_inflow,
        monthly_outflow, savings_ratio, missed_payments, avg_payment_delay,
        on_time_payment_rate, transaction_count, activity_score,
        liquidity_score, behavioral_risk_score, financial_stability_score,
        computed_at
    """
    query = """
        SELECT DISTINCT ON (user_id)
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
            financial_stability_score,
            computed_at
        FROM public.ai_user_features
        {where}
        ORDER BY user_id, computed_at DESC
    """
    return _run(query, "user_id", user_ids)


# =============================================================================
# AI SCORES  (Model 1 output)
# =============================================================================

def extract_ai_scores(user_ids: Optional[list] = None) -> pd.DataFrame:
    """
    Fetch the latest risk score per user (Model 1 output).
    Used as input for Model 2 (matching) and Model 3 (simulation).

    Columns returned:
        user_id, score, score_components, model_version, calculated_at
    """
    query = """
        SELECT DISTINCT ON (user_id)
            user_id,
            score,
            score_components,
            model_version,
            calculated_at
        FROM public.ai_scores
        {where}
        ORDER BY user_id, calculated_at DESC
    """
    return _run(query, "user_id", user_ids)


# =============================================================================
# USER WALLET ACTIVITY  (activity_score signal)
# =============================================================================

def extract_wallet_activity(user_ids: Optional[list] = None) -> pd.DataFrame:
    """
    Fetch wallet activity events — used to compute activity_score.

    Columns returned:
        user_id, event_type, amount, timestamp
    """
    query = """
        SELECT
            user_id,
            event_type,
            amount,
            timestamp
        FROM public.user_wallet_activity
        {where}
        ORDER BY user_id, timestamp
    """
    return _run(query, "user_id", user_ids)


# =============================================================================
# TONTINE GROUPS  (Model 2 output — group composition)
# =============================================================================

def extract_tontine_groups(tontine_id: Optional[str] = None) -> pd.DataFrame:
    """
    Fetch AI-formed tontine groups.

    Columns returned:
        id, tontine_id, name, avg_risk_score, avg_stability_score,
        group_strategy, created_by, group_health_score, created_at
    """
    query = """
        SELECT
            id,
            tontine_id,
            name,
            avg_risk_score,
            avg_stability_score,
            group_strategy,
            created_by,
            group_health_score,
            created_at
        FROM public.tontine_groups
        {where}
        ORDER BY created_at
    """
    if tontine_id is not None:
        return _run_raw(query.format(where="WHERE tontine_id = :param"), {"param": tontine_id})
    return _run_raw(query.format(where=""), {})


def extract_group_members(group_id: Optional[str] = None) -> pd.DataFrame:
    """
    Fetch members of AI-formed groups with their assigned risk scores.

    Columns returned:
        group_id, user_id, risk_score_at_assignment,
        stability_score_at_assignment, role_in_group, assigned_at
    """
    query = """
        SELECT
            group_id,
            user_id,
            risk_score_at_assignment,
            stability_score_at_assignment,
            role_in_group,
            assigned_at
        FROM public.group_members
        {where}
        ORDER BY group_id, assigned_at
    """
    if group_id is not None:
        return _run_raw(query.format(where="WHERE group_id = :param"), {"param": group_id})
    return _run_raw(query.format(where=""), {})


def extract_group_risk_history(group_id: Optional[str] = None) -> pd.DataFrame:
    """
    Fetch group risk prediction history — used for Model 3 evaluation.

    Columns returned:
        group_id, predicted_risk, actual_default_rate,
        accuracy_score, evaluated_at
    """
    query = """
        SELECT
            group_id,
            predicted_risk,
            actual_default_rate,
            accuracy_score,
            evaluated_at
        FROM public.group_risk_history
        {where}
        ORDER BY evaluated_at
    """
    if group_id is not None:
        return _run_raw(query.format(where="WHERE group_id = :param"), {"param": group_id})
    return _run_raw(query.format(where=""), {})


# =============================================================================
# COMBINED EXTRACT  (full ML dataset in one call)
# =============================================================================

def extract_full_ml_dataset(user_ids: Optional[list] = None) -> dict[str, pd.DataFrame]:
    """
    Extract all tables needed to build the full ML feature dataset.
    Returns a dict of DataFrames keyed by table name.

    Usage:
        data = extract_full_ml_dataset()
        users        = data["users"]
        features     = data["ai_features"]
        scores       = data["ai_scores"]
        payments     = data["payment_schedule"]
        transactions = data["transactions"]
    """
    logger.info("Extracting full ML dataset%s...",
                f" for {len(user_ids)} users" if user_ids else " for all users")
    return {
        "users":            extract_users(user_ids),
        "wallets":          extract_wallets(user_ids),
        "transactions":     extract_transactions(user_ids),
        "payment_schedule": extract_payment_schedule(user_ids),
        "payment_events":   extract_payment_events(user_ids),
        "wallet_activity":  extract_wallet_activity(user_ids),
        "ai_features":      extract_ai_features(user_ids),
        "ai_scores":        extract_ai_scores(user_ids),
        "tontine_members":  extract_tontine_members(user_ids=user_ids),
        "tontines":         extract_tontines(),
    }


def extract_all_active_user_ids() -> list:
    """Return all active user UUIDs — used for batch pipeline runs."""
    query = "SELECT id FROM public.users WHERE is_active = TRUE ORDER BY created_at"
    engine = get_engine()
    with engine.connect() as conn:
        result = conn.execute(text(query))
        return [str(row[0]) for row in result.fetchall()]


# =============================================================================
# PRIVATE HELPERS
# =============================================================================

def _run(query: str, filter_column: str, ids: Optional[list]) -> pd.DataFrame:
    """Build WHERE clause for a single UUID list filter and execute."""
    if ids:
        where = f"WHERE {filter_column} = ANY(:param)"
        params = {"param": ids}
    else:
        where = ""
        params = {}
    return _run_raw(query.format(where=where), params)


def _run_raw(query: str, params: dict) -> pd.DataFrame:
    """Execute a raw SQL query and return a DataFrame."""
    engine = get_engine()
    try:
        with engine.connect() as conn:
            result = conn.execute(text(query), params)
            df = pd.DataFrame(result.fetchall(), columns=list(result.keys()))
        logger.info("Query returned %d rows.", len(df))
        return df
    except Exception as exc:
        logger.error("Database query failed: %s", exc)
        raise