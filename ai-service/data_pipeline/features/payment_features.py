"""
Payment-behaviour feature engineering.
Computes missed_payments, avg_payment_delay, on_time_payment_rate,
payment_frequency from tontine payment cycle records.
"""

import pandas as pd
import numpy as np


# A payment is considered "on time" if delay <= this many days
ON_TIME_THRESHOLD_DAYS: int = 2


def compute_payment_features(payment_cycles: pd.DataFrame) -> pd.DataFrame:
    """
    Derive payment reliability features from historical payment cycle data.

    Args:
        payment_cycles: DataFrame with columns:
            user_id, due_date, paid_at (NaT if unpaid),
            status ('paid' | 'late' | 'missed'), amount

    Returns:
        DataFrame indexed by user_id with payment behaviour features.
    """
    if payment_cycles.empty:
        return pd.DataFrame()

    df = payment_cycles.copy()

    # --- unify datetime types ---
    df["paid_at"] = pd.to_datetime(df["paid_at"]).dt.tz_localize(None)
    df["due_date"] = pd.to_datetime(df["due_date"])

    # Delay in days
    df["delay_days"] = (df["paid_at"] - df["due_date"]).dt.days

    features = df.groupby("user_id").apply(_agg_payment_features).reset_index()
    return features


def _agg_payment_features(group: pd.DataFrame) -> pd.Series:
    total = len(group)
    missed = (group["status"] == "missed").sum()
    paid_rows = group[group["status"] != "missed"]

    # Delays for non-missed payments (late ones have positive delay)
    delays = paid_rows["delay_days"].dropna()
    avg_delay = delays.clip(lower=0).mean() if not delays.empty else 0.0

    on_time = (delays <= ON_TIME_THRESHOLD_DAYS).sum()
    on_time_rate = on_time / total if total > 0 else 0.0

    # Payment frequency: average number of payments per month
    if len(group["due_date"].dropna()) >= 2:
        span_days = (group["due_date"].max() - group["due_date"].min()).days
        frequency = total / max(span_days / 30.0, 1.0)
    else:
        frequency = float(total)

    # Delay history as a list (stored as JSON-serialisable for downstream use)
    delay_history = delays.tolist()

    return pd.Series(
        {
            "missed_payments": int(missed),
            "avg_payment_delay": round(float(avg_delay), 2),
            "on_time_payment_rate": round(float(on_time_rate), 4),
            "payment_frequency": round(float(frequency), 4),
            "total_payments": int(total),
            "delay_history": delay_history,
        }
    )


def compute_rolling_payment_health(
    payment_cycles: pd.DataFrame, window: int = 6
) -> pd.DataFrame:
    """
    Compute a rolling (last N cycles) on-time rate per user — useful for
    detecting recent behavioural change.

    Args:
        payment_cycles: Raw payment DataFrame (see compute_payment_features).
        window: Number of most-recent cycles to evaluate.

    Returns:
        DataFrame with user_id and rolling_on_time_rate.
    """
    df = payment_cycles.copy()
    df["due_date"] = pd.to_datetime(df["due_date"])
    df = df.sort_values(["user_id", "due_date"])

    def rolling_rate(g: pd.DataFrame) -> float:
        recent = g.tail(window)
        return (recent["status"] == "paid").mean()

    result = (
        df.groupby("user_id")
        .apply(rolling_rate)
        .reset_index()
        .rename(columns={0: "rolling_on_time_rate"})
    )
    return result