from __future__ import annotations

import argparse
import logging
import pickle
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import yaml

from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from xgboost import XGBClassifier

from .dataset_builder import MODEL1_FEATURES, load

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

_CONFIG_PATH = Path(__file__).parent / "config.yaml"


# =========================================================
# CONFIG
# =========================================================
def load_config() -> dict:
    if _CONFIG_PATH.exists():
        with open(_CONFIG_PATH) as f:
            return yaml.safe_load(f)
    return {}


# =========================================================
# TRAIN
# =========================================================
def train(dataset_path: str, output_path: str) -> None:

    cfg = load_config()
    hp = cfg.get("hyperparameters", {})

    # ── LOAD DATA ─────────────────────────────────────────
    from .dataset_builder import build_snapshot_dataset

    df_raw = load(dataset_path)
    df = build_snapshot_dataset(df_raw)

    # IMPORTANT SAFETY CHECKS
    missing = set(MODEL1_FEATURES) - set(df.columns)
    if missing:
        raise ValueError(f"Missing features: {missing}")

    if "label" not in df.columns:
        raise ValueError(
            "Dataset must contain 'label'. "
            "Make sure dataset_builder is applied BEFORE training."
        )

    logger.info("Dataset loaded: %d rows", len(df))

    # ── STRATIFIED SPLIT ──────────────────────────────────
    train_df, test_df = train_test_split(
        df,
        test_size=0.2,
        stratify=df["label"],
        random_state=42
    )

    X_train = train_df[MODEL1_FEATURES].values
    y_train = train_df["label"].values

    X_test = test_df[MODEL1_FEATURES].values
    y_test = test_df["label"].values

    logger.info("Train=%d | Test=%d", len(X_train), len(X_test))

    # ── MODEL (NO CALIBRATION FOR SMALL DATA) ─────────────
    xgb = XGBClassifier(
        n_estimators=hp.get("n_estimators", 200),
        max_depth=hp.get("max_depth", 4),
        learning_rate=hp.get("learning_rate", 0.05),
        subsample=hp.get("subsample", 0.8),
        colsample_bytree=hp.get("colsample_bytree", 0.8),
        scale_pos_weight=_compute_pos_weight(y_train),
        eval_metric="logloss",
        random_state=42,
    )

    pipeline = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", xgb),
    ])

    # ── TRAIN ─────────────────────────────────────────────
    logger.info("Training started...")
    pipeline.fit(X_train, y_train)

    # ── SANITY CHECK ──────────────────────────────────────
    test_proba = pipeline.predict_proba(X_test)[:, 1]
    logger.info("Test probability mean: %.4f", test_proba.mean())

    # ── OPTIONAL WARNING ON CLASS IMBALANCE ───────────────
    unique_classes = np.unique(y_train)
    if len(unique_classes) < 2:
        logger.warning("Only one class in training data → model will be biased")

    # ── SAVE MODEL ────────────────────────────────────────
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)

    with open(out, "wb") as f:
        pickle.dump(pipeline, f)

    logger.info("Model saved → %s", out)


# =========================================================
# UTILS
# =========================================================
def _compute_pos_weight(y: np.ndarray) -> float:
    neg = (y == 0).sum()
    pos = (y == 1).sum()
    return float(neg / max(pos, 1))


# =========================================================
# CLI
# =========================================================
def _parse_args(argv: list[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser()
    p.add_argument("--dataset", required=True)
    p.add_argument("--output", default=str(Path(__file__).parent / "model.pkl"))
    return p.parse_args(argv)


if __name__ == "__main__":
    args = _parse_args(sys.argv[1:])
    train(args.dataset, args.output)