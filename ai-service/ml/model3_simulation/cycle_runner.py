"""
model3_simulation/cycle_runner.py

Iterates through all tontine cycles for a single group simulation run.

For each cycle:
  1. Update user wallet balances (subtract previous cycle's collection)
  2. Sample payment outcomes for every member via default_model
  3. Compute payout via payout_engine
  4. Record cycle result
  5. Update user states for next cycle (balance, delay history, etc.)
"""

from __future__ import annotations

import logging
from copy import deepcopy
from datetime import date, timedelta
from typing import Optional

import numpy as np

from .default_model import UserCycleState, sample_payment_outcome, PaymentStatus
from .payout_engine import CyclePayoutResult, compute_payout

logger = logging.getLogger(__name__)


def run_cycles(
    user_states: list[UserCycleState],
    payout_order: dict[int, int],           # user_id → payout position
    n_cycles: int,
    start_date: date,
    cycle_interval_days: int = 30,
    stress_schedule: Optional[dict[int, float]] = None,   # cycle_number → stress_factor
    failure_threshold: float = 0.70,
    rng_seed: int = 42,
) -> tuple[list[CyclePayoutResult], list[dict]]:
    """
    Simulate all n_cycles for a tontine group.

    Args:
        user_states:          Initial per-user state objects.
        payout_order:         Payout position assignments.
        n_cycles:             Total number of tontine cycles (= group size).
        start_date:           First cycle due date.
        cycle_interval_days:  Days between cycle due dates.
        stress_schedule:      Optional mapping cycle_number → stress_factor.
        failure_threshold:    Pot collection threshold below which cycle is a failure.
        rng_seed:             Reproducibility seed.

    Returns:
        (cycle_results, user_histories)
          - cycle_results:  List of CyclePayoutResult (one per cycle).
          - user_histories: List of per-user dicts tracking outcomes over time.
    """
    rng = np.random.default_rng(rng_seed)
    states = deepcopy(user_states)
    stress_schedule = stress_schedule or {}

    cycle_results: list[CyclePayoutResult] = []
    # Initialise per-user history tracking
    user_histories: dict[int, dict] = {
        s.user_id: {
            "user_id": s.user_id,
            "statuses": [],
            "delays": [],
            "balance_history": [],
        }
        for s in states
    }

    for cycle_num in range(1, n_cycles + 1):
        due_date = start_date + timedelta(days=(cycle_num - 1) * cycle_interval_days)
        stress = stress_schedule.get(cycle_num, 1.0)

        logger.debug("Cycle %d/%d | due=%s | stress=%.2f", cycle_num, n_cycles, due_date, stress)

        # Sample outcomes for every user
        outcomes: dict[int, tuple[PaymentStatus, int]] = {}
        for s in states:
            s.cycle_number = cycle_num
            status, delay = sample_payment_outcome(s, stress_factor=stress, rng=rng)
            outcomes[s.user_id] = (status, delay)

            # Record history
            hist = user_histories[s.user_id]
            hist["statuses"].append(status)
            hist["delays"].append(delay)
            hist["balance_history"].append(round(s.wallet_balance, 2))

        # Compute cycle payout
        result = compute_payout(
            cycle_number=cycle_num,
            payout_order=payout_order,
            payment_outcomes=outcomes,
            amount_per_cycle=states[0].amount_per_cycle if states else 0,
            failure_threshold=failure_threshold,
        )
        cycle_results.append(result)

        # Update user states for next cycle
        states = _update_states(states, outcomes, result)

    return cycle_results, list(user_histories.values())


def _update_states(
    states: list[UserCycleState],
    outcomes: dict[int, tuple[PaymentStatus, int]],
    cycle_result: CyclePayoutResult,
) -> list[UserCycleState]:
    """
    Mutate user states to reflect the just-completed cycle.

    - Deduct contribution from balance for paying members.
    - Add payout to recipient's balance.
    - Slightly worsen risk_score for defaulters (feedback loop).
    """
    for s in states:
        status, _ = outcomes[s.user_id]

        if status in ("paid", "late"):
            s.wallet_balance = max(0.0, s.wallet_balance - s.amount_per_cycle)

        # Recipient receives the pot
        if s.user_id == cycle_result.recipient_user_id:
            s.wallet_balance += cycle_result.actual_pot

        # Risk feedback: defaulting slightly raises future risk
        if status == "defaulted":
            s.risk_score = min(0.99, s.risk_score * 1.05)
            s.avg_payment_delay = min(60, s.avg_payment_delay + 2)

        # Refresh liquidity score based on updated balance
        s.liquidity_score = _recompute_liquidity(s.wallet_balance, s.amount_per_cycle)

    return states


def _recompute_liquidity(balance: float, amount_due: float) -> float:
    """Simple liquidity: how many cycles' worth of contributions can the user cover."""
    if amount_due <= 0:
        return 1.0
    ratio = balance / amount_due
    # Saturates at 1.0 when balance >= 3× amount_due
    return float(np.clip(ratio / 3.0, 0.0, 1.0))