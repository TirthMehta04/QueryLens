// Mirrors backend/models.py exactly

export interface ExplainRow {
  id: number | null;
  select_type: string | null;
  table: string | null;
  partitions: string | null;
  type: string | null;        // ALL, index, range, ref, eq_ref, const
  possible_keys: string | null;
  key: string | null;
  key_len: string | null;
  ref: string | null;
  rows: number | null;
  filtered: number | null;
  extra: string | null;
}

export interface ExplainResponse {
  sql: string;
  explain_rows: ExplainRow[];
  explain_json: Record<string, unknown> | null;
  warnings: string[];
  estimated_cost: number | null;
}

export interface ExecuteResponse {
  sql: string;
  columns: string[];
  rows: unknown[][];
  row_count: number;
  truncated: boolean;
}

export interface HealthResponse {
  status: string;
  mysql_version: string;
}

export interface QueryRequest {
  sql: string;
  database?: string;
}

export interface IndexRecommendation {
  table: string;
  columns: string[];
  reason: string;
  create_sql: string;
  problem_type: string;
  cost_before: number | null;
  cost_after: number | null;
  existing_indexes: string[];
}

export interface IndexAdvisorResponse {
  sql: string;
  recommendations: IndexRecommendation[];
  summary: string;
}

// JOIN type severity — used to color-code the type column in ExplainTable
export const JOIN_TYPE_COLOR: Record<string, string> = {
  ALL:    "#ef4444",   // red   — full table scan, bad
  index:  "#f97316",   // orange — full index scan
  range:  "#eab308",   // yellow — range scan, acceptable
  ref:    "#22c55e",   // green
  eq_ref: "#22c55e",
  const:  "#22c55e",
  system: "#22c55e",
};