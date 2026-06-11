"""
train_model.py
--------------
Generates synthetic training data that mimics realistic EXPLAIN feature
distributions, then trains a Random Forest Regressor to predict query cost.

Run once from the backend/ directory:
    py -3.12 train_model.py

Produces:  backend/model.joblib   (loaded by the API at startup)

Why synthetic data?
  We don't have thousands of real query logs, but we know the relationships:
  - Full table scan (ALL) + many rows → high cost
  - eq_ref + few rows + good indexes  → low cost
  - filesort/temporary adds overhead
  These rules let us generate a ground-truth cost function and train on it.
"""

import numpy as np
import joblib
import os
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.metrics import mean_absolute_error, r2_score

# ── Reproducibility ──────────────────────────────────────────────────────────
SEED = 42
np.random.seed(SEED)
N_SAMPLES = 8000

# ── Feature names (must match ml_features.py) ───────────────────────────────
FEATURE_NAMES = [
    "num_tables", "has_full_scan", "has_index_scan", "has_range",
    "has_ref", "num_no_key", "total_est_rows", "max_est_rows",
    "has_filesort", "has_temporary", "num_joins", "avg_filtered",
]


def generate_synthetic_data(n: int) -> tuple[np.ndarray, np.ndarray]:
    """
    Generates n synthetic EXPLAIN feature vectors and corresponding costs.

    The cost formula is a domain-knowledge function:
      base_cost = rows_factor + join_penalty + scan_type_penalty + extra_penalty
    We add gaussian noise to prevent overfitting to the exact formula.
    """
    X = np.zeros((n, len(FEATURE_NAMES)), dtype=np.float32)

    # num_tables: 1–6 tables
    X[:, 0] = np.random.randint(1, 7, n)

    # scan type flags — mutually weighted
    scan_roll = np.random.rand(n)
    X[:, 1] = (scan_roll < 0.20).astype(float)   # 20% full scan
    X[:, 2] = ((scan_roll >= 0.20) & (scan_roll < 0.38)).astype(float)  # 18% index scan
    X[:, 3] = ((scan_roll >= 0.38) & (scan_roll < 0.55)).astype(float)  # 17% range
    X[:, 4] = (scan_roll >= 0.55).astype(float)   # 45% ref/eq_ref/const

    # num_no_key: 0–3, higher when full scan
    X[:, 5] = np.clip(
        X[:, 1] * np.random.randint(1, 4, n) + np.random.randint(0, 2, n),
        0, 4
    )

    # estimated rows: log-normal distribution (most queries touch few rows)
    raw_rows = np.random.lognormal(mean=4.0, sigma=2.5, size=n).clip(1, 500_000)
    # Full scans tend to touch more rows
    raw_rows = np.where(X[:, 1] == 1, raw_rows * 5, raw_rows)
    X[:, 6] = raw_rows.astype(np.float32)   # total
    X[:, 7] = (raw_rows * np.random.uniform(0.5, 1.0, n)).astype(np.float32)  # max

    # filesort: more likely with no ref/const and ORDER BY
    X[:, 8] = ((np.random.rand(n) < 0.25) & (X[:, 4] == 0)).astype(float)

    # temporary table: more likely with group by on un-indexed tables
    X[:, 9] = ((np.random.rand(n) < 0.20) & (X[:, 5] > 0)).astype(float)

    # num_joins: num_tables - 1 with some noise
    X[:, 10] = np.maximum(0, X[:, 0] - 1 + np.random.randint(0, 2, n))

    # avg_filtered: lower when no index, higher when eq_ref
    base_filtered = np.where(X[:, 4] == 1, 95.0, np.where(X[:, 3] == 1, 60.0, 20.0))
    X[:, 11] = np.clip(base_filtered + np.random.normal(0, 10, n), 1, 100).astype(np.float32)

    # ── Ground truth cost function ───────────────────────────────────────────
    # Based on MySQL's cost model: rows × per-row cost + join overhead + extras
    rows_factor      = np.log1p(X[:, 6]) * 0.8          # log rows is the primary driver
    scan_penalty     = X[:, 1] * 4.0 + X[:, 2] * 2.0 + X[:, 3] * 0.5   # ALL is expensive
    no_key_penalty   = X[:, 5] * 1.5
    join_overhead    = X[:, 10] * 0.4
    filesort_cost    = X[:, 8] * 1.2
    temporary_cost   = X[:, 9] * 1.5
    filter_bonus     = (100 - X[:, 11]) * 0.02          # poor filter = higher cost

    cost = (
        rows_factor
        + scan_penalty
        + no_key_penalty
        + join_overhead
        + filesort_cost
        + temporary_cost
        + filter_bonus
        + 0.5                                            # base overhead
    )

    # Gaussian noise: ±10% realistic variance
    noise = np.random.normal(0, cost * 0.10)
    y = np.maximum(0.01, cost + noise).astype(np.float32)

    return X, y


def train():
    print("Generating synthetic training data…")
    X, y = generate_synthetic_data(N_SAMPLES)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=SEED
    )

    print(f"  Training samples : {len(X_train)}")
    print(f"  Test samples     : {len(X_test)}")
    print(f"  Cost range       : {y.min():.2f} – {y.max():.2f}")

    # ── Model: Random Forest wrapped in a Pipeline ───────────────────────────
    # StandardScaler doesn't change RF results but makes the pipeline
    # consistent if we swap to a linear model later.
    model = Pipeline([
        ("scaler", StandardScaler()),
        ("rf", RandomForestRegressor(
            n_estimators=200,
            max_depth=12,
            min_samples_leaf=4,
            n_jobs=-1,
            random_state=SEED,
        )),
    ])

    print("\nTraining Random Forest…")
    model.fit(X_train, y_train)

    # ── Evaluation ───────────────────────────────────────────────────────────
    y_pred = model.predict(X_test)
    mae  = mean_absolute_error(y_test, y_pred)
    r2   = r2_score(y_test, y_pred)

    cv_scores = cross_val_score(model, X, y, cv=5, scoring="r2")

    print(f"\n── Test set metrics ──────────────────────────────")
    print(f"  MAE  : {mae:.4f}  (mean absolute error in cost units)")
    print(f"  R²   : {r2:.4f}  (1.0 = perfect)")
    print(f"  CV R²: {cv_scores.mean():.4f} ± {cv_scores.std():.4f}  (5-fold)")

    # ── Feature importances ──────────────────────────────────────────────────
    rf = model.named_steps["rf"]
    importances = rf.feature_importances_
    print(f"\n── Feature importances ───────────────────────────")
    for name, imp in sorted(zip(FEATURE_NAMES, importances), key=lambda x: -x[1]):
        bar = "█" * int(imp * 40)
        print(f"  {name:<20} {bar}  {imp:.4f}")

    # ── Save model ───────────────────────────────────────────────────────────
    out_path = os.path.join(os.path.dirname(__file__), "model.joblib")
    joblib.dump({"model": model, "feature_names": FEATURE_NAMES}, out_path)
    print(f"\n✅  Model saved to {out_path}")


if __name__ == "__main__":
    train()