"""
pipeline_runner.py — FIXED VERSION (TIME-SAFE ML PIPELINE)
"""

from __future__ import annotations

import argparse
import logging
import sys
import time
from typing import Optional

from sklearn.model_selection import train_test_split

from .extract import extract_users, extract_transactions, extract_payment_schedule
from .transform import transform
from .feature_store import save_features

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)

logger = logging.getLogger(__name__)


# =========================================================
# PIPELINE
# =========================================================

def run_pipeline(
    user_ids: Optional[list[int]] = None,
    tag: str = "",
    test_size: float = 0.2,
    seed: int = 42,
) -> None:

    start = time.perf_counter()
    logger.info("Pipeline started | users=%s | tag=%r", user_ids or "ALL", tag)

    # ─────────────────────────────────────────────
    # 1. EXTRACT
    # ─────────────────────────────────────────────
    logger.info("Step 1/4 — Extracting data")

    users = extract_users(user_ids)
    transactions = extract_transactions(user_ids)
    payment_cycles = extract_payment_schedule(user_ids)

    if users.empty:
        logger.warning("No users found — stopping pipeline.")
        return

    logger.info(
        "Extracted → users=%d | transactions=%d | cycles=%d",
        len(users), len(transactions), len(payment_cycles),
    )

    # ─────────────────────────────────────────────
    # 2. TRANSFORM (KEEP FULL DATA FIRST)
    # ─────────────────────────────────────────────
    logger.info("Step 2/4 — Transforming features")

    features = transform(users, transactions, payment_cycles)

    # 🚨 SAFETY CHECK
    if "user_id" not in features.columns:
        raise ValueError("transform() must include user_id for proper split")

    # ─────────────────────────────────────────────
    # 3. TIME-SAFE SPLIT (IMPORTANT FIX)
    # ─────────────────────────────────────────────
    logger.info("Step 3/4 — Splitting dataset (USER-BASED)")

    unique_users = features["user_id"].unique()

    train_users, test_users = train_test_split(
        unique_users,
        test_size=test_size,
        random_state=seed,
    )

    train_df = features[features["user_id"].isin(train_users)].copy()
    test_df = features[features["user_id"].isin(test_users)].copy()

    logger.info(
        "Split done → train=%d | test=%d",
        len(train_df), len(test_df)
    )

    # ─────────────────────────────────────────────
    # 4. SAVE SNAPSHOTS
    # ─────────────────────────────────────────────
    logger.info("Step 4/4 — Saving snapshots")

    train_path = save_features(train_df, tag=f"{tag}_train")
    test_path = save_features(test_df, tag=f"{tag}_test")

    train_df.to_csv(str(train_path).replace(".parquet", ".csv"), index=False)
    test_df.to_csv(str(test_path).replace(".parquet", ".csv"), index=False)

    logger.info("Train snapshot → %s", train_path)
    logger.info("Test snapshot  → %s", test_path)

    logger.info("Pipeline finished in %.2fs", time.perf_counter() - start)


# =========================================================
# CLI
# =========================================================

def _parse_args(argv: list[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser()
    p.add_argument("--user-ids", nargs="*", type=int, default=None)
    p.add_argument("--tag", type=str, default="")
    p.add_argument("--test-size", type=float, default=0.2)
    return p.parse_args(argv)


if __name__ == "__main__":
    args = _parse_args(sys.argv[1:])

    run_pipeline(
        user_ids=args.user_ids,
        tag=args.tag,
        test_size=args.test_size,
    )