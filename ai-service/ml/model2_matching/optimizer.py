"""
model2_matching/optimizer.py

Objective function and optimisation utilities for tontine group formation.

The optimiser minimises a composite objective over candidate groupings,
balancing group risk level, risk diversity, and soft-constraint penalties.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from typing import Callable

from .constraints import GroupConstraints, compute_soft_penalty


def group_objective(
    group: pd.DataFrame,
    constraints: GroupConstraints,
    target_risk_avg: float = 0.40,
) -> float:
    """
    Scalar objective for a single candidate group. Lower = better.

    Components:
      1. Deviation from target average risk
      2. Soft-constraint penalties (risk variance, urgency mismatch, amount spread)

    Args:
        group:            Rows from the user pool for this candidate group.
        constraints:      GroupConstraints instance.
        target_risk_avg:  Ideal average risk for a balanced group.

    Returns:
        Objective score (float, lower is better).
    """
    avg_risk = group["risk_score"].mean()
    risk_deviation = abs(avg_risk - target_risk_avg)
    soft_penalty = compute_soft_penalty(group, constraints)

    return risk_deviation + soft_penalty


def greedy_optimize(
    user_pool: pd.DataFrame,
    group_size: int,
    constraints: GroupConstraints,
    objective_fn: Callable | None = None,
    n_restarts: int = 10,
    random_state: int = 42,
) -> list[list[int]]:
    """
    Greedy + random-restart optimiser that partitions user_pool into groups.

    Strategy:
      - Sort users by risk_score.
      - Use stratified interleaving to seed balanced groups (low + high risk mix).
      - Apply random perturbations for n_restarts and keep best total objective.

    Args:
        user_pool:    DataFrame with user_id and risk_score columns.
        group_size:   Target number of members per group.
        constraints:  GroupConstraints for validity and penalty computation.
        objective_fn: Custom objective; defaults to group_objective.
        n_restarts:   Number of random perturbations to try.
        random_state: Seed for reproducibility.

    Returns:
        List of groups, each group = list of user_id values.
    """
    if objective_fn is None:
        objective_fn = lambda g: group_objective(g, constraints)

    rng = np.random.default_rng(random_state)

    best_groups: list[list[int]] = []
    best_score = float("inf")

    pool = user_pool.copy().reset_index(drop=True)
    n = len(pool)

    for restart in range(n_restarts):
        # Shuffle slightly after first iteration
        if restart > 0:
            noise = rng.normal(0, 0.05, n)
            pool = pool.assign(_sort_key=pool["risk_score"] + noise).sort_values("_sort_key")
        else:
            pool = pool.sort_values("risk_score")

        # Interleave: assign users to group slots in snake order
        indices = pool.index.tolist()
        n_groups = max(n // group_size, 1)
        assignments: list[list[int]] = [[] for _ in range(n_groups)]

        for slot, idx in enumerate(indices):
            g_idx = slot % n_groups
            if slot // n_groups % 2 == 1:
                g_idx = n_groups - 1 - g_idx          # snake direction
            assignments[g_idx].append(pool.loc[idx, "user_id"])

        # Evaluate total objective
        total_score = 0.0
        candidate_groups: list[list[int]] = []
        for members in assignments:
            grp = pool[pool["user_id"].isin(members)]
            if len(grp) < constraints.min_group_size:
                continue
            candidate_groups.append(members)
            total_score += objective_fn(grp)

        if total_score < best_score:
            best_score = total_score
            best_groups = candidate_groups

    return best_groups