"""
model2_matching/dataset_builder.py

Builds the user pool that the grouping engine operates on.

Each row represents a user who has requested to join a tontine, enriched with:
  - risk_score from Model 1
  - financial features from the pipeline
  - user preferences (desired_contribution, urgency_level, etc.)
"""

from __future__ import annotations

import decimal
import logging
from typing import Optional

import pandas as pd

logger = logging.getLogger(__name__)

# Features required by the matching / grouping engine
MATCHING_FEATURES = [
    "user_id",
    "risk_score",
    "desired_contribution",
    "savings_ratio",
    "income_level",
    "financial_stability",
    "activity_score",
    "on_time_payment_rate",
    "urgency_level",
    "desired_pass_month",
    "preferred_payout_position",
    "group_size_constraint_min",
    "group_size_constraint_max",
    "tontine_amount_per_cycle",
]


# =============================================================================
# HELPERS
# =============================================================================

def _cast_decimals(df: pd.DataFrame) -> pd.DataFrame:
    """
    Convert any column whose values are decimal.Decimal into float64.

    PostgreSQL DECIMAL/NUMERIC columns arrive as decimal.Decimal objects via
    SQLAlchemy. pandas raises TypeError when mixing Decimal with float in any
    arithmetic operation (+, -, /, *). This helper is safe to call on any
    DataFrame — non-Decimal columns are left untouched.
    """
    for col in df.columns:
        if df[col].dtype == object:
            sample = df[col].dropna()
            if not sample.empty and isinstance(sample.iloc[0], decimal.Decimal):
                df[col] = df[col].astype(float)
    return df


# =============================================================================
# MAIN
# =============================================================================

def build_user_pool(
    risk_scores: pd.DataFrame,
    feature_store: pd.DataFrame,
    tontine_preferences: pd.DataFrame,
) -> pd.DataFrame:
    """
    Join risk scores, pipeline features, and user tontine preferences into
    a unified user-pool DataFrame ready for the grouping engine.

    Args:
        risk_scores:         DataFrame(user_id, risk_score) from Model 1.
        feature_store:       Wide feature DataFrame from the data pipeline.
        tontine_preferences: DataFrame with columns:
                               user_id, desired_contribution, urgency_level,
                               desired_pass_month, preferred_payout_position,
                               group_size_constraint_min, group_size_constraint_max,
                               tontine_amount_per_cycle

    Returns:
        User-pool DataFrame with MATCHING_FEATURES columns (NaN-filled with defaults).
    """
    # ── Cast decimal.Decimal → float everywhere (PostgreSQL DECIMAL columns) ──
    # SQLAlchemy returns DECIMAL(x,y) columns as Python decimal.Decimal objects.
    # pandas arithmetic (+, -, /) raises TypeError when mixing Decimal with float,
    # so we cast all numeric columns to float64 immediately after loading.
    risk_scores         = _cast_decimals(risk_scores.copy())
    feature_store       = _cast_decimals(feature_store.copy())
    tontine_preferences = _cast_decimals(tontine_preferences.copy())

    base = risk_scores[["user_id", "risk_score"]].copy()

    # Bring in pipeline features
    pipeline_cols = [
        "user_id", "financial_stability", "activity_score",
        "on_time_payment_rate", "total_inflow", "total_outflow",
    ]
    available = [c for c in pipeline_cols if c in feature_store.columns]
    base = base.merge(feature_store[available], on="user_id", how="left")
    base = _cast_decimals(base)

    # Estimate savings_ratio from inflow/outflow if not supplied
    if "savings_ratio" not in base.columns:
        inflow  = base.get("total_inflow",  pd.Series(0.0, index=base.index)).astype(float)
        outflow = base.get("total_outflow", pd.Series(0.0, index=base.index)).astype(float)
        base["savings_ratio"] = (
            ((inflow - outflow) / (inflow + 1e-9)).clip(0, 1).round(4)
        )

    # Estimate income_level from inflow quartiles if not supplied
    if "income_level" not in base.columns:
        inflow = base.get("total_inflow", pd.Series(0.0, index=base.index)).astype(float)
        base["income_level"] = pd.qcut(
            inflow.rank(method="first"), q=4, labels=[1, 2, 3, 4]
        ).astype(int)

    # Merge user tontine preferences
    base = base.merge(tontine_preferences, on="user_id", how="left")
    base = _cast_decimals(base)

    # Fill missing preference columns with sensible defaults
    defaults = {
        "desired_contribution":      0.0,
        "urgency_level":             3,     # mid urgency (1=low … 5=high)
        "desired_pass_month":        -1,    # -1 = no preference
        "preferred_payout_position": -1,    # -1 = no preference
        "group_size_constraint_min": 5,
        "group_size_constraint_max": 12,
        "tontine_amount_per_cycle":  0.0,
    }
    for col, val in defaults.items():
        if col not in base.columns:
            base[col] = val
        else:
            base[col] = base[col].fillna(val)

    logger.info("User pool assembled: %d users.", len(base))
    return base