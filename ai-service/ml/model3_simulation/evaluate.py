"""
model3_simulation/evaluate.py

Evaluate simulation outputs: compute group success/failure metrics,
stress-test comparisons, and cycle-by-cycle risk profiles.

Metrics reported:
  - group_success_rate       : % of groups with failure_rate < threshold
  - avg_collection_rate      : Average fraction of expected pot collected
  - worst_case_shortfall     : 95th-percentile total shortfall (stress test)
  - cycle_risk_profile       : Mean default probability per cycle
  - scenario_comparison      : Side-by-side metrics across all scenarios
"""

from __future__ import annotations

import json
import logging
from typing import Optional

import numpy as np
import pandas as pd

from .simulator import SimulationResult

logger = logging.getLogger(__name__)

# A group is considered "successful" if fewer than this fraction of cycles fail
SUCCESS_FAILURE_RATE_THRESHOLD = 0.20


def evaluate_simulation_results(
    results: list[SimulationResult],
    success_threshold: float = SUCCESS_FAILURE_RATE_THRESHOLD,
) -> dict:
    """
    Aggregate evaluation metrics across all simulation results.

    Args:
        results:           List of SimulationResult objects (may span multiple
                           groups and scenarios).
        success_threshold: Max failure_rate for a group to be considered successful.

    Returns:
        Nested dict of metrics.
    """
    if not results:
        return {}

    base_results   = [r for r in results if r.scenario_name == "base_case"]
    stress_results = [r for r in results if r.scenario_name != "base_case"]

    metrics = {
        "total_simulations": len(results),
        "base_case": _aggregate_results(base_results, success_threshold),
        "stress_tests": _aggregate_results(stress_results, success_threshold),
        "scenario_comparison": _scenario_comparison(results),
        "cycle_risk_profile": _mean_cycle_risk(base_results),
    }

    logger.info("Simulation evaluation:\n%s", json.dumps(
        {k: v for k, v in metrics.items() if k != "cycle_risk_profile"}, indent=2
    ))
    return metrics


def _aggregate_results(results: list[SimulationResult], success_threshold: float) -> dict:
    if not results:
        return {}

    failure_rates    = np.array([r.failure_rate_mean for r in results])
    collection_rates = np.array([r.collection_rate_mean for r in results])
    shortfalls       = np.array([r.total_shortfall_mean for r in results])

    n_successful = (failure_rates < success_threshold).sum()

    return {
        "n_groups": len(results),
        "group_success_rate": round(float(n_successful / len(results)), 4),
        "avg_failure_rate": round(float(failure_rates.mean()), 4),
        "p95_failure_rate": round(float(np.percentile(failure_rates, 95)), 4),
        "avg_collection_rate": round(float(collection_rates.mean()), 4),
        "p5_collection_rate": round(float(np.percentile(collection_rates, 5)), 4),
        "avg_shortfall": round(float(shortfalls.mean()), 2),
        "p95_shortfall": round(float(np.percentile(shortfalls, 95)), 2),
    }


def _scenario_comparison(results: list[SimulationResult]) -> dict:
    """Group results by scenario name and compute per-scenario mean metrics."""
    from collections import defaultdict

    by_scenario: dict[str, list[SimulationResult]] = defaultdict(list)
    for r in results:
        by_scenario[r.scenario_name].append(r)

    comparison = {}
    for scenario_name, sc_results in by_scenario.items():
        fr = np.mean([r.failure_rate_mean for r in sc_results])
        cr = np.mean([r.collection_rate_mean for r in sc_results])
        comparison[scenario_name] = {
            "avg_failure_rate": round(float(fr), 4),
            "avg_collection_rate": round(float(cr), 4),
            "n_groups": len(sc_results),
        }
    return comparison


def _mean_cycle_risk(results: list[SimulationResult]) -> list[float]:
    """Compute the mean default probability per cycle across all groups."""
    if not results:
        return []

    max_cycles = max(len(r.cycle_default_probs) for r in results)
    matrix = np.zeros((len(results), max_cycles))
    for i, r in enumerate(results):
        probs = r.cycle_default_probs
        matrix[i, : len(probs)] = probs

    return [round(float(v), 4) for v in matrix.mean(axis=0)]


def print_evaluation_report(metrics: dict) -> None:
    """Pretty-print the evaluation report to stdout."""
    print("\n" + "=" * 65)
    print("  TONTINE SIMULATION EVALUATION REPORT")
    print("=" * 65)

    for section in ["base_case", "stress_tests"]:
        data = metrics.get(section, {})
        if not data:
            continue
        label = section.replace("_", " ").upper()
        print(f"\n  [{label}]  ({data.get('n_groups', 0)} groups)")
        print(f"    Group success rate  : {data.get('group_success_rate', 0):.1%}")
        print(f"    Avg failure rate    : {data.get('avg_failure_rate', 0):.1%}")
        print(f"    Avg collection rate : {data.get('avg_collection_rate', 0):.1%}")
        print(f"    Avg shortfall       : {data.get('avg_shortfall', 0):,.2f}")

    print("\n  [SCENARIO COMPARISON]")
    for sc, sc_data in metrics.get("scenario_comparison", {}).items():
        print(
            f"    {sc:<25} fail={sc_data['avg_failure_rate']:.1%}  "
            f"collect={sc_data['avg_collection_rate']:.1%}"
        )

    print("=" * 65 + "\n")