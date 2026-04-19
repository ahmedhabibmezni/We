"""
model2_matching/constraints.py

Hard and soft constraints applied during group formation.

Hard constraints:  must be satisfied for a group to be valid.
Soft constraints:  violation adds a penalty to the group's objective score.
"""

from __future__ import annotations

import warnings

import numpy as np
import pandas as pd
from dataclasses import dataclass


@dataclass
class GroupConstraints:
    """Configurable constraint parameters."""

    # Hard constraints
    min_group_size: int = 5
    max_group_size: int = 12
    max_group_risk_avg: float = 0.60        # discard groups above this average risk
    contribution_tolerance: float = 0.20   # ±20% spread around median contribution

    # Soft constraint weights (penalties in optimiser objective)
    weight_risk_variance: float = 1.0      # penalise unbalanced risk distribution
    weight_urgency_mismatch: float = 0.5   # penalise urgency / position mismatches
    weight_amount_mismatch: float = 0.8    # penalise contribution amount spread


def is_valid_group(group: pd.DataFrame, constraints: GroupConstraints) -> tuple[bool, str]:
    """
    Check hard constraints for a proposed group.

    Returns:
        (is_valid: bool, reason: str)  reason is empty string when valid.
    """
    n = len(group)

    if n < constraints.min_group_size:
        return False, f"Too small: {n} < {constraints.min_group_size}"

    if n > constraints.max_group_size:
        return False, f"Too large: {n} > {constraints.max_group_size}"

    avg_risk = group["risk_score"].mean()
    if avg_risk > constraints.max_group_risk_avg:
        return False, f"Average risk too high: {avg_risk:.3f} > {constraints.max_group_risk_avg}"

    # Contribution homogeneity check
    if "desired_contribution" in group.columns:
        contribs = group["desired_contribution"].astype(float)
        median_c = contribs.median()
        if median_c > 0:
            spread = (contribs - median_c).abs() / (median_c + 1e-9)
            if (spread > constraints.contribution_tolerance).any():
                return False, "Contribution amounts are too heterogeneous"

    return True, ""


def compute_soft_penalty(group: pd.DataFrame, constraints: GroupConstraints) -> float:
    """
    Compute a scalar penalty for a candidate group based on soft constraints.
    Lower is better.
    """
    penalty = 0.0

    # 1. Risk variance penalty — prefer groups with diverse but balanced risk
    risk_var = group["risk_score"].astype(float).var()
    penalty += constraints.weight_risk_variance * risk_var

    # 2. Urgency / position alignment penalty
    #    High-urgency users should get earlier payout positions.
    #    We measure misalignment via Spearman-like correlation.
    #
    #    Guard: np.corrcoef divides by standard deviation internally.
    #    If urgency_level or preferred_payout_position is constant across all
    #    members (e.g. all set to -1 = "no preference"), std = 0 and numpy
    #    raises RuntimeWarning: invalid value encountered in divide.
    #    We skip the penalty entirely when either column is constant — a group
    #    where everyone has no position preference has zero misalignment.
    if "urgency_level" in group.columns and "preferred_payout_position" in group.columns:
        urgency_rank  = group["urgency_level"].astype(float).rank(ascending=False)
        position_rank = group["preferred_payout_position"].astype(float).rank(ascending=True)

        u_std = urgency_rank.std()
        p_std = position_rank.std()

        if len(group) > 1 and u_std > 0 and p_std > 0:
            # Both columns have variance — safe to compute correlation
            corr = float(np.corrcoef(urgency_rank.values, position_rank.values)[0, 1])
            if np.isfinite(corr):
                mismatch = max(0.0, -corr)   # only penalise negative correlation
                penalty += constraints.weight_urgency_mismatch * mismatch
        # else: constant column → no misalignment penalty (skip silently)

    # 3. Amount spread penalty
    if "desired_contribution" in group.columns:
        dc   = group["desired_contribution"].astype(float)
        mean = dc.mean()
        if mean > 0:
            spread = dc.std() / (mean + 1e-9)
            penalty += constraints.weight_amount_mismatch * spread

    return float(penalty)