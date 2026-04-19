"""
ml/model2_matching/run.py
=========================
Entry point to run the full Model 2 (Matching / Grouping Engine) pipeline.

Usage (from project root tontine-ai/):
  python -m ml.model2_matching.run                        # demo data
  python -m ml.model2_matching.run --source db            # real PostgreSQL
  python -m ml.model2_matching.run --source db --group-size 6
  python -m ml.model2_matching.run --source db --debug    # show diagnostics
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import uuid
from pathlib import Path

import numpy as np
import pandas as pd
import yaml

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from ml.model2_matching.dataset_builder import build_user_pool, _cast_decimals
from ml.model2_matching.grouping_engine import form_groups, groups_to_dataframe
from ml.model2_matching.evaluate import evaluate_groups, print_group_summary
from ml.model2_matching.constraints import GroupConstraints, is_valid_group

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
)
logger = logging.getLogger("model2.run")

CONFIG_PATH = Path(__file__).parent / "config.yaml"


# =============================================================================
# JSON ENCODER — handles UUID, numpy types, decimal.Decimal
# =============================================================================

class SafeEncoder(json.JSONEncoder):
    """JSON encoder that converts non-serialisable types automatically."""
    def default(self, obj):
        import decimal
        if isinstance(obj, uuid.UUID):
            return str(obj)
        if isinstance(obj, decimal.Decimal):
            return float(obj)
        if isinstance(obj, (np.integer,)):
            return int(obj)
        if isinstance(obj, (np.floating,)):
            return float(obj)
        if isinstance(obj, np.ndarray):
            return obj.tolist()
        return super().default(obj)


# =============================================================================
# CONFIG
# =============================================================================

def load_config() -> dict:
    with open(CONFIG_PATH) as f:
        return yaml.safe_load(f)


# =============================================================================
# DATA SOURCES
# =============================================================================

def load_demo_data() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Synthetic data — no DB required."""
    np.random.seed(42)
    n = 50
    user_ids = [f"user-{i:03d}" for i in range(1, n + 1)]

    low  = np.random.uniform(0.05, 0.20, 15)
    med  = np.random.uniform(0.25, 0.60, 20)
    high = np.random.uniform(0.65, 0.97, 15)
    scores = np.concatenate([low, med, high])
    np.random.shuffle(scores)

    risk_scores = pd.DataFrame({
        "user_id":    user_ids,
        "risk_score": scores.round(4),
    })

    feature_store = pd.DataFrame({
        "user_id":              user_ids,
        "financial_stability":  np.random.uniform(0.1, 0.95, n).round(3),
        "activity_score":       np.random.randint(15, 95, n).astype(float),
        "on_time_payment_rate": np.random.uniform(0.3, 1.0, n).round(2),
        "total_inflow":         np.random.uniform(200, 5000, n).round(3),
        "total_outflow":        np.random.uniform(150, 4800, n).round(3),
    })

    tontine_preferences = pd.DataFrame({
        "user_id":                   user_ids,
        "desired_contribution":      np.random.choice([200, 250, 300, 400, 500], n).astype(float),
        "urgency_level":             np.random.randint(1, 6, n).astype(float),
        "desired_pass_month":        np.random.randint(1, 13, n).astype(float),
        "preferred_payout_position": np.random.choice([-1, 1, 2, 3, 4, 5], n).astype(float),
        "group_size_constraint_min": np.full(n, 5.0),
        "group_size_constraint_max": np.full(n, 12.0),
        "tontine_amount_per_cycle":  np.random.choice([2000, 2500, 3000, 4000], n).astype(float),
    })

    logger.info("Demo data generated: %d synthetic users.", n)
    return risk_scores, feature_store, tontine_preferences


def load_db_data() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Load real data from PostgreSQL. Requires DATABASE_URL in .env."""
    try:
        from dotenv import load_dotenv
        load_dotenv(ROOT / ".env")
    except ImportError:
        pass

    from data_pipeline.extract import (
        extract_ai_scores,
        extract_ai_features,
        extract_tontine_members,
        extract_wallets,
    )

    logger.info("Loading data from database...")

    # ── Risk scores ───────────────────────────────────────────────────────────
    ai_scores = _cast_decimals(extract_ai_scores())
    risk_scores = (
        ai_scores[["user_id", "score"]]
        .drop_duplicates(subset="user_id", keep="first")
        .rename(columns={"score": "risk_score"})
        .copy()
    )
    # Convert UUID objects to strings
    risk_scores["user_id"] = risk_scores["user_id"].astype(str)
    risk_scores["risk_score"] = (risk_scores["risk_score"].astype(float) / 100).round(4)
    logger.info("Risk scores loaded: %d users.", len(risk_scores))

    # ── Feature store ─────────────────────────────────────────────────────────
    ai_feat = _cast_decimals(extract_ai_features())
    ai_feat = ai_feat.drop_duplicates(subset="user_id", keep="first")
    ai_feat["user_id"] = ai_feat["user_id"].astype(str)
    feature_store = ai_feat.rename(columns={
        "financial_stability_score": "financial_stability",
        "monthly_inflow":            "total_inflow",
        "monthly_outflow":           "total_outflow",
    })
    logger.info("Feature store loaded: %d users.", len(feature_store))

    # ── Tontine preferences ───────────────────────────────────────────────────
    raw_members = _cast_decimals(extract_tontine_members())
    raw_members["user_id"] = raw_members["user_id"].astype(str)
    raw_members = raw_members.drop_duplicates(subset="user_id", keep="first")

    tontine_preferences = raw_members[[
        "user_id", "urgency_level", "desired_pass_month",
        "pass_order", "amount_per_cycle",
    ]].copy().rename(columns={
        "pass_order":       "preferred_payout_position",
        "amount_per_cycle": "tontine_amount_per_cycle",
    })

    # Use amount_per_cycle as proxy for desired_contribution
    tontine_preferences["desired_contribution"] = (
        tontine_preferences["tontine_amount_per_cycle"].astype(float)
    )

    # Refine with wallet balance: cap at 80% of balance if balance is lower
    try:
        wallets = _cast_decimals(extract_wallets())
        wallets["user_id"] = wallets["user_id"].astype(str)
        wallets = wallets[["user_id", "balance"]].drop_duplicates("user_id")
        wallets["balance"] = wallets["balance"].astype(float)
        tontine_preferences = tontine_preferences.merge(wallets, on="user_id", how="left")
        mask = tontine_preferences["balance"].notna() & (tontine_preferences["balance"] > 0)
        tontine_preferences.loc[mask, "desired_contribution"] = tontine_preferences.loc[mask].apply(
            lambda r: min(float(r["tontine_amount_per_cycle"]), float(r["balance"]) * 0.8),
            axis=1,
        )
        tontine_preferences.drop(columns=["balance"], inplace=True, errors="ignore")
    except Exception as e:
        logger.warning("Could not enrich contributions from wallet: %s", e)

    tontine_preferences["urgency_level"]             = tontine_preferences["urgency_level"].fillna(3).astype(float)
    tontine_preferences["desired_pass_month"]        = tontine_preferences["desired_pass_month"].fillna(-1).astype(float)
    tontine_preferences["preferred_payout_position"] = tontine_preferences["preferred_payout_position"].fillna(-1).astype(float)
    tontine_preferences["group_size_constraint_min"] = 5.0
    tontine_preferences["group_size_constraint_max"] = 12.0

    logger.info("Tontine preferences assembled: %d users.", len(tontine_preferences))
    return risk_scores, feature_store, tontine_preferences


# =============================================================================
# DIAGNOSTICS
# =============================================================================

def diagnose_pool(user_pool: pd.DataFrame, constraints: GroupConstraints) -> None:
    print("\n" + "="*60)
    print("  USER POOL DIAGNOSTICS")
    print("="*60)
    print(f"  Total users       : {len(user_pool)}")
    print(f"  risk_score range  : {user_pool['risk_score'].min():.3f} – {user_pool['risk_score'].max():.3f}")
    print(f"  risk_score mean   : {user_pool['risk_score'].mean():.3f}")

    if "desired_contribution" in user_pool.columns:
        dc = user_pool["desired_contribution"].astype(float)
        median = dc.median()
        spread = (dc - median).abs() / (median + 1e-9)
        print(f"  contribution range: {dc.min():.0f} – {dc.max():.0f}")
        print(f"  contribution mean : {dc.mean():.0f}  median: {median:.0f}")
        print(f"  contribution std  : {dc.std():.0f}")
        pct_ok = (spread <= constraints.contribution_tolerance).mean() * 100
        print(f"  % within ±{constraints.contribution_tolerance*100:.0f}% of median: {pct_ok:.1f}%")
        print(f"  90th-pct spread   : {spread.quantile(0.90):.2f}")

    print(f"\n  Active constraints:")
    print(f"    min_group_size        : {constraints.min_group_size}")
    print(f"    max_group_size        : {constraints.max_group_size}")
    print(f"    max_group_risk_avg    : {constraints.max_group_risk_avg}")
    print(f"    contribution_tolerance: {constraints.contribution_tolerance}")

    sample = user_pool.sample(min(8, len(user_pool)), random_state=42)
    valid, reason = is_valid_group(sample, constraints)
    print(f"\n  Sample group of {len(sample)} → valid={valid}  reason='{reason}'")
    print("="*60 + "\n")


# =============================================================================
# MAIN PIPELINE
# =============================================================================

def run_pipeline(source: str = "demo", group_size: int | None = None, debug: bool = False) -> dict:
    cfg = load_config()

    target_size  = group_size or cfg["grouping"]["target_group_size"]
    n_restarts   = cfg["grouping"]["n_restarts"]
    random_state = cfg["grouping"]["random_state"]

    constraints = GroupConstraints(
        min_group_size         = cfg["constraints"]["min_group_size"],
        max_group_size         = cfg["constraints"]["max_group_size"],
        max_group_risk_avg     = cfg["constraints"]["max_group_risk_avg"],
        contribution_tolerance = cfg["constraints"]["contribution_tolerance"],
        weight_risk_variance   = cfg["constraints"]["weight_risk_variance"],
        weight_urgency_mismatch= cfg["constraints"]["weight_urgency_mismatch"],
        weight_amount_mismatch = cfg["constraints"]["weight_amount_mismatch"],
    )

    # ── Step 1: Load ──────────────────────────────────────────────────────────
    logger.info("Step 1/4 — Loading data (source=%s)...", source)
    if source == "db":
        risk_scores, feature_store, tontine_preferences = load_db_data()
    else:
        risk_scores, feature_store, tontine_preferences = load_demo_data()

    # ── Step 2: Build user pool ───────────────────────────────────────────────
    logger.info("Step 2/4 — Building user pool...")
    user_pool = build_user_pool(risk_scores, feature_store, tontine_preferences)
    logger.info("User pool ready: %d users, %d features.", len(user_pool), len(user_pool.columns))

    if debug:
        diagnose_pool(user_pool, constraints)

    # ── Auto-relax contribution_tolerance to fit actual data spread ───────────
    # Compute the 90th-percentile spread from the median across all users.
    # If config tolerance is tighter than this, most groups will be rejected.
    dc = user_pool["desired_contribution"].astype(float)
    median_c = dc.median()
    if median_c > 0:
        spread = (dc - median_c).abs() / (median_c + 1e-9)
        p90 = float(spread.quantile(0.90))
        if p90 > constraints.contribution_tolerance:
            relaxed = round(p90 + 0.05, 2)
            logger.warning(
                "contribution_tolerance %.2f too tight "
                "(90th-pct spread=%.2f). Auto-relaxing to %.2f.",
                constraints.contribution_tolerance, p90, relaxed,
            )
            constraints.contribution_tolerance = relaxed
    else:
        logger.warning("Median contribution is 0 — disabling contribution check.")
        constraints.contribution_tolerance = 99.0

    # ── Step 3: Form groups ───────────────────────────────────────────────────
    logger.info("Step 3/4 — Running grouping engine (target_size=%d)...", target_size)
    groups = form_groups(
        user_pool         = user_pool,
        target_group_size = target_size,
        constraints       = constraints,
        n_restarts        = n_restarts,
        random_state      = random_state,
    )

    if not groups:
        logger.error("No valid groups formed — running diagnostics automatically.")
        diagnose_pool(user_pool, constraints)
        return {}

    # ── Step 4: Evaluate ──────────────────────────────────────────────────────
    logger.info("Step 4/4 — Evaluating group quality...")
    metrics = evaluate_groups(groups, user_pool)
    print_group_summary(groups)

    # ── Save output ───────────────────────────────────────────────────────────
    output_path = Path(__file__).parent / "groups_output.json"
    output = {
        "config":  {"source": source, "target_group_size": target_size, "n_restarts": n_restarts},
        "metrics": metrics,
        "groups":  [g.to_dict() for g in groups],
    }
    # Use SafeEncoder to handle UUID, Decimal, numpy types
    with open(output_path, "w") as f:
        json.dump(output, f, indent=2, cls=SafeEncoder)
    logger.info("Output saved → %s", output_path)

    csv_path = Path(__file__).parent / "groups_output.csv"
    groups_to_dataframe(groups).to_csv(csv_path, index=False)
    logger.info("Flat CSV saved → %s", csv_path)

    return output


# =============================================================================
# CLI
# =============================================================================

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run Model 2 — Tontine Matching Engine")
    parser.add_argument("--source",     choices=["demo", "db"], default="demo")
    parser.add_argument("--group-size", type=int, default=None)
    parser.add_argument("--debug",      action="store_true", help="Print pool diagnostics")
    args = parser.parse_args()

    result = run_pipeline(source=args.source, group_size=args.group_size, debug=args.debug)

    if result:
        print("\n Pipeline completed successfully.")
        print(f"   Groups formed : {result['metrics'].get('n_valid_groups')}")
        print(f"   Members placed: {result['metrics'].get('total_members_placed')}")
        print(f"   Avg group risk: {result['metrics'].get('avg_group_risk')}")
        print(f"   Output saved  : ml/model2_matching/groups_output.json")
        print(f"   CSV saved     : ml/model2_matching/groups_output.csv")
    else:
        print("\n Pipeline failed — check logs above.")
        sys.exit(1)