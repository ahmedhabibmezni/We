"""
User profile feature engineering.
Derives account_age, ehouwiya_verified, reliability_score from user records.
"""

import pandas as pd
import numpy as np
from datetime import datetime, timezone


def compute_profile_features(
    users: pd.DataFrame,
    payment_features: pd.DataFrame,
    transaction_features: pd.DataFrame,
    reference_date: datetime | None = None,
) -> pd.DataFrame:
    """
    Compute profile-level features per user.

    Args:
        users: DataFrame with columns:
            user_id, created_at, ehouwiya_verified (bool)
        payment_features: Output of payment_features module.
        transaction_features: Output of transaction_features module.
        reference_date: Anchor date for age computation (defaults to now).

    Returns:
        DataFrame with user_id, account_age, ehouwiya_verified, reliability_score.
    """
    if reference_date is None:
        reference_date = datetime.now(timezone.utc)

    df = users.copy()
    df["created_at"] = pd.to_datetime(df["created_at"], utc=True)
    df["account_age"] = (reference_date - df["created_at"]).dt.days.clip(lower=0)
    df["ehouwiya_verified"] = df["ehouwiya_verified"].astype(int)  # bool → 0/1

    # Merge in payment & transaction signals to build reliability_score
    merged = df.merge(
        payment_features[["user_id", "on_time_payment_rate", "missed_payments"]],
        on="user_id", how="left",
    ).merge(
        transaction_features[["user_id", "financial_stability", "transaction_count"]],
        on="user_id", how="left",
    ).fillna(
        {"on_time_payment_rate": 0, "missed_payments": 0,
         "financial_stability": 0, "transaction_count": 0}
    )

    merged["reliability_score"] = _compute_reliability(merged)

    return merged[["user_id", "account_age", "ehouwiya_verified", "reliability_score"]]


def _compute_reliability(df: pd.DataFrame) -> pd.Series:
    """
    Weighted composite reliability score (0–1).

    Components:
      - on_time_payment_rate    40%
      - financial_stability     25%
      - ehouwiya_verified       20%  (KYC adds trust)
      - account_age_norm        15%  (older accounts slightly more trusted)
    """
    age_norm = _log_normalise(df["account_age"], scale=365.0)

    score = (
        0.40 * df["on_time_payment_rate"]
        + 0.25 * df["financial_stability"]
        + 0.20 * df["ehouwiya_verified"]
        + 0.15 * age_norm
    )
    return score.clip(0.0, 1.0).round(4)


def _log_normalise(series: pd.Series, scale: float = 1.0) -> pd.Series:
    """Compress large-range values with log normalisation."""
    return (np.log1p(series / scale) / np.log1p(1.0)).clip(0, 1)