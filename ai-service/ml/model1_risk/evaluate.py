"""
model1_risk/evaluate.py — FIXED VERSION

Improvements:
✔ No dataset rebuilding leakage
✔ Feature validation
✔ Better threshold handling
✔ Probability diagnostics
✔ Safer evaluation flow
"""

from __future__ import annotations

import argparse
import json
import logging
import pickle
import sys
import numpy as np
import pandas as pd

from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    precision_recall_fscore_support,
    brier_score_loss,
    confusion_matrix,
    classification_report,
)

from .dataset_builder import MODEL1_FEATURES, load

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")


# =============================================================================
# CORE EVALUATION
# =============================================================================

def evaluate(model_path: str, dataset_path: str, threshold: float = 0.5) -> dict:

    # ── Load model ───────────────────────────────────────────────────────────
    with open(model_path, "rb") as f:
        pipeline = pickle.load(f)

    # ── Load dataset (NO TRANSFORMATION) ────────────────────────────────────
    df = load(dataset_path)

    # ── Feature check (VERY IMPORTANT) ──────────────────────────────────────
    missing = set(MODEL1_FEATURES) - set(df.columns)
    if missing:
        raise ValueError(f"Missing features in dataset: {missing}")

    # ── Extract X, y ────────────────────────────────────────────────────────
    X = df[MODEL1_FEATURES].values
    y_true = df["label"].values

    # ── Predict probabilities ───────────────────────────────────────────────
    proba = pipeline.predict_proba(X)[:, 1]

    # ── Predictions ─────────────────────────────────────────────────────────
    y_pred = (proba >= threshold).astype(int)

    # =============================================================================
    # METRICS
    # =============================================================================

    roc_auc = roc_auc_score(y_true, proba)
    pr_auc  = average_precision_score(y_true, proba)
    brier   = brier_score_loss(y_true, proba)

    prec, rec, f1, _ = precision_recall_fscore_support(
        y_true, y_pred, average="binary", zero_division=0
    )

    cm = confusion_matrix(y_true, y_pred)

    # =============================================================================
    # PROBABILITY DIAGNOSTICS (IMPORTANT ADDITION)
    # =============================================================================

    prob_stats = {
        "mean": float(np.mean(proba)),
        "std": float(np.std(proba)),
        "min": float(np.min(proba)),
        "max": float(np.max(proba)),
    }

    # =============================================================================
    # OUTPUT
    # =============================================================================

    metrics = {
        "roc_auc": round(roc_auc, 4),
        "pr_auc": round(pr_auc, 4),
        "brier": round(brier, 4),
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1": round(f1, 4),
        "threshold": threshold,
        "n_samples": int(len(y_true)),
        "n_defaults": int(np.sum(y_true)),
        "confusion_matrix": cm.tolist(),
        "proba_stats": prob_stats,
    }

    logger.info("\n%s", json.dumps(metrics, indent=2))

    print("\n=== Classification Report ===")
    print(classification_report(y_true, y_pred, target_names=["on_time", "default"]))

    print("\n=== Probability Diagnostics ===")
    print(pd.DataFrame([prob_stats]))

    return metrics


# =============================================================================
# THRESHOLD OPTIMIZATION
# =============================================================================

def find_optimal_threshold(model_path: str, dataset_path: str) -> float:

    with open(model_path, "rb") as f:
        pipeline = pickle.load(f)

    df = load(dataset_path)

    X = df[MODEL1_FEATURES].values
    y_true = df["label"].values
    proba = pipeline.predict_proba(X)[:, 1]

    best_f1, best_thresh = 0.0, 0.5

    for t in np.arange(0.05, 0.95, 0.01):
        y_pred = (proba >= t).astype(int)

        _, _, f1, _ = precision_recall_fscore_support(
            y_true, y_pred, average="binary", zero_division=0
        )

        if f1 > best_f1:
            best_f1 = f1
            best_thresh = float(t)

    logger.info("Optimal threshold: %.2f | F1=%.4f", best_thresh, best_f1)

    return best_thresh


# =============================================================================
# CLI
# =============================================================================

def _parse_args(argv):
    p = argparse.ArgumentParser()
    p.add_argument("--model", required=True)
    p.add_argument("--dataset", required=True)
    p.add_argument("--threshold", type=float, default=0.5)
    p.add_argument("--optimize-threshold", action="store_true")
    return p.parse_args(argv)


if __name__ == "__main__":

    args = _parse_args(sys.argv[1:])

    if args.optimize_threshold:
        args.threshold = find_optimal_threshold(args.model, args.dataset)

    evaluate(args.model, args.dataset, args.threshold)