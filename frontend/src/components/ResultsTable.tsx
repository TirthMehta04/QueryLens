import { AlertCircle } from "lucide-react";
import type { ExecuteResponse } from "../types";

interface Props {
  result: ExecuteResponse;
}

export function ResultsTable({ result }: Props) {
  return (
    <div className="card">
      <div className="card-header">
        <span>Query Results</span>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {result.truncated && (
            <span style={{ display: "flex", alignItems: "center", gap: "4px", color: "var(--warning)", fontSize: "11px", fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>
              <AlertCircle size={11} />
              Showing first 500 of {result.row_count.toLocaleString()} rows
            </span>
          )}
          <span style={{ color: "var(--text-muted)", fontWeight: 400, textTransform: "none", letterSpacing: 0, fontSize: "11px" }}>
            {result.row_count.toLocaleString()} row{result.row_count !== 1 ? "s" : ""}
          </span>
        </div>
      </div>

      <div style={{ overflowX: "auto", maxHeight: "340px", overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
          <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
            <tr style={{ background: "var(--bg-elevated)" }}>
              {result.columns.map((col) => (
                <th key={col} style={{
                  padding: "8px 12px",
                  textAlign: "left",
                  fontWeight: 600,
                  color: "var(--text-secondary)",
                  borderBottom: "1px solid var(--border)",
                  whiteSpace: "nowrap",
                  fontSize: "11px",
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                  background: "var(--bg-elevated)",
                }}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, i) => (
              <tr key={i}
                style={{ borderBottom: "1px solid var(--border)", transition: "background 0.1s" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                {row.map((cell, j) => (
                  <td key={j} style={{
                    padding: "7px 12px",
                    color: cell === null ? "var(--text-muted)" : "var(--text-primary)",
                    fontFamily: typeof cell === "number" ? "var(--font-mono)" : "inherit",
                    whiteSpace: "nowrap",
                    maxWidth: "280px",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}>
                    {cell === null ? <span style={{ fontStyle: "italic" }}>NULL</span> : String(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}