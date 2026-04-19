"""
MODEL 1 — RISK DATASET BUILDER v2 (CLEAN)

- probabilistic default label (realistic noise model)
- severity-based risk scoring
- optional class imbalance handling (NO split here)
- no train/test logic (handled elsewhere)
"""

from __future__ import annotations

import logging
import numpy as np
import pandas as pd
from pathlib import Path

logger = logging.getLogger(__name__)

MODEL1_FEATURES = [
    "avg_transaction_amount",
    "total_inflow",
    "total_outflow",
    "balance_avg",
    "financial_stability",
    "missed_payments",
    "avg_payment_delay",
    "on_time_payment_rate",
    "payment_frequency",
    "transaction_count",
    "activity_score",
    "account_age",
    "ehouwiya_verified",
    "reliability_score",
]

# =========================================================
# RISK ENGINE
# =========================================================

def _compute_risk_score(df: pd.DataFrame) -> pd.Series:
    """
    Continuous risk score in [0, 1]
    """
    return (
        0.30 * (df["missed_payments"] / (df["missed_payments"].max() + 1)) +
        0.25 * (1 - df["on_time_payment_rate"]) +
        0.20 * (df["avg_payment_delay"] / (df["avg_payment_delay"].max() + 1)) +
        0.15 * (1 - df["financial_stability"]) +
        0.10 * (1 - df["reliability_score"] / 100)
    ).clip(0, 1)


def _generate_label(df: pd.DataFrame, seed: int = 42) -> pd.Series:
    """
    Probabilistic label (not rule-based)
    """
    np.random.seed(seed)

    risk = _compute_risk_score(df)

    noise = np.random.normal(0, 0.12, len(df))
    prob_default = (risk + noise).clip(0, 1)

    # threshold defines default probability
    return (prob_default > 0.35).astype(int)


# =========================================================
# DATASET BUILDER (NO SPLIT)
# =========================================================

def build_snapshot_dataset(
    features: pd.DataFrame,
    label_col: str = "label",
    imbalance_target: float = 0.25,
) -> pd.DataFrame:

    df = features.copy()

    required = {"missed_payments", "on_time_payment_rate"}
    missing = required - set(df.columns)
    if missing:
        raise ValueError(f"Missing required columns: {missing}")

    # -----------------------------
    # LABEL GENERATION
    # -----------------------------
    df[label_col] = _generate_label(df)

    # -----------------------------
    # OPTIONAL IMBALANCE CONTROL
    # -----------------------------
    defaults = df[df[label_col] == 1]
    non_defaults = df[df[label_col] == 0]

    if len(defaults) / len(df) > imbalance_target:
        non_defaults = non_defaults.sample(
            int(len(defaults) / imbalance_target),
            random_state=42,
            replace=True,
        )

    df = pd.concat([defaults, non_defaults]).sample(frac=1, random_state=42)

    # -----------------------------
    # FINAL CLEANING
    # -----------------------------
    cols = ["user_id"] + MODEL1_FEATURES + [label_col]
    df = df[[c for c in cols if c in df.columns]].dropna()

    logger.info(
        "Snapshot dataset built | rows=%d | default_rate=%.2f%%",
        len(df),
        100 * df[label_col].mean(),
    )

    return df


# =========================================================
# TIME SERIES GENERATOR (OPTIONAL)
# =========================================================

def build_time_series_dataset(
    features: pd.DataFrame,
    months: int = 6,
    seed: int = 42,
) -> pd.DataFrame:

    np.random.seed(seed)
    rows = []

    for _, row in features.iterrows():

        base_risk = _compute_risk_score(pd.DataFrame([row])).iloc[0]
        balance = row.get("balance_avg", 1000)

        for m in range(months):

            drift = np.random.normal(0, 0.05)
            balance = balance * (1 + np.random.normal(0.01, 0.1))
            risk = np.clip(base_risk + drift + m * 0.02, 0, 1)

            rows.append({
                "user_id": row["user_id"],
                "month": m,
                "balance": balance,
                "risk_score": risk,
                "missed_payments": int(risk * 5),
                "on_time_payment_rate": max(
                    0, 1 - risk + np.random.normal(0, 0.05)
                ),
                "label_next_month": int(risk > 0.6),
            })

    return pd.DataFrame(rows)


# =========================================================
# IO HELPERS ONLY
# =========================================================

def save(dataset: pd.DataFrame, path: str | Path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    dataset.to_parquet(path, index=False)


def load(path: str | Path) -> pd.DataFrame:
    return pd.read_parquet(path)