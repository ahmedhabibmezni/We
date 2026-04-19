"""
model2_matching/evaluate.py

Evaluate the quality of formed tontine groups using balance and fairness metrics.

Metrics:
  - avg_group_risk           : Mean risk score across all groups
  - risk_std_between_groups  : Std of per-group average risks (low = consistent quality)
  - avg_intra_group_risk_std : Average risk spread within groups (higher = more diverse)
  - payout_preference_hit_rate : % of users who got their preferred payout position
  - contribution_cv          : Coefficient of variation of contributions within groups
  - n_valid_groups           : Count of groups passing hard constraints
"""

from __future__ import annotations

import json
import logging

import numpy as np
import pandas as pd

from .grouping_engine import GroupResult, groups_to_dataframe

logger = logging.getLogger(__name__)


def evaluate_groups(
    groups: list[GroupResult],
    user_pool: pd.DataFrame,
) -> dict:
    """
    Compute quality metrics for a set of formed groups.

    Args:
        groups:    Output of grouping_engine.form_groups().
        user_pool: User pool DataFrame (used to retrieve user attributes).

    Returns:
        Dictionary of metric_name → value.
    """
    if not groups:
        logger.warning("No groups to evaluate.")
        return {}

    risk_avgs = [g.avg_risk_score for g in groups]
    risk_stds = [g.risk_std for g in groups]
    sizes = [g.size for g in groups]
    penalties = [g.soft_penalty for g in groups]

    # Payout preference hit rate
    hit_rate = _payout_preference_hit_rate(groups, user_pool)

    # Contribution CV within groups
    contrib_cv = _avg_contribution_cv(groups, user_pool)

    metrics = {
        "n_valid_groups": len(groups),
        "total_members_placed": sum(sizes),
        "avg_group_size": round(np.mean(sizes), 2),
        "avg_group_risk": round(float(np.mean(risk_avgs)), 4),
        "risk_std_between_groups": round(float(np.std(risk_avgs)), 4),
        "avg_intra_group_risk_std": round(float(np.mean(risk_stds)), 4),
        "avg_soft_penalty": round(float(np.mean(penalties)), 4),
        "payout_preference_hit_rate": round(hit_rate, 4),
        "avg_contribution_cv": round(contrib_cv, 4),
    }

    logger.info("Group evaluation metrics:\n%s", json.dumps(metrics, indent=2))
    return metrics


def _payout_preference_hit_rate(groups: list[GroupResult], user_pool: pd.DataFrame) -> float:
    """Fraction of users who received their preferred payout position."""
    pref_col = "preferred_payout_position"
    if pref_col not in user_pool.columns:
        return float("nan")

    pref_map = user_pool.set_index("user_id")[pref_col].to_dict()
    hits = 0
    total = 0

    for g in groups:
        for uid, pos in g.payout_order.items():
            pref = pref_map.get(uid, -1)
            if pref != -1:
                total += 1
                if pref == pos:
                    hits += 1

    return hits / max(total, 1)


def _avg_contribution_cv(groups: list[GroupResult], user_pool: pd.DataFrame) -> float:
    """Average coefficient of variation of desired contributions within groups."""
    if "desired_contribution" not in user_pool.columns:
        return float("nan")

    contrib_map = user_pool.set_index("user_id")["desired_contribution"].to_dict()
    cvs = []
    for g in groups:
        contribs = [contrib_map.get(uid, 0) for uid in g.members]
        arr = np.array(contribs, dtype=float)
        mean = arr.mean()
        if mean > 0:
            cvs.append(arr.std() / mean)

    return float(np.mean(cvs)) if cvs else 0.0


def print_group_summary(groups: list[GroupResult]) -> None:
    """Pretty-print a concise summary of each formed group."""
    print(f"\n{'='*60}")
    print(f"  TONTINE GROUP FORMATION SUMMARY  ({len(groups)} groups)")
    print(f"{'='*60}")
    for g in groups:
        print(
            f"  Group {g.group_id:>3} | size={g.size} | "
            f"avg_risk={g.avg_risk_score:.3f} | "
            f"risk_std={g.risk_std:.3f} | "
            f"penalty={g.soft_penalty:.3f}"
        )
    print(f"{'='*60}\n")