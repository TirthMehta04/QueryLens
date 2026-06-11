"""
cost_predictor.py
-----------------
Loads the trained model at startup and exposes a predict() function
for use by the /cost-predict endpoint.

The model is loaded lazily on first call so FastAPI startup isn't blocked
if the model file doesn't exist yet.
"""

from __future__ import annotations
import os
import numpy as np

_model_bundle = None   # loaded once on first predict() call
_model_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "model.joblib")


def _load_model():
    global _model_bundle
    if _model_bundle is not None:
        return _model_bundle
    try:
        import joblib
        _model_bundle = joblib.load(_model_path)
        return _model_bundle
    except FileNotFoundError:
        return None


def is_model_available() -> bool:
    return os.path.exists(_model_path)


def predict_cost(feature_vec: np.ndarray) -> dict:
    """
    Runs inference with the trained model.

    Returns:
        {
          "predicted_cost": float,
          "confidence_interval": [low, high],   # rough ±15% band
          "cost_tier": "low" | "medium" | "high" | "critical",
          "model_available": bool,
        }
    """
    bundle = _load_model()

    if bundle is None:
        return {
            "predicted_cost": None,
            "confidence_interval": None,
            "cost_tier": "unknown",
            "model_available": False,
        }

    model = bundle["model"]
    X = feature_vec.reshape(1, -1)

    predicted = float(model.predict(X)[0])
    predicted = max(0.01, predicted)

    # Rough confidence interval: RF gives us individual tree predictions
    rf = model.named_steps["rf"]
    scaler = model.named_steps["scaler"]
    X_scaled = scaler.transform(X)
    tree_preds = np.array([tree.predict(X_scaled)[0] for tree in rf.estimators_])
    low  = float(np.percentile(tree_preds, 10))
    high = float(np.percentile(tree_preds, 90))

    # Cost tier thresholds (tuned to the synthetic cost distribution)
    if predicted < 2.0:
        tier = "low"
    elif predicted < 6.0:
        tier = "medium"
    elif predicted < 15.0:
        tier = "high"
    else:
        tier = "critical"

    return {
        "predicted_cost": round(predicted, 4),
        "confidence_interval": [round(low, 4), round(high, 4)],
        "cost_tier": tier,
        "model_available": True,
    }