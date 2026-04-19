"""Model 1 — Risk Prediction Model."""
from .predict import predict_risk_scores, predict_single_user
__all__ = ["predict_risk_scores", "predict_single_user"]