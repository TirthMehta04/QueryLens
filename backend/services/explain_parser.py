"""
explain_parser.py
-----------------
Parses MySQL EXPLAIN output into structured data and generates
human-readable warnings about performance problems.

Two EXPLAIN modes:
  1. Classic tabular  → EXPLAIN SELECT ...
     Returns list of dicts, one per table/join step.

  2. JSON tree        → EXPLAIN FORMAT=JSON SELECT ...
     Returns a nested dict with the full query plan tree.
     This is what Phase 3 will use for the visual tree render.
"""

from __future__ import annotations
import json
from typing import Any

from models import ExplainRow


# ---------------------------------------------------------------------------
# TABULAR EXPLAIN PARSER
# ---------------------------------------------------------------------------

def parse_explain_rows(raw_rows: list[tuple], columns: list[str]) -> list[ExplainRow]:
    """
    MySQL's classic EXPLAIN returns rows like:
        (1, 'SIMPLE', 'customers', None, 'ALL', None, None, None, None, 60, 100.0, None)

    We zip each row with the column names to get a dict, then validate
    through the ExplainRow Pydantic model.
    """
    result = []
    for row in raw_rows:
        row_dict = dict(zip(columns, row))
        # Pydantic will coerce types and ignore unknown fields
        result.append(ExplainRow(**row_dict))
    return result


# ---------------------------------------------------------------------------
# JSON EXPLAIN PARSER  (extracts cost + nested structure)
# ---------------------------------------------------------------------------

def parse_explain_json(raw_json_str: str) -> dict[str, Any]:
    """
    EXPLAIN FORMAT=JSON returns a single-row, single-column result where
    the value is a JSON string. We parse it and return as a Python dict.

    The top-level structure is always:
    {
      "query_block": {
        "select_id": 1,
        "cost_info": { "query_cost": "0.35" },
        "table": { ... }   OR   "nested_loop": [ ... ]
      }
    }
    """
    return json.loads(raw_json_str)


def extract_cost(explain_json: dict[str, Any]) -> float | None:
    """
    Drills into the JSON plan to find the top-level query cost.
    MySQL expresses this as a string like "12.45", so we cast to float.
    """
    try:
        cost_str = explain_json["query_block"]["cost_info"]["query_cost"]
        return float(cost_str)
    except (KeyError, TypeError, ValueError):
        return None


# ---------------------------------------------------------------------------
# WARNING GENERATOR
# ---------------------------------------------------------------------------

# Maps EXPLAIN `type` column values from worst to best.
# "ALL" means full table scan — reading every row, very slow on large tables.
JOIN_TYPE_SEVERITY = {
    "ALL":    "critical",   # full table scan
    "index":  "warning",    # full index scan (better than ALL, still slow)
    "range":  "info",       # index range scan (usually fine)
    "ref":    "ok",
    "eq_ref": "ok",
    "const":  "ok",
    "system": "ok",
    "NULL":   "ok",
}

def generate_warnings(explain_rows: list[ExplainRow]) -> list[str]:
    """
    Inspects each EXPLAIN row and returns a list of plain-English warnings.
    These will appear in the frontend as actionable advice.
    """
    warnings: list[str] = []

    for row in explain_rows:
        table = row.table or "unknown table"

        # ── 1. Full table scan ───────────────────────────────────────────
        if row.type == "ALL":
            rows_hint = f" (~{row.rows:,} rows)" if row.rows else ""
            warnings.append(
                f"⚠️  Full table scan on `{table}`{rows_hint}. "
                f"Consider adding an index on the columns in your WHERE / JOIN clause."
            )

        # ── 2. Full index scan ───────────────────────────────────────────
        elif row.type == "index":
            warnings.append(
                f"ℹ️  Full index scan on `{table}`. "
                f"MySQL is reading the entire index. A more selective WHERE clause could help."
            )

        # ── 3. No index used at all ──────────────────────────────────────
        if row.key is None and row.type not in ("const", "system", "NULL"):
            warnings.append(
                f"⚠️  No index used for `{table}`. "
                f"Possible keys were: {row.possible_keys or 'none'}."
            )

        # ── 4. Extra: filesort ───────────────────────────────────────────
        if row.extra and "filesort" in row.extra.lower():
            warnings.append(
                f"⚠️  `{table}` requires a filesort (ORDER BY cannot use an index). "
                f"An index on the ORDER BY column(s) may eliminate this."
            )

        # ── 5. Extra: temporary table ────────────────────────────────────
        if row.extra and "temporary" in row.extra.lower():
            warnings.append(
                f"⚠️  `{table}` requires a temporary table (often from GROUP BY or DISTINCT). "
                f"This can be slow on large datasets."
            )

        # ── 6. High row estimate ─────────────────────────────────────────
        if row.rows and row.rows > 10_000:
            warnings.append(
                f"ℹ️  MySQL estimates scanning {row.rows:,} rows in `{table}`. "
                f"Review your WHERE clause selectivity."
            )

        # ── 7. Low filtered % ────────────────────────────────────────────
        if row.filtered is not None and row.filtered < 10.0:
            warnings.append(
                f"ℹ️  Only {row.filtered}% of rows in `{table}` pass the WHERE filter. "
                f"The index may not be selective enough."
            )

    if not warnings:
        warnings.append("✅  No obvious performance issues detected.")

    return warnings