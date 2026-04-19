"""
model3_simulation/default_model.py

Probabilistic model for individual payment outcomes within a single tontine cycle.

For each user in each cycle the model draws a payment outcome:
  - 'paid'     : on-time payment
  - 'late'     : payment received after delay_days > 0
  - 'defaulted': no payment received this cycle

The probability of each outcome is derived from the user's risk_score,
avg_payment_delay, and liquidity_score, with optional cycle-level stress factors.
"""

from __future__ import annotations

import numpy as np
from dataclasses import dataclass
from typing import Literal

PaymentStatus = Literal["paid", "late", "defaulted"]


@dataclass
class UserCycleState:
    """State of a single user at the start of a cycle."""

    user_id: int
    risk_score: float           # 0–1 probability of default (from Model 1)
    avg_payment_delay: float    # average days late historically
    wallet_balance: float       # current wallet balance
    amount_per_cycle: float     # required contribution for this cycle
    liquidity_score: float      # 0–1 ability to pay from current funds
    cycle_number: int
    payout_order_position: int  # position in the group (1 = first to receive)


def sample_payment_outcome(
    state: UserCycleState,
    stress_factor: float = 1.0,
    rng: np.random.Generator | None = None,
) -> tuple[PaymentStatus, int]:
    """
    Draw a stochastic payment outcome for a user in a given cycle.

    The stress_factor amplifies the default probability (>1 = harsher conditions).

    Args:
        state:         Current user cycle state.
        stress_factor: Multiplier on default probability (1.0 = normal).
        rng:           NumPy random generator (uses global default if None).

    Returns:
        (status, delay_days)  — delay_days is 0 for 'paid', >0 for 'late',
                                irrelevant for 'defaulted'.
    """
    if rng is None:
        rng = np.random.default_rng()

    # Base default probability — blend risk_score and liquidity shortfall
    liquidity_shortfall = max(0.0, 1.0 - state.liquidity_score)
    p_default = np.clip(
        state.risk_score * 0.7 + liquidity_shortfall * 0.3,
        0.0, 1.0,
    ) * stress_factor

    # Cap to avoid certainty
    p_default = np.clip(p_default, 0.0, 0.95)

    # Probability of being late (conditional on not defaulting)
    # Users with high avg_payment_delay are more likely to be late
    p_late_given_not_default = np.clip(state.avg_payment_delay / 30.0, 0.0, 0.80)

    u = rng.uniform()
    if u < p_default:
        return "defaulted", 0

    u2 = rng.uniform()
    if u2 < p_late_given_not_default:
        # Sample delay from a gamma distribution parameterised by avg_payment_delay
        shape = max(1.0, state.avg_payment_delay / 3.0)
        delay = int(rng.gamma(shape=shape, scale=3.0)) + 1
        return "late", delay

    return "paid", 0


def compute_group_default_probability(user_states: list[UserCycleState]) -> float:
    """
    Estimate the probability that at least one member defaults in a cycle.

    Uses the independence approximation:
        P(≥1 default) = 1 − ∏ (1 − p_default_i)
    """
    p_no_default = 1.0
    for s in user_states:
        p_default_i = np.clip(s.risk_score * 0.7 + max(0, 1 - s.liquidity_score) * 0.3, 0, 0.95)
        p_no_default *= 1.0 - p_default_i
    return float(1.0 - p_no_default)