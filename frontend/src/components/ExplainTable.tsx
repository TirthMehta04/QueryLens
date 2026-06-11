import type { ExplainRow } from "../types";
import { JOIN_TYPE_COLOR } from "../types";

interface Props {
  rows: ExplainRow[];
}

const COLUMNS: { key: keyof ExplainRow; label: string; mono?: boolean }[] = [
  { key: "id",            label: "#" },
  { key: "select_type",   label: "Select Type" },
  { key: "table",         label: "Table",       mono: true },
  { key: "type",          label: "Join Type" },
  { key: "possible_keys", label: "Possible Keys", mono: true },
  { key: "key",           label: "Key Used",    mono: true },
  { key: "key_len",       label: "Key Len" },
  { key: "rows",          label: "Est. Rows" },
  { key: "filtered",      label: "Filtered %" },
  { key: "extra",         label: "Extra" },
];

export function ExplainTable({ rows }: Props) {
  return (
    <div className="card">
      <div className="card-header">
        <span>Execution Plan</span>
        <span style={{ color: "var(--text-muted)", fontWeight: 400, textTransform: "none", letterSpacing: 0, fontSize: "11px" }}>
          {rows.length} step{rows.length !== 1 ? "s" : ""}
        </span>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{
          width: "100%",
          borderCollapse: "collapse",
          fontSize: "12.5px",
        }}>
          <thead>
            <tr style={{ background: "var(--bg-elevated)" }}>
              {COLUMNS.map((col) => (
                <th key={col.key} style={{
                  padding: "8px 12px",
                  textAlign: "left",
                  fontWeight: 600,
                  color: "var(--text-secondary)",
                  borderBottom: "1px solid var(--border)",
                  whiteSpace: "nowrap",
                  fontSize: "11px",
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                }}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} style={{
                borderBottom: "1px solid var(--border)",
                transition: "background 0.1s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                {COLUMNS.map((col) => {
                  const val = row[col.key];
                  const display = val === null || val === undefined ? (
                    <span style={{ color: "var(--text-muted)" }}>—</span>
                  ) : (
                    String(val)
                  );

                  // Special rendering for the "type" column
                  if (col.key === "type" && typeof val === "string") {
                    const color = JOIN_TYPE_COLOR[val] ?? "var(--text-secondary)";
                    return (
                      <td key={col.key} style={{ padding: "8px 12px", whiteSpace: "nowrap" }}>
                        <span className="tag" style={{
                          background: `${color}20`,
                          color,
                          border: `1px solid ${color}44`,
                        }}>
                          {val}
                        </span>
                      </td>
                    );
                  }

                  // Special rendering for "rows" — highlight if large
                  if (col.key === "rows" && typeof val === "number") {
                    const color = val > 10000 ? "var(--danger)" : val > 1000 ? "var(--warning)" : "var(--text-primary)";
                    return (
                      <td key={col.key} style={{ padding: "8px 12px", fontFamily: "var(--font-mono)", color }}>
                        {val.toLocaleString()}
                      </td>
                    );
                  }

                  return (
                    <td key={col.key} style={{
                      padding: "8px 12px",
                      color: "var(--text-primary)",
                      fontFamily: col.mono ? "var(--font-mono)" : "inherit",
                      whiteSpace: col.key === "extra" ? "normal" : "nowrap",
                      maxWidth: col.key === "extra" ? "260px" : undefined,
                    }}>
                      {display}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}