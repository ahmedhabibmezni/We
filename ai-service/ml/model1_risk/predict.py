"""
model1_risk/predict.py

Inference module — computes risk_score (0.0–1.0) for one or more users.

Can be called:
  - Programmatically (import predict_risk_scores)
  - As a CLI:  python -m ml.model1_risk.predict --features path/to/features.parquet

The risk_score is the model's predicted probability of default / late payment.
"""

from __future__ import annotations

import argparse
import logging
import pickle
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from .dataset_builder import MODEL1_FEATURES

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

_DEFAULT_MODEL_PATH = Path(__file__).parent / "model.pkl"
_RISK_THRESHOLD_KEY = "risk_threshold"

_pipeline = None  # module-level cache


def _load_model(model_path: str | Path = _DEFAULT_MODEL_PATH):
    global _pipeline
    if _pipeline is None:
        with open(model_path, "rb") as f:
            _pipeline = pickle.load(f)
        logger.info("Risk model loaded from %s.", model_path)
    return _pipeline


def predict_risk_scores(
    features: pd.DataFrame,
    model_path: str | Path = _DEFAULT_MODEL_PATH,
) -> pd.DataFrame:
    """
    Compute risk_score for each user in features.

    Args:
        features: DataFrame that includes all MODEL1_FEATURES columns.
                  Must also have a 'user_id' column.
        model_path: Path to the trained model pickle.

    Returns:
        DataFrame with columns: user_id, risk_score
    """
    pipeline = _load_model(model_path)

    missing = set(MODEL1_FEATURES) - set(features.columns)
    if missing:
        raise ValueError(f"Missing feature columns: {missing}")

    X = features[MODEL1_FEATURES].fillna(0).values
    proba = pipeline.predict_proba(X)[:, 1]

    result = pd.DataFrame({
        "user_id": features["user_id"].values,
        "risk_score": np.round(proba.astype(float), 4),
    })
    logger.info("Predicted risk scores for %d users.", len(result))
    return result


def predict_single_user(
    user_features: dict,
    model_path: str | Path = _DEFAULT_MODEL_PATH,
) -> float:
    """
    Predict the risk score for a single user supplied as a dictionary.

    Args:
        user_features: Dict mapping feature name → value. Missing features
                       are filled with 0.
        model_path: Path to the trained model pickle.

    Returns:
        risk_score float in [0.0, 1.0].
    """
    row = {feat: user_features.get(feat, 0) for feat in MODEL1_FEATURES}
    df = pd.DataFrame([row])
    result = predict_risk_scores(
        df.assign(user_id=-1), model_path=model_path
    )
    return float(result["risk_score"].iloc[0])


def _parse_args(argv):
    p = argparse.ArgumentParser(description="Predict risk scores for users.")
    p.add_argument("--features", required=True, help="Path to feature parquet file.")
    p.add_argument("--model", default=str(_DEFAULT_MODEL_PATH))
    p.add_argument("--output", default=None, help="Optional path to save predictions CSV.")
    return p.parse_args(argv)


if __name__ == "__main__":
    args = _parse_args(sys.argv[1:])
    feats = pd.read_parquet(args.features)
    scores = predict_risk_scores(feats, model_path=args.model)
    print(scores.to_string(index=False))
    if args.output:
        scores.to_csv(args.output, index=False)
        logger.info("Predictions saved → %s", args.output)