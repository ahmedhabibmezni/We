"""
Activity-based feature engineering.
Computes activity_score and payment_frequency signals derived from
wallet usage patterns.
"""

import pandas as pd
import numpy as np
from datetime import datetime, timezone


# Weights for the composite activity score
_ACTIVITY_WEIGHTS = {
    "tx_count_norm": 0.30,
    "inflow_events_norm": 0.20,
    "payment_freq_norm": 0.25,
    "recency_score": 0.25,
}


def compute_activity_features(
    transactions: pd.DataFrame,
    payment_features: pd.DataFrame,
    reference_date: datetime | None = None,
) -> pd.DataFrame:
    """
    Combine transaction and payment signals into a composite activity_score.

    Args:
        transactions: Raw wallet transaction DataFrame (user_id, created_at, direction).
        payment_features: Output of payment_features.compute_payment_features.
        reference_date: Date relative to which recency is computed (defaults to now).

    Returns:
        DataFrame with user_id, activity_score (0–1).
    """
    if reference_date is None:
        reference_date = datetime.now(timezone.utc)

    txn = transactions.copy()
    txn["created_at"] = pd.to_datetime(txn["created_at"], utc=True)

    # Per-user transaction counts and recency
    tx_agg = txn.groupby("user_id").agg(
        tx_count=("amount", "count"),
        last_tx_date=("created_at", "max"),
        inflow_events=("direction", lambda x: (x == "in").sum()),
    ).reset_index()

    tx_agg["days_since_last_tx"] = (
        reference_date - tx_agg["last_tx_date"]
    ).dt.total_seconds() / 86400
    tx_agg["recency_score"] = np.exp(-tx_agg["days_since_last_tx"] / 30.0).clip(0, 1)

    # Normalise counts to 0–1 using rank percentile
    for col in ["tx_count", "inflow_events"]:
        tx_agg[f"{col}_norm"] = _percentile_normalise(tx_agg[col])

    # Merge payment frequency
    pf = payment_features[["user_id", "payment_frequency"]].copy()
    merged = tx_agg.merge(pf, on="user_id", how="left").fillna({"payment_frequency": 0})
    merged["payment_freq_norm"] = _percentile_normalise(merged["payment_frequency"])

    # Composite score
    merged["activity_score"] = (
        _ACTIVITY_WEIGHTS["tx_count_norm"] * merged["tx_count_norm"]
        + _ACTIVITY_WEIGHTS["inflow_events_norm"] * merged["inflow_events_norm"]
        + _ACTIVITY_WEIGHTS["payment_freq_norm"] * merged["payment_freq_norm"]
        + _ACTIVITY_WEIGHTS["recency_score"] * merged["recency_score"]
    ).clip(0.0, 1.0).round(4)

    return merged[["user_id", "activity_score", "recency_score"]].copy()


def _percentile_normalise(series: pd.Series) -> pd.Series:
    """Map values to [0, 1] via percentile rank."""
    return series.rank(pct=True).clip(0, 1)