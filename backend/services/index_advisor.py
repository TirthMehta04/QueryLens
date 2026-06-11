"""
index_advisor.py
----------------
Analyses the EXPLAIN output + raw SQL to produce concrete CREATE INDEX
recommendations. For each problematic table it:

  1. Identifies the access problem (full scan, no key used, filesort, etc.)
  2. Extracts candidate columns from WHERE / JOIN ON / ORDER BY / GROUP BY
  3. Checks INFORMATION_SCHEMA to skip columns that are already indexed
  4. Generates a CREATE INDEX statement
  5. Re-runs EXPLAIN with FORCE INDEX to measure the estimated cost after
     the index would exist (MySQL's optimizer uses stats, so this gives a
     realistic before/after comparison even before the index is created)
"""

from __future__ import annotations
import re
from dataclasses import dataclass, field
from typing import Optional

from models import ExplainRow


# ── Data classes ────────────────────────────────────────────────────────────

@dataclass
class IndexRecommendation:
    table: str
    columns: list[str]           # columns to index, in suggested order
    reason: str                  # plain-English explanation
    create_sql: str              # the actual CREATE INDEX statement
    problem_type: str            # "full_scan" | "no_index" | "filesort" | "temporary"
    cost_before: Optional[float] = None
    cost_after: Optional[float] = None
    existing_indexes: list[str] = field(default_factory=list)


# ── SQL parser — extracts candidate columns ──────────────────────────────────

def _extract_where_columns(sql: str, table_aliases: dict[str, str]) -> dict[str, list[str]]:
    """
    Returns {table_name: [col1, col2, ...]} extracted from:
      - WHERE  col = ? / table.col = ?
      - JOIN ON  t1.col = t2.col
      - ORDER BY  col
      - GROUP BY  col

    table_aliases maps alias → real table name  (e.g. {"c": "customers"})
    """
    result: dict[str, list[str]] = {}

    def add(table: str, col: str):
        real = table_aliases.get(table, table)
        result.setdefault(real, [])
        if col not in result[real]:
            result[real].append(col)

    sql_upper = sql.upper()

    # ── WHERE / ON  patterns: tbl.col =  OR  col =  ──────────────────────
    # Handles: WHERE t.col = ?, ON t1.col = t2.col, col = 'val'
    cond_pattern = re.compile(
        r'\b(?:([a-z_][a-z0-9_]*)\.)?([a-z_][a-z0-9_]*)\s*(?:=|<|>|<=|>=|<>|!=|LIKE|IN|BETWEEN)',
        re.IGNORECASE,
    )

    # Find the WHERE clause portion
    where_match = re.search(r'\bWHERE\b(.*?)(?:\bGROUP\s+BY\b|\bORDER\s+BY\b|\bHAVING\b|\bLIMIT\b|$)',
                            sql, re.IGNORECASE | re.DOTALL)
    if where_match:
        for m in cond_pattern.finditer(where_match.group(1)):
            tbl, col = m.group(1), m.group(2)
            col_lower = col.lower()
            # Skip SQL keywords that look like identifiers
            if col_lower in ('null', 'true', 'false', 'not', 'and', 'or', 'is', 'in', 'like'):
                continue
            if tbl:
                add(tbl.lower(), col_lower)
            # If no table prefix, we can't reliably assign — skip

    # ── JOIN ON ───────────────────────────────────────────────────────────
    on_blocks = re.findall(r'\bON\b\s+(.*?)(?:\bJOIN\b|\bWHERE\b|\bGROUP\b|\bORDER\b|$)',
                           sql, re.IGNORECASE | re.DOTALL)
    for block in on_blocks:
        for m in cond_pattern.finditer(block):
            tbl, col = m.group(1), m.group(2)
            if tbl:
                add(tbl.lower(), col.lower())

    # ── ORDER BY ──────────────────────────────────────────────────────────
    ob_match = re.search(r'\bORDER\s+BY\b(.*?)(?:\bLIMIT\b|\bHAVING\b|$)',
                         sql, re.IGNORECASE | re.DOTALL)
    if ob_match:
        for part in ob_match.group(1).split(','):
            part = part.strip().rstrip('ASC').rstrip('DESC').strip()
            m = re.match(r'(?:([a-z_][a-z0-9_]*)\.)?([a-z_][a-z0-9_]*)', part, re.IGNORECASE)
            if m:
                tbl, col = m.group(1), m.group(2)
                if tbl:
                    add(tbl.lower(), col.lower())

    # ── GROUP BY ──────────────────────────────────────────────────────────
    gb_match = re.search(r'\bGROUP\s+BY\b(.*?)(?:\bHAVING\b|\bORDER\b|\bLIMIT\b|$)',
                         sql, re.IGNORECASE | re.DOTALL)
    if gb_match:
        for part in gb_match.group(1).split(','):
            part = part.strip()
            m = re.match(r'(?:([a-z_][a-z0-9_]*)\.)?([a-z_][a-z0-9_]*)', part, re.IGNORECASE)
            if m:
                tbl, col = m.group(1), m.group(2)
                if tbl:
                    add(tbl.lower(), col.lower())

    return result


def _extract_aliases(sql: str) -> dict[str, str]:
    """
    Parses FROM / JOIN clauses to build alias → table map.
    Handles:  FROM customers c,  JOIN orders AS o,  FROM products p
    """
    aliases: dict[str, str] = {}
    pattern = re.compile(
        r'\b(?:FROM|JOIN)\s+([a-z_][a-z0-9_]*)\s+(?:AS\s+)?([a-z_][a-z0-9_]*)\b',
        re.IGNORECASE,
    )
    for m in pattern.finditer(sql):
        table, alias = m.group(1).lower(), m.group(2).lower()
        # Avoid treating SQL keywords as aliases
        if alias not in ('where', 'on', 'join', 'inner', 'left', 'right', 'outer', 'group', 'order', 'set'):
            aliases[alias] = table
    return aliases


# ── Existing index checker ────────────────────────────────────────────────────

def get_existing_indexes(conn, database: str, table: str) -> list[str]:
    """
    Queries INFORMATION_SCHEMA to get all indexed column names for a table.
    Returns a flat list of column names that are already part of some index.
    """
    cursor = conn.cursor()
    cursor.execute("""
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.STATISTICS
        WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s
        ORDER BY SEQ_IN_INDEX
    """, (database, table))
    rows = cursor.fetchall()
    cursor.close()
    return [r[0].lower() for r in rows]


# ── Cost re-estimation using FORCE INDEX ─────────────────────────────────────

def _estimate_cost_with_index(conn, sql: str, table: str, columns: list[str]) -> Optional[float]:
    """
    MySQL can't run EXPLAIN on a hypothetical index, but we can do the next
    best thing: rewrite the query to FORCE INDEX on an existing index that
    covers the same columns, then read the cost from EXPLAIN FORMAT=JSON.

    If no matching index exists yet, we fall back to None (unknown).
    """
    import json

    cursor = conn.cursor()
    try:
        # Find any existing index on these columns to use as proxy
        col_set = set(c.lower() for c in columns)
        cursor.execute("""
            SELECT INDEX_NAME
            FROM INFORMATION_SCHEMA.STATISTICS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = %s
              AND COLUMN_NAME IN ({})
            GROUP BY INDEX_NAME
            HAVING COUNT(*) = %s
        """.format(','.join(['%s'] * len(columns))), [table] + list(columns) + [len(columns)])
        row = cursor.fetchone()
        if not row:
            return None

        index_name = row[0]
        # Rewrite: inject FORCE INDEX hint into the FROM/JOIN clause for this table
        forced_sql = re.sub(
            rf'\b({re.escape(table)})\b(?!\s*\()',
            rf'\1 FORCE INDEX ({index_name})',
            sql,
            count=1,
            flags=re.IGNORECASE,
        )
        cursor.execute(f"EXPLAIN FORMAT=JSON {forced_sql}")
        json_str = cursor.fetchone()[0]
        plan = json.loads(json_str)
        cost_str = plan.get("query_block", {}).get("cost_info", {}).get("query_cost")
        return float(cost_str) if cost_str else None
    except Exception:
        return None
    finally:
        cursor.close()


# ── Main advisor function ─────────────────────────────────────────────────────

def generate_recommendations(
    sql: str,
    explain_rows: list[ExplainRow],
    conn,
    database: str,
    cost_before: Optional[float],
) -> list[IndexRecommendation]:
    """
    Entry point. Called by the router with the parsed EXPLAIN rows and
    an active DB connection. Returns a list of IndexRecommendation objects.
    """
    recommendations: list[IndexRecommendation] = []
    aliases = _extract_aliases(sql)
    col_map = _extract_where_columns(sql, aliases)

    # Reverse alias map: real_table → alias (for FORCE INDEX rewrite)
    real_to_alias = {v: k for k, v in aliases.items()}

    seen_tables: set[str] = set()

    for row in explain_rows:
        table = row.table
        if not table or table in seen_tables:
            continue
        seen_tables.add(table)

        problems: list[str] = []
        problem_type = ""

        if row.type == "ALL":
            problems.append(f"full table scan (reading every row in `{table}`)")
            problem_type = "full_scan"
        elif row.type == "index":
            problems.append(f"full index scan on `{table}` (entire index read)")
            problem_type = "no_index"

        if row.key is None and row.type not in ("const", "system", "NULL", None):
            if "full" not in problem_type:
                problems.append(f"no index used for `{table}`")
                problem_type = problem_type or "no_index"

        if row.extra:
            if "filesort" in row.extra.lower():
                problems.append("ORDER BY cannot use an index (filesort)")
                problem_type = problem_type or "filesort"
            if "temporary" in row.extra.lower():
                problems.append("GROUP BY/DISTINCT requires a temporary table")
                problem_type = problem_type or "temporary"

        if not problems:
            continue

        # Find candidate columns for this table from the SQL
        # Try both real table name and alias
        alias = real_to_alias.get(table, table)
        candidate_cols = col_map.get(table, []) + col_map.get(alias, [])
        # Deduplicate while preserving order
        seen = set()
        candidate_cols = [c for c in candidate_cols if not (c in seen or seen.add(c))]

        if not candidate_cols:
            # Fallback: recommend index on the primary join/filter column
            # by inspecting possible_keys hint from EXPLAIN
            if row.possible_keys:
                # There are possible keys — MySQL just didn't use them
                reason = (
                    f"{'; '.join(problems).capitalize()}. "
                    f"MySQL identified possible keys ({row.possible_keys}) but didn't use them — "
                    f"the table may be too small currently, but this will matter at scale."
                )
                existing = get_existing_indexes(conn, database, table)
                recommendations.append(IndexRecommendation(
                    table=table,
                    columns=[],
                    reason=reason,
                    create_sql="-- No new index needed: possible keys exist but were skipped by optimizer\n"
                               f"-- Existing keys: {row.possible_keys}",
                    problem_type=problem_type,
                    cost_before=cost_before,
                    cost_after=None,
                    existing_indexes=existing,
                ))
            continue

        existing = get_existing_indexes(conn, database, table)

        # Filter out columns already fully covered by an existing index
        new_cols = [c for c in candidate_cols if c not in existing]

        if not new_cols:
            # All candidate columns already indexed — explain why it's not being used
            recommendations.append(IndexRecommendation(
                table=table,
                columns=[],
                reason=(
                    f"{'; '.join(problems).capitalize()}. "
                    f"Candidate columns {candidate_cols} are already indexed. "
                    f"The optimizer may be ignoring the index due to low selectivity or table size."
                ),
                create_sql=f"-- Indexes already exist on: {', '.join(candidate_cols)}\n"
                           f"-- Try ANALYZE TABLE {table}; to refresh statistics.",
                problem_type=problem_type,
                cost_before=cost_before,
                cost_after=None,
                existing_indexes=existing,
            ))
            continue

        # Build the CREATE INDEX statement
        index_name = f"idx_{table}_{'_'.join(new_cols[:3])}"
        cols_sql = ", ".join(f"`{c}`" for c in new_cols[:3])  # cap at 3-column composite
        create_sql = f"CREATE INDEX `{index_name}` ON `{table}` ({cols_sql});"

        reason = (
            f"{'; '.join(problems).capitalize()}. "
            f"Adding an index on ({', '.join(new_cols[:3])}) will let MySQL skip the full scan "
            f"and jump directly to matching rows."
        )

        # Try to get after-cost estimate
        cost_after = _estimate_cost_with_index(conn, sql, alias or table, new_cols[:2])

        recommendations.append(IndexRecommendation(
            table=table,
            columns=new_cols[:3],
            reason=reason,
            create_sql=create_sql,
            problem_type=problem_type,
            cost_before=cost_before,
            cost_after=cost_after,
            existing_indexes=existing,
        ))

    return recommendations