"""
Transaction-based feature engineering.
Computes avg_transaction_amount, total_inflow, total_outflow, balance_avg,
financial_stability from raw wallet transaction records.
"""

import pandas as pd
import numpy as np
from typing import Optional


def compute_transaction_features(transactions: pd.DataFrame) -> pd.DataFrame:
    """
    Aggregate raw transaction records into per-user financial features.

    Args:
        transactions: DataFrame with columns:
            user_id, amount, direction ('in'/'out'), balance_after, created_at

    Returns:
        DataFrame indexed by user_id with derived financial features.
    """
    if transactions.empty:
        return pd.DataFrame()

    transactions = transactions.copy()
    transactions["created_at"] = pd.to_datetime(transactions["created_at"])

    inflow = (
        transactions[transactions["direction"] == "in"]
        .groupby("user_id")["amount"]
        .agg(total_inflow="sum", inflow_count="count")
    )

    outflow = (
        transactions[transactions["direction"] == "out"]
        .groupby("user_id")["amount"]
        .agg(total_outflow="sum", outflow_count="count")
    )

    avg_tx = (
        transactions.groupby("user_id")["amount"]
        .agg(avg_transaction_amount="mean", transaction_count="count")
    )

    balance = (
        transactions.groupby("user_id")["balance_after"]
        .agg(balance_avg="mean", balance_std="std", balance_min="min", balance_max="max")
    )

    features = avg_tx.join(inflow, how="left").join(outflow, how="left").join(balance, how="left")
    features = features.fillna(0)

    # Financial stability: penalise high variance relative to average balance
    # Score 0–1 where 1 = very stable
    features["financial_stability"] = _compute_financial_stability(
        features["balance_avg"], features["balance_std"]
    )

    features = features.drop(columns=["balance_std"])
    return features.reset_index()


def _compute_financial_stability(balance_avg: pd.Series, balance_std: pd.Series) -> pd.Series:
    """
    Compute a 0–1 stability score based on coefficient of variation.
    Low CV → high stability.
    """
    cv = balance_std / (balance_avg.abs() + 1e-9)
    # Sigmoid-like normalisation: stability = 1 / (1 + CV)
    return (1.0 / (1.0 + cv)).clip(0.0, 1.0)


def compute_balance_time_series(transactions: pd.DataFrame, freq: str = "W") -> pd.DataFrame:
    """
    Return a resampled balance time series per user — useful for trend analysis.

    Args:
        transactions: Raw transaction DataFrame.
        freq: Resampling frequency ('D'=daily, 'W'=weekly, 'M'=monthly).

    Returns:
        Multi-indexed (user_id, period) DataFrame with mean balance.
    """
    transactions = transactions.copy()
    transactions["created_at"] = pd.to_datetime(transactions["created_at"])
    transactions = transactions.set_index("created_at")

    result = (
        transactions.groupby("user_id")
        .resample(freq)["balance_after"]
        .mean()
        .reset_index()
        .rename(columns={"balance_after": "balance_avg", "created_at": "period"})
    )
    return result