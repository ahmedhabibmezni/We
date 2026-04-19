"""
model3_simulation/simulator.py

Main simulation engine — orchestrates Monte Carlo runs for one or more tontine groups.

For each group:
  - Builds UserCycleState objects from group composition data
  - Runs N Monte Carlo iterations (each with a different RNG seed)
  - Aggregates outcomes into summary statistics
  - Optionally runs a battery of stress-test scenarios

Usage (programmatic):
    from ml.model3_simulation.simulator import TontineSimulator

    sim = TontineSimulator(n_iterations=500)
    results = sim.simulate_group(group_data, user_pool)
    print(results.summary())

Usage (CLI):
    python -m ml.model3_simulation.simulator \
        --groups  path/to/groups.parquet \
        --pool    path/to/user_pool.parquet \
        --output  path/to/sim_results.json
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd

from .default_model import UserCycleState
from .cycle_runner import run_cycles
from .payout_engine import compute_cumulative_payout_stats
from .scenario_generator import Scenario, get_all_scenarios, base_case

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")


@dataclass
class SimulationResult:
    """Aggregated results from N Monte Carlo iterations for one group."""

    group_id: int
    n_iterations: int
    n_cycles: int
    scenario_name: str

    # Aggregated metrics (mean ± std across iterations)
    failure_rate_mean: float
    failure_rate_std: float
    collection_rate_mean: float
    collection_rate_std: float
    avg_defaulters_mean: float
    total_shortfall_mean: float

    # Cycle-by-cycle default probability (mean across iterations)
    cycle_default_probs: list[float]

    # Raw per-iteration stats for deeper analysis
    raw_iterations: list[dict] = field(default_factory=list)

    def summary(self) -> dict:
        return {
            "group_id": self.group_id,
            "scenario": self.scenario_name,
            "n_iterations": self.n_iterations,
            "n_cycles": self.n_cycles,
            "failure_rate": f"{self.failure_rate_mean:.2%} ± {self.failure_rate_std:.2%}",
            "collection_rate": f"{self.collection_rate_mean:.2%} ± {self.collection_rate_std:.2%}",
            "avg_defaulters_per_cycle": round(self.avg_defaulters_mean, 2),
            "total_shortfall_mean": round(self.total_shortfall_mean, 2),
            "cycle_default_probs": [round(p, 4) for p in self.cycle_default_probs],
        }


class TontineSimulator:
    """Monte Carlo simulator for tontine group performance."""

    def __init__(
        self,
        n_iterations: int = 300,
        cycle_interval_days: int = 30,
        failure_threshold: float = 0.70,
        start_date: Optional[date] = None,
        run_stress_tests: bool = True,
    ) -> None:
        self.n_iterations = n_iterations
        self.cycle_interval_days = cycle_interval_days
        self.failure_threshold = failure_threshold
        self.start_date = start_date or date.today()
        self.run_stress_tests = run_stress_tests

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def simulate_group(
        self,
        group: dict,
        user_pool: pd.DataFrame,
        scenario: Optional[Scenario] = None,
    ) -> SimulationResult:
        """
        Run Monte Carlo simulation for a single tontine group.

        Args:
            group:     Group dict with keys: group_id, members (list of user_ids),
                       payout_order (dict user_id→position), avg_contribution.
            user_pool: Full user pool DataFrame containing risk and financial features.
            scenario:  Simulation scenario (defaults to base_case).

        Returns:
            SimulationResult with aggregated metrics.
        """
        if scenario is None:
            scenario = base_case(n_cycles=group.get("size", len(group["members"])))

        n_cycles = len(group["members"])
        user_states = self._build_user_states(group, user_pool, scenario, n_cycles)
        payout_order: dict[int, int] = group["payout_order"]

        iter_stats: list[dict] = []
        cycle_default_counts = np.zeros(n_cycles)

        for iteration in range(self.n_iterations):
            seed = iteration * 1000 + group["group_id"]
            cycle_results, _ = run_cycles(
                user_states=user_states,
                payout_order=payout_order,
                n_cycles=n_cycles,
                start_date=self.start_date,
                cycle_interval_days=self.cycle_interval_days,
                stress_schedule=scenario.stress_schedule,
                failure_threshold=self.failure_threshold,
                rng_seed=seed,
            )

            stats = compute_cumulative_payout_stats(cycle_results)
            iter_stats.append(stats)

            for i, cr in enumerate(cycle_results):
                cycle_default_counts[i] += cr.n_defaulted

        # Aggregate
        failure_rates    = np.array([s.get("failure_rate", 0) for s in iter_stats])
        collection_rates = np.array([s.get("collection_rate", 0) for s in iter_stats])
        shortfalls       = np.array([s.get("total_shortfall", 0) for s in iter_stats])
        avg_defaulters   = np.array([s.get("avg_defaulters_per_cycle", 0) for s in iter_stats])

        cycle_default_probs = (cycle_default_counts / (self.n_iterations * len(user_states))).tolist()

        result = SimulationResult(
            group_id=group["group_id"],
            n_iterations=self.n_iterations,
            n_cycles=n_cycles,
            scenario_name=scenario.name,
            failure_rate_mean=float(failure_rates.mean()),
            failure_rate_std=float(failure_rates.std()),
            collection_rate_mean=float(collection_rates.mean()),
            collection_rate_std=float(collection_rates.std()),
            avg_defaulters_mean=float(avg_defaulters.mean()),
            total_shortfall_mean=float(shortfalls.mean()),
            cycle_default_probs=cycle_default_probs,
            raw_iterations=iter_stats,
        )

        logger.info(
            "Group %d | %s | failure_rate=%.2f%% | collection_rate=%.2f%%",
            group["group_id"],
            scenario.name,
            result.failure_rate_mean * 100,
            result.collection_rate_mean * 100,
        )
        return result

    def simulate_all_scenarios(
        self,
        group: dict,
        user_pool: pd.DataFrame,
    ) -> list[SimulationResult]:
        """Run the full scenario battery for a group."""
        n_cycles = len(group["members"])
        scenarios = get_all_scenarios(n_cycles=n_cycles)
        return [self.simulate_group(group, user_pool, s) for s in scenarios]

    # ------------------------------------------------------------------
    # Internals
    # ------------------------------------------------------------------

    def _build_user_states(
        self,
        group: dict,
        user_pool: pd.DataFrame,
        scenario: Scenario,
        n_cycles: int,
    ) -> list[UserCycleState]:
        """Construct UserCycleState objects for every group member."""
        member_ids = group["members"]
        pool = user_pool[user_pool["user_id"].isin(member_ids)].set_index("user_id")

        amount_per_cycle = group.get("avg_contribution", 1000.0) * scenario.amount_multiplier
        payout_order = group["payout_order"]

        states = []
        for uid in member_ids:
            row = pool.loc[uid] if uid in pool.index else {}

            risk = float(row.get("risk_score", 0.3)) * scenario.risk_multiplier
            risk = np.clip(risk, 0.0, 0.99)

            states.append(UserCycleState(
                user_id=uid,
                risk_score=risk,
                avg_payment_delay=float(row.get("avg_payment_delay", 5.0)),
                wallet_balance=float(row.get("balance_avg", amount_per_cycle * 2)),
                amount_per_cycle=amount_per_cycle,
                liquidity_score=float(row.get("liquidity_score",
                    min(1.0, float(row.get("balance_avg", amount_per_cycle * 2)) / (amount_per_cycle * 3 + 1e-9))
                )),
                cycle_number=1,
                payout_order_position=payout_order.get(uid, n_cycles),
            ))
        return states


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _parse_args(argv):
    p = argparse.ArgumentParser(description="Run tontine group simulations.")
    p.add_argument("--groups", required=True, help="Path to groups parquet (from grouping_engine).")
    p.add_argument("--pool",   required=True, help="Path to user pool parquet.")
    p.add_argument("--output", default="simulation_results.json")
    p.add_argument("--iterations", type=int, default=300)
    p.add_argument("--stress-tests", action="store_true", default=False)
    return p.parse_args(argv)


if __name__ == "__main__":
    args = _parse_args(sys.argv[1:])

    # load JSON groups (MODEL 2 output)
    with open(args.groups, "r", encoding="utf-8") as f:
        groups_data = json.load(f)

    groups = groups_data["groups"]

    # load user pool
    pool_df = pd.read_parquet(args.pool)

    simulator = TontineSimulator(
        n_iterations=args.iterations,
        run_stress_tests=args.stress_tests,
    )

    all_results = []
    for group in groups:
        if args.stress_tests:
            results = simulator.simulate_all_scenarios(group, pool_df)
        else:
            results = [simulator.simulate_group(group, pool_df)]

        all_results.extend([r.summary() for r in results])

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    with open(out_path, "w") as f:
        json.dump(all_results, f, indent=2)

    logger.info("Results saved → %s", out_path)