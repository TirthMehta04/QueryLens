"""
routers/query.py
----------------
Three endpoints that form the core of Phase 1:

  GET  /health          — DB connectivity check
  POST /explain         — run EXPLAIN on a query, return plan + warnings
  POST /execute         — run a SELECT query, return rows (capped at 500)
"""

import re
from fastapi import APIRouter, HTTPException

from database import get_connection, test_connection
from models import (
    QueryRequest,
    ExplainResponse,
    ExecuteResponse,
    HealthResponse,
    ErrorResponse,
)
from services.explain_parser import (
    parse_explain_rows,
    parse_explain_json,
    extract_cost,
    generate_warnings,
)

router = APIRouter()

MAX_ROWS = 500  # cap result sets so the frontend doesn't choke


# ---------------------------------------------------------------------------
# SAFETY GUARD
# Only SELECT and EXPLAIN are allowed. This prevents destructive queries
# from being run through the tool (no DROP, DELETE, UPDATE, etc.)
# ---------------------------------------------------------------------------

ALLOWED_PREFIXES = re.compile(r"^\s*(SELECT|EXPLAIN|SHOW|DESCRIBE|DESC)\b", re.IGNORECASE)

def _assert_safe(sql: str):
    if not ALLOWED_PREFIXES.match(sql):
        raise HTTPException(
            status_code=400,
            detail="Only SELECT, EXPLAIN, SHOW, and DESCRIBE queries are permitted.",
        )


# ---------------------------------------------------------------------------
# HEALTH CHECK
# ---------------------------------------------------------------------------

@router.get("/health", response_model=HealthResponse)
def health():
    """
    Pings the database and returns MySQL version.
    The frontend calls this on load to confirm the connection is live.
    """
    try:
        result = test_connection()
        return HealthResponse(status=result["status"], mysql_version=result["mysql_version"])
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Database unreachable: {str(e)}")


# ---------------------------------------------------------------------------
# EXPLAIN ENDPOINT
# ---------------------------------------------------------------------------

@router.post("/explain", response_model=ExplainResponse)
def explain_query(request: QueryRequest):
    """
    Runs both:
      - EXPLAIN <sql>              → tabular rows
      - EXPLAIN FORMAT=JSON <sql>  → full plan tree (for Phase 3 visualizer)

    Returns structured rows, warnings, and estimated cost.
    """
    sql = request.sql.strip()
    # Strip a leading EXPLAIN if the user typed it themselves
    sql_clean = re.sub(r"^\s*EXPLAIN\s*(FORMAT\s*=\s*JSON\s*)?", "", sql, flags=re.IGNORECASE).strip()
    _assert_safe(sql_clean)

    conn = get_connection()
    try:
        cursor = conn.cursor()

        # ── Override database if requested ───────────────────────────────
        if request.database:
            cursor.execute(f"USE `{request.database}`")

        # ── 1. Classic tabular EXPLAIN ───────────────────────────────────
        cursor.execute(f"EXPLAIN {sql_clean}")
        columns = [desc[0] for desc in cursor.description]
        raw_rows = cursor.fetchall()
        explain_rows = parse_explain_rows(raw_rows, columns)

        # ── 2. JSON EXPLAIN  (gives us the cost tree) ─────────────────────
        explain_json_data = None
        estimated_cost = None
        try:
            cursor.execute(f"EXPLAIN FORMAT=JSON {sql_clean}")
            json_str = cursor.fetchone()[0]
            explain_json_data = parse_explain_json(json_str)
            estimated_cost = extract_cost(explain_json_data)
        except Exception:
            # Some MySQL versions / query types don't support FORMAT=JSON
            pass

        cursor.close()

        warnings = generate_warnings(explain_rows)

        return ExplainResponse(
            sql=sql_clean,
            explain_rows=explain_rows,
            explain_json=explain_json_data,
            warnings=warnings,
            estimated_cost=estimated_cost,
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# EXECUTE ENDPOINT
# ---------------------------------------------------------------------------

@router.post("/execute", response_model=ExecuteResponse)
def execute_query(request: QueryRequest):
    """
    Actually runs the query and returns rows.
    Capped at MAX_ROWS to protect the frontend from huge result sets.
    Only SELECT queries are permitted.
    """
    sql = request.sql.strip()
    _assert_safe(sql)

    conn = get_connection()
    try:
        cursor = conn.cursor()

        if request.database:
            cursor.execute(f"USE `{request.database}`")

        cursor.execute(sql)
        columns = [desc[0] for desc in cursor.description]
        all_rows = cursor.fetchall()
        cursor.close()

        truncated = len(all_rows) > MAX_ROWS
        rows_to_return = all_rows[:MAX_ROWS]

        return ExecuteResponse(
            sql=sql,
            columns=columns,
            rows=[list(row) for row in rows_to_return],
            row_count=len(all_rows),
            truncated=truncated,
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# INDEX ADVISOR ENDPOINT
# ---------------------------------------------------------------------------

from models import IndexAdvisorResponse, IndexRecommendationModel
from services.index_advisor import generate_recommendations
import os

@router.post("/index-advisor", response_model=IndexAdvisorResponse)
def index_advisor(request: QueryRequest):
    """
    Analyses the EXPLAIN output for a query and returns concrete CREATE INDEX
    recommendations with before/after cost estimates.
    """
    sql = request.sql.strip()
    sql_clean = re.sub(r"^\s*EXPLAIN\s*(FORMAT\s*=\s*JSON\s*)?", "", sql, flags=re.IGNORECASE).strip()
    _assert_safe(sql_clean)

    conn = get_connection()
    try:
        cursor = conn.cursor()

        if request.database:
            cursor.execute(f"USE `{request.database}`")

        # Run tabular EXPLAIN
        cursor.execute(f"EXPLAIN {sql_clean}")
        columns = [desc[0] for desc in cursor.description]
        raw_rows = cursor.fetchall()
        explain_rows = parse_explain_rows(raw_rows, columns)

        # Get overall cost from JSON EXPLAIN
        cost_before = None
        try:
            cursor.execute(f"EXPLAIN FORMAT=JSON {sql_clean}")
            import json as _json
            plan = _json.loads(cursor.fetchone()[0])
            cost_str = plan.get("query_block", {}).get("cost_info", {}).get("query_cost")
            cost_before = float(cost_str) if cost_str else None
        except Exception:
            pass

        cursor.close()

        database = request.database or os.getenv("MYSQL_DATABASE", "optimizer_db")
        recs = generate_recommendations(sql_clean, explain_rows, conn, database, cost_before)

        rec_models = [
            IndexRecommendationModel(
                table=r.table,
                columns=r.columns,
                reason=r.reason,
                create_sql=r.create_sql,
                problem_type=r.problem_type,
                cost_before=r.cost_before,
                cost_after=r.cost_after,
                existing_indexes=r.existing_indexes,
            )
            for r in recs
        ]

        n = len([r for r in rec_models if r.columns])
        summary = (
            f"{n} index recommendation{'s' if n != 1 else ''} found."
            if n > 0
            else "No new indexes needed — query looks well-optimized."
        )

        return IndexAdvisorResponse(sql=sql_clean, recommendations=rec_models, summary=summary)

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# ML COST PREDICTION ENDPOINT
# ---------------------------------------------------------------------------

@router.post("/cost-predict")
def cost_predict(request: QueryRequest):
    """
    Extracts features from EXPLAIN output and runs the trained ML model
    to predict query cost + tier (low / medium / high / critical).
    """
    from services.ml_features import extract_features, features_to_dict
    from services.cost_predictor import predict_cost, is_model_available

    sql = request.sql.strip()
    sql_clean = re.sub(r"^\s*EXPLAIN\s*(FORMAT\s*=\s*JSON\s*)?", "", sql, flags=re.IGNORECASE).strip()
    _assert_safe(sql_clean)

    if not is_model_available():
        raise HTTPException(
            status_code=503,
            detail="ML model not trained yet. Run: py -3.12 train_model.py from the backend/ folder."
        )

    conn = get_connection()
    try:
        cursor = conn.cursor()
        if request.database:
            cursor.execute(f"USE `{request.database}`")

        cursor.execute(f"EXPLAIN {sql_clean}")
        columns = [desc[0] for desc in cursor.description]
        raw_rows = cursor.fetchall()
        explain_rows = parse_explain_rows(raw_rows, columns)
        cursor.close()

        feature_vec = extract_features(explain_rows)
        prediction  = predict_cost(feature_vec)

        return {
            "sql": sql_clean,
            "features": features_to_dict(feature_vec),
            **prediction,
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()