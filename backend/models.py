from pydantic import BaseModel, Field
from typing import Any, Optional


# ---------------------------------------------------------------------------
# REQUEST MODELS  (what the frontend sends us)
# ---------------------------------------------------------------------------

class QueryRequest(BaseModel):
    """
    Sent by the frontend when the user submits a SQL query.
    `database` is optional — if omitted, we use the default from .env.
    """
    sql: str = Field(
        ...,
        min_length=1,
        description="The SQL SELECT statement to analyze or execute",
        examples=["SELECT * FROM customers WHERE country = 'USA'"],
    )
    database: Optional[str] = Field(
        default=None,
        description="Override the default database for this query",
    )


# ---------------------------------------------------------------------------
# RESPONSE MODELS  (what we send back)
# ---------------------------------------------------------------------------

class ExplainRow(BaseModel):
    """
    Represents a single row from a classic EXPLAIN output.
    MySQL's EXPLAIN (without FORMAT=JSON) returns one row per table/join step.
    """
    id: Optional[int] = None
    select_type: Optional[str] = None   # SIMPLE, PRIMARY, SUBQUERY, etc.
    table: Optional[str] = None
    partitions: Optional[str] = None
    type: Optional[str] = None          # join type: ALL, index, range, ref, eq_ref, const
    possible_keys: Optional[str] = None
    key: Optional[str] = None           # the index MySQL actually chose
    key_len: Optional[str] = None
    ref: Optional[str] = None
    rows: Optional[int] = None          # estimated rows MySQL will examine
    filtered: Optional[float] = None    # % of rows after WHERE filter
    extra: Optional[str] = None         # Using filesort, Using temporary, etc.


class ExplainResponse(BaseModel):
    """
    Full response from the /explain endpoint.
    Includes both the tabular rows (for display) and the raw JSON plan
    (for the tree visualizer in Phase 3).
    """
    sql: str
    explain_rows: list[ExplainRow]          # classic tabular EXPLAIN
    explain_json: Optional[dict[str, Any]]  # EXPLAIN FORMAT=JSON tree
    warnings: list[str] = []               # e.g. "Using filesort detected"
    estimated_cost: Optional[float] = None # extracted from JSON plan


class ExecuteResponse(BaseModel):
    """
    Response from the /execute endpoint (actually runs the query).
    Only SELECT queries are allowed for safety.
    """
    sql: str
    columns: list[str]
    rows: list[list[Any]]
    row_count: int
    truncated: bool = False  # True if we capped results at MAX_ROWS


class HealthResponse(BaseModel):
    status: str
    mysql_version: str


class ErrorResponse(BaseModel):
    error: str
    detail: Optional[str] = None


class IndexRecommendationModel(BaseModel):
    table: str
    columns: list[str]
    reason: str
    create_sql: str
    problem_type: str            # "full_scan" | "no_index" | "filesort" | "temporary"
    cost_before: Optional[float] = None
    cost_after: Optional[float] = None
    existing_indexes: list[str] = []


class IndexAdvisorResponse(BaseModel):
    sql: str
    recommendations: list[IndexRecommendationModel]
    summary: str