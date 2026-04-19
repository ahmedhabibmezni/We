"""
model2_matching/grouping_engine.py

Core matching algorithm: takes the user pool and produces balanced tontine groups.

Pipeline:
  1. Filter out users who violate hard constraints individually
  2. Run greedy_optimize to partition users into candidate groups
  3. Validate each group against hard constraints
  4. Assign payout positions within each group
  5. Return GroupResult objects with full metadata
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Optional

import numpy as np
import pandas as pd

from .constraints import GroupConstraints, is_valid_group, compute_soft_penalty
from .optimizer import greedy_optimize

logger = logging.getLogger(__name__)


@dataclass
class GroupResult:
    """Represents one formed tontine group."""

    group_id: int
    members: list[int]                     # list of user_ids
    size: int
    avg_risk_score: float
    risk_std: float
    avg_contribution: float
    payout_order: dict[int, int]           # user_id → payout position (1-based)
    soft_penalty: float
    metadata: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "group_id": self.group_id,
            "members": self.members,
            "size": self.size,
            "avg_risk_score": self.avg_risk_score,
            "risk_std": self.risk_std,
            "avg_contribution": self.avg_contribution,
            "payout_order": self.payout_order,
            "soft_penalty": self.soft_penalty,
            **self.metadata,
        }


def form_groups(
    user_pool: pd.DataFrame,
    target_group_size: int = 8,
    constraints: Optional[GroupConstraints] = None,
    n_restarts: int = 15,
    random_state: int = 42,
) -> list[GroupResult]:
    """
    Main entry point: form balanced tontine groups from a user pool.

    Args:
        user_pool:         Output of dataset_builder.build_user_pool().
        target_group_size: Target number of members per group.
        constraints:       GroupConstraints (uses defaults if None).
        n_restarts:        Optimiser restarts (more = better quality, slower).
        random_state:      Reproducibility seed.

    Returns:
        List of GroupResult objects (only valid groups are returned).
    """
    if constraints is None:
        constraints = GroupConstraints(
            min_group_size=max(3, target_group_size - 2),
            max_group_size=target_group_size + 2,
        )

    logger.info(
        "Forming groups: %d users | target_size=%d | restarts=%d",
        len(user_pool), target_group_size, n_restarts,
    )

    # Run optimiser
    raw_groups = greedy_optimize(
        user_pool=user_pool,
        group_size=target_group_size,
        constraints=constraints,
        n_restarts=n_restarts,
        random_state=random_state,
    )

    results: list[GroupResult] = []
    rejected = 0

    for gid, member_ids in enumerate(raw_groups, start=1):
        grp_df = user_pool[user_pool["user_id"].isin(member_ids)].copy()

        valid, reason = is_valid_group(grp_df, constraints)
        if not valid:
            logger.debug("Group %d rejected: %s", gid, reason)
            rejected += 1
            continue

        payout_order = _assign_payout_positions(grp_df)
        penalty = compute_soft_penalty(grp_df, constraints)

        result = GroupResult(
            group_id=gid,
            members=member_ids,
            size=len(member_ids),
            avg_risk_score=round(float(grp_df["risk_score"].mean()), 4),
            risk_std=round(float(grp_df["risk_score"].std()), 4),
            avg_contribution=round(float(grp_df["desired_contribution"].mean()), 2),
            payout_order=payout_order,
            soft_penalty=round(penalty, 4),
            metadata={
                "risk_min": round(float(grp_df["risk_score"].min()), 4),
                "risk_max": round(float(grp_df["risk_score"].max()), 4),
                "income_levels": grp_df.get("income_level", pd.Series(dtype=int)).tolist(),
            },
        )
        results.append(result)

    logger.info(
        "Groups formed: %d valid | %d rejected.", len(results), rejected
    )
    return results


def _assign_payout_positions(group: pd.DataFrame) -> dict[int, int]:
    """
    Assign payout positions respecting user preferences and urgency.

    Rules (priority order):
      1. Honour explicit preferred_payout_position if no conflict.
      2. Assign higher urgency → earlier position.
      3. Remaining slots filled in order of risk_score (lower risk → earlier).
    """
    n = len(group)
    positions = list(range(1, n + 1))
    assigned: dict[str, int] = {}
    taken_positions: set[int] = set()

    df = group[["user_id", "preferred_payout_position", "urgency_level", "risk_score"]].copy()
    df = df.fillna({"preferred_payout_position": -1, "urgency_level": 3})

    # Pass 1: honour explicit position preferences (no conflict)
    pref_users = df[df["preferred_payout_position"].isin(positions)]
    pos_counts = pref_users["preferred_payout_position"].value_counts()
    for pos, count in pos_counts.items():
        if count == 1:
            uid = pref_users[pref_users["preferred_payout_position"] == pos]["user_id"].iloc[0]
            assigned[str(uid)] = int(pos)
            taken_positions.add(int(pos))

    # Pass 2: remaining users sorted by urgency desc, risk asc
    remaining = df[~df["user_id"].isin(assigned.keys())].sort_values(
        ["urgency_level", "risk_score"], ascending=[False, True]
    )
    free_positions = sorted(set(positions) - taken_positions)

    for (_, row), pos in zip(remaining.iterrows(), free_positions):
        assigned[str(row["user_id"])] = pos

    return assigned


def groups_to_dataframe(groups: list[GroupResult]) -> pd.DataFrame:
    """Flatten a list of GroupResult objects into a long-format DataFrame."""
    rows = []
    for g in groups:
        for uid, pos in g.payout_order.items():
            rows.append({
                "group_id": g.group_id,
                "user_id": uid,
                "payout_position": pos,
                "group_avg_risk": g.avg_risk_score,
                "group_risk_std": g.risk_std,
                "group_size": g.size,
                "soft_penalty": g.soft_penalty,
            })
    return pd.DataFrame(rows)