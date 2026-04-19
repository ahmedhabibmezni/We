"""
model1_risk/run.py — FULL TRAIN + TEST PIPELINE

✔ Loads train snapshot
✔ Trains model
✔ Evaluates on test snapshot
✔ Saves model
✔ Prints full metrics
"""

from __future__ import annotations

import argparse
import logging
import pickle
from pathlib import Path

import numpy as np
import pandas as pd

from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    precision_recall_fscore_support,
    brier_score_loss,
    confusion_matrix,
    classification_report,
)
from xgboost import XGBClassifier

from .dataset_builder import MODEL1_FEATURES, load

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


# =========================================================
# LOAD DATA
# =========================================================
def load_dataset(path: str) -> pd.DataFrame:
    df = load(path)

    if "label" not in df.columns:
        raise ValueError("Missing 'label' column in dataset")

    missing = set(MODEL1_FEATURES) - set(df.columns)
    if missing:
        raise ValueError(f"Missing features: {missing}")

    return df


# =========================================================
# TRAIN + TEST PIPELINE
# =========================================================
def run(train_path: str, test_path: str, model_path: str, threshold: float = 0.5):

    # ─────────────────────────────
    # LOAD DATA
    # ─────────────────────────────
    train_df = load_dataset(train_path)
    test_df = load_dataset(test_path)

    X_train = train_df[MODEL1_FEATURES].values
    y_train = train_df["label"].values

    X_test = test_df[MODEL1_FEATURES].values
    y_test = test_df["label"].values

    logger.info("Train=%d | Test=%d", len(train_df), len(test_df))

    # ─────────────────────────────
    # MODEL
    # ─────────────────────────────
    model = XGBClassifier(
        n_estimators=200,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        scale_pos_weight=_pos_weight(y_train),
        eval_metric="logloss",
        random_state=42,
    )

    pipeline = Pipeline([
        ("scaler", StandardScaler()),
        ("model", model),
    ])

    # ─────────────────────────────
    # TRAIN
    # ─────────────────────────────
    logger.info("Training model...")
    pipeline.fit(X_train, y_train)

    # ─────────────────────────────
    # SAVE MODEL
    # ─────────────────────────────
    Path(model_path).parent.mkdir(parents=True, exist_ok=True)

    with open(model_path, "wb") as f:
        pickle.dump(pipeline, f)

    logger.info("Model saved → %s", model_path)

    # ─────────────────────────────
    # TEST
    # ─────────────────────────────
    proba = pipeline.predict_proba(X_test)[:, 1]
    pred = (proba >= threshold).astype(int)

    # ─────────────────────────────
    # METRICS
    # ─────────────────────────────
    roc_auc = roc_auc_score(y_test, proba)
    pr_auc = average_precision_score(y_test, proba)
    brier = brier_score_loss(y_test, proba)

    prec, rec, f1, _ = precision_recall_fscore_support(
        y_test, pred, average="binary", zero_division=0
    )

    cm = confusion_matrix(y_test, pred)

    logger.info("\n=== RESULTS ===")
    logger.info("ROC-AUC: %.4f", roc_auc)
    logger.info("PR-AUC:  %.4f", pr_auc)
    logger.info("Brier:   %.4f", brier)
    logger.info("Precision: %.4f", prec)
    logger.info("Recall:    %.4f", rec)
    logger.info("F1:        %.4f", f1)

    print("\n=== Classification Report ===")
    print(classification_report(y_test, pred, target_names=["on_time", "default"]))

    print("\n=== Confusion Matrix ===")
    print(cm)

    print("\n=== Probability Stats ===")
    print({
        "mean": float(proba.mean()),
        "std": float(proba.std()),
        "min": float(proba.min()),
        "max": float(proba.max()),
    })


# =========================================================
# UTILS
# =========================================================
def _pos_weight(y):
    neg = (y == 0).sum()
    pos = (y == 1).sum()
    return float(neg / max(pos, 1))


# =========================================================
# CLI
# =========================================================
def _parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--train", required=True)
    p.add_argument("--test", required=True)
    p.add_argument("--model", default="ml/model1_risk/model.pkl")
    p.add_argument("--threshold", type=float, default=0.5)
    return p.parse_args()


if __name__ == "__main__":
    args = _parse_args()

    run(
        train_path=args.train,
        test_path=args.test,
        model_path=args.model,
        threshold=args.threshold,
    )