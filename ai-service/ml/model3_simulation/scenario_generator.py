"""
model3_simulation/scenario_generator.py

Generates named stress-test and base-case scenarios for the simulation engine.

A scenario is a dict of simulation parameters that override defaults.
The stress_schedule key maps cycle_number → stress_factor (>1 = harder conditions).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional


@dataclass
class Scenario:
    """A named simulation scenario with configurable parameters."""

    name: str
    description: str
    # Cycle-level stress multipliers on default probability
    stress_schedule: dict[int, float] = field(default_factory=dict)
    # Override base user risk scores (multiplicative factor)
    risk_multiplier: float = 1.0
    # Override amount per cycle (multiplicative)
    amount_multiplier: float = 1.0
    # Failure threshold override
    failure_threshold: Optional[float] = None
    # RNG seed (None = use simulator default)
    rng_seed: Optional[int] = None


# ---------------------------------------------------------------------------
# Built-in named scenarios
# ---------------------------------------------------------------------------

def base_case(n_cycles: int = 12) -> Scenario:
    """Normal operating conditions — no stress applied."""
    return Scenario(
        name="base_case",
        description="Normal conditions with no external shocks.",
        stress_schedule={c: 1.0 for c in range(1, n_cycles + 1)},
    )


def late_cycle_shock(n_cycles: int = 12, shock_start: int = 8) -> Scenario:
    """
    External financial shock hits in the final third of the tontine.
    Models events like an economic downturn mid-cycle.
    """
    schedule = {c: 1.0 for c in range(1, n_cycles + 1)}
    for c in range(shock_start, n_cycles + 1):
        schedule[c] = 1.8   # 80% increase in default probability
    return Scenario(
        name="late_cycle_shock",
        description=f"Financial shock from cycle {shock_start} onward.",
        stress_schedule=schedule,
    )


def early_defaults(n_cycles: int = 12) -> Scenario:
    """High-risk users default in the first few cycles."""
    schedule = {c: 1.0 for c in range(1, n_cycles + 1)}
    for c in [1, 2, 3]:
        schedule[c] = 2.0
    return Scenario(
        name="early_defaults",
        description="Elevated default risk in the first three cycles.",
        stress_schedule=schedule,
    )


def sustained_stress(n_cycles: int = 12, factor: float = 1.4) -> Scenario:
    """Persistently elevated stress across all cycles."""
    return Scenario(
        name="sustained_stress",
        description=f"Constant {factor}× stress applied across all cycles.",
        stress_schedule={c: factor for c in range(1, n_cycles + 1)},
        risk_multiplier=1.1,
    )


def optimistic(n_cycles: int = 12) -> Scenario:
    """Best-case scenario — users perform better than their risk scores suggest."""
    return Scenario(
        name="optimistic",
        description="Members outperform historical risk — best-case scenario.",
        stress_schedule={c: 0.7 for c in range(1, n_cycles + 1)},
        risk_multiplier=0.8,
    )


def get_all_scenarios(n_cycles: int = 12) -> list[Scenario]:
    """Return the full suite of standard scenarios."""
    return [
        base_case(n_cycles),
        optimistic(n_cycles),
        late_cycle_shock(n_cycles),
        early_defaults(n_cycles),
        sustained_stress(n_cycles),
    ]