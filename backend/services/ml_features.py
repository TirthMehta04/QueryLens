"""
ml_features.py
--------------
Converts a parsed EXPLAIN plan into a fixed-length numerical feature vector
that can be fed into a scikit-learn model.

Feature vector (12 features):
  0  num_tables          — number of tables in the plan
  1  has_full_scan       — 1 if any table has join type ALL
  2  has_index_scan      — 1 if any table has join type 'index'
  3  has_range           — 1 if any table has join type 'range'
  4  has_ref             — 1 if any table has join type ref/eq_ref/const
  5  num_no_key          — count of tables with no key used
  6  total_est_rows      — sum of estimated rows across all tables
  7  max_est_rows        — max estimated rows in any single table
  8  has_filesort        — 1 if any step has Using filesort
  9  has_temporary       — 1 if any step has Using temporary table
  10 num_joins           — number of JOIN steps (tables - 1, min 0)
  11 avg_filtered        — average filtered% across all steps
"""

from __future__ import annotations
import numpy as np
from models import ExplainRow

# Join type → integer severity (used as a feature in some models)
JOIN_TYPE_SEVERITY = {
    "ALL":    5,
    "index":  4,
    "range":  3,
    "ref":    2,
    "eq_ref": 1,
    "const":  0,
    "system": 0,
    "NULL":   0,
}

FEATURE_NAMES = [
    "num_tables",
    "has_full_scan",
    "has_index_scan",
    "has_range",
    "has_ref",
    "num_no_key",
    "total_est_rows",
    "max_est_rows",
    "has_filesort",
    "has_temporary",
    "num_joins",
    "avg_filtered",
]


def extract_features(explain_rows: list[ExplainRow]) -> np.ndarray:
    """
    Takes the parsed EXPLAIN rows and returns a (12,) numpy float32 array.
    This is what gets fed into the ML model at inference time.
    """
    if not explain_rows:
        return np.zeros(len(FEATURE_NAMES), dtype=np.float32)

    num_tables      = len(explain_rows)
    has_full_scan   = int(any(r.type == "ALL"    for r in explain_rows))
    has_index_scan  = int(any(r.type == "index"  for r in explain_rows))
    has_range       = int(any(r.type == "range"  for r in explain_rows))
    has_ref         = int(any(r.type in ("ref", "eq_ref", "const") for r in explain_rows))
    num_no_key      = sum(1 for r in explain_rows if r.key is None and r.type not in ("const","system","NULL",None))

    rows_list       = [r.rows for r in explain_rows if r.rows is not None]
    total_est_rows  = float(sum(rows_list)) if rows_list else 0.0
    max_est_rows    = float(max(rows_list)) if rows_list else 0.0

    has_filesort    = int(any(r.extra and "filesort"  in r.extra.lower() for r in explain_rows))
    has_temporary   = int(any(r.extra and "temporary" in r.extra.lower() for r in explain_rows))

    num_joins       = max(0, num_tables - 1)

    filtered_list   = [r.filtered for r in explain_rows if r.filtered is not None]
    avg_filtered    = float(sum(filtered_list) / len(filtered_list)) if filtered_list else 100.0

    vec = np.array([
        num_tables,
        has_full_scan,
        has_index_scan,
        has_range,
        has_ref,
        num_no_key,
        total_est_rows,
        max_est_rows,
        has_filesort,
        has_temporary,
        num_joins,
        avg_filtered,
    ], dtype=np.float32)

    return vec


def features_to_dict(vec: np.ndarray) -> dict:
    """Returns a human-readable dict of feature name → value for the UI."""
    return {name: float(val) for name, val in zip(FEATURE_NAMES, vec)}