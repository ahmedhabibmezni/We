"""
model3_simulation/payout_engine.py

Handles payout disbursement logic within a simulated tontine cycle.

Rules:
  - Each cycle, all members contribute amount_per_cycle.
  - The member whose turn it is (payout_order_position == cycle_number)
    receives the pot = sum of all successful contributions.
  - If members default, the pot is reduced; the receiving member may get
    a partial payout or the cycle may be flagged as a failure.
  - Late payments are collected but reduce the effective pot timing.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


@dataclass
class CyclePayoutResult:
    """Outcome of a single tontine cycle's payout."""

    cycle_number: int
    recipient_user_id: int
    expected_pot: float          # What the pot would be if everyone paid
    actual_pot: float            # What was actually collected
    shortfall: float             # expected - actual
    n_paid: int
    n_late: int
    n_defaulted: int
    is_failure: bool             # True if actual_pot < failure_threshold * expected_pot
    late_collection: float       # Amount still outstanding (to be collected next cycle)


def compute_payout(
    cycle_number: int,
    payout_order: dict[int, int],          # user_id → position
    payment_outcomes: dict[int, tuple[str, int]],   # user_id → (status, delay_days)
    amount_per_cycle: float,
    failure_threshold: float = 0.70,
) -> CyclePayoutResult:
    """
    Calculate the payout for the current cycle given individual payment outcomes.

    Args:
        cycle_number:       1-based index of the current cycle.
        payout_order:       Mapping user_id → payout position.
        payment_outcomes:   Output of default_model.sample_payment_outcome per user.
        amount_per_cycle:   Required contribution per member.
        failure_threshold:  Fraction of expected pot below which cycle is a failure.

    Returns:
        CyclePayoutResult with full accounting of the cycle.
    """
    # Identify who receives the payout this cycle
    recipient = _find_recipient(payout_order, cycle_number)

    n_members = len(payout_order)
    expected_pot = amount_per_cycle * n_members

    n_paid = 0
    n_late = 0
    n_defaulted = 0
    actual_collected = 0.0
    late_outstanding = 0.0

    for user_id, (status, delay_days) in payment_outcomes.items():
        if status == "paid":
            n_paid += 1
            actual_collected += amount_per_cycle
        elif status == "late":
            n_late += 1
            # Late payments count toward the pot but flagged separately
            actual_collected += amount_per_cycle
            late_outstanding += amount_per_cycle   # will need re-scheduling note
        else:  # defaulted
            n_defaulted += 1

    shortfall = max(0.0, expected_pot - actual_collected)
    is_failure = actual_collected < failure_threshold * expected_pot

    return CyclePayoutResult(
        cycle_number=cycle_number,
        recipient_user_id=recipient if recipient is not None else -1,
        expected_pot=round(expected_pot, 2),
        actual_pot=round(actual_collected, 2),
        shortfall=round(shortfall, 2),
        n_paid=n_paid,
        n_late=n_late,
        n_defaulted=n_defaulted,
        is_failure=is_failure,
        late_collection=round(late_outstanding, 2),
    )


def _find_recipient(payout_order: dict[int, int], cycle_number: int) -> Optional[int]:
    """Return the user_id of the member scheduled to receive payout this cycle."""
    for user_id, position in payout_order.items():
        if position == cycle_number:
            return user_id
    return None


def compute_cumulative_payout_stats(results: list[CyclePayoutResult]) -> dict:
    """Summarise payout outcomes across all cycles."""
    n_cycles = len(results)
    if n_cycles == 0:
        return {}

    n_failures = sum(r.is_failure for r in results)
    total_shortfall = sum(r.shortfall for r in results)
    total_expected = sum(r.expected_pot for r in results)
    total_actual = sum(r.actual_pot for r in results)

    return {
        "n_cycles": n_cycles,
        "n_failure_cycles": n_failures,
        "failure_rate": round(n_failures / n_cycles, 4),
        "total_expected_pot": round(total_expected, 2),
        "total_actual_pot": round(total_actual, 2),
        "total_shortfall": round(total_shortfall, 2),
        "collection_rate": round(total_actual / max(total_expected, 1), 4),
        "avg_defaulters_per_cycle": round(
            sum(r.n_defaulted for r in results) / n_cycles, 2
        ),
    }