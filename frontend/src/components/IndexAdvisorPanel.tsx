import { useState } from "react";
import { Copy, Check, TrendingDown, AlertTriangle, Info, CheckCircle } from "lucide-react";
import type { IndexRecommendation } from "../types";

interface Props {
  recommendations: IndexRecommendation[];
  summary: string;
}

// ── Copy button with check animation ────────────────────────────────────────
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      onClick={handleCopy}
      className="btn btn-ghost"
      style={{ padding: "5px 12px", fontSize: "12px", gap: "5px" }}
      title="Copy SQL"
    >
      {copied ? <Check size={12} color="var(--success)" /> : <Copy size={12} />}
      {copied ? "Copied!" : "Copy"}
    </button>
  );
}

// ── Before / after cost badge ────────────────────────────────────────────────
function CostBadge({ before, after }: { before: number | null; after: number | null }) {
  if (before === null) return null;

  const hasAfter = after !== null;
  const improvement = hasAfter ? (((before - after) / before) * 100).toFixed(0) : null;

  return (
    <div style={{
      display: "flex",
      alignItems: "center",
      gap: "8px",
      padding: "8px 12px",
      background: "var(--bg-base)",
      borderRadius: "var(--radius-sm)",
      border: "1px solid var(--border)",
      fontSize: "12px",
      fontFamily: "var(--font-mono)",
    }}>
      <span style={{ color: "var(--text-secondary)" }}>Cost before:</span>
      <span style={{ color: "var(--danger)", fontWeight: 700 }}>{before.toFixed(2)}</span>

      {hasAfter && (
        <>
          <span style={{ color: "var(--text-muted)" }}>→</span>
          <span style={{ color: "var(--text-secondary)" }}>after:</span>
          <span style={{ color: "var(--success)", fontWeight: 700 }}>{after!.toFixed(2)}</span>
          {improvement && (
            <span style={{
              display: "flex",
              alignItems: "center",
              gap: "3px",
              color: "var(--success)",
              background: "rgba(34,197,94,0.1)",
              padding: "2px 8px",
              borderRadius: "10px",
              fontSize: "11px",
              fontWeight: 700,
            }}>
              <TrendingDown size={11} />
              {improvement}% cheaper
            </span>
          )}
        </>
      )}

      {!hasAfter && (
        <span style={{ color: "var(--text-muted)", fontSize: "11px" }}>
          (after cost unavailable — index not yet created)
        </span>
      )}
    </div>
  );
}

// ── Problem type icon + color ────────────────────────────────────────────────
function getProblemStyle(type: string): { icon: React.ReactNode; color: string; label: string } {
  switch (type) {
    case "full_scan":
      return { icon: <AlertTriangle size={14} />, color: "var(--danger)", label: "Full Table Scan" };
    case "filesort":
      return { icon: <AlertTriangle size={14} />, color: "var(--warning)", label: "Filesort" };
    case "temporary":
      return { icon: <AlertTriangle size={14} />, color: "var(--warning)", label: "Temporary Table" };
    case "no_index":
      return { icon: <Info size={14} />, color: "var(--accent)", label: "No Index Used" };
    default:
      return { icon: <Info size={14} />, color: "var(--text-secondary)", label: type };
  }
}

// ── Single recommendation card ───────────────────────────────────────────────
function RecommendationCard({ rec, index }: { rec: IndexRecommendation; index: number }) {
  const [expanded, setExpanded] = useState(true);
  const pStyle = getProblemStyle(rec.problem_type);
  const hasNewIndex = rec.columns.length > 0;

  return (
    <div style={{
      border: `1px solid ${hasNewIndex ? "var(--border)" : "var(--border-light)"}`,
      borderRadius: "var(--radius-md)",
      overflow: "hidden",
      background: "var(--bg-elevated)",
    }}>
      {/* Card header */}
      <div
        onClick={() => setExpanded((e) => !e)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          padding: "12px 16px",
          cursor: "pointer",
          userSelect: "none",
        }}
      >
        {/* Problem type badge */}
        <span style={{
          display: "flex",
          alignItems: "center",
          gap: "5px",
          color: pStyle.color,
          fontSize: "11px",
          fontWeight: 700,
          background: `${pStyle.color}15`,
          border: `1px solid ${pStyle.color}30`,
          padding: "3px 8px",
          borderRadius: "4px",
          flexShrink: 0,
        }}>
          {pStyle.icon}
          {pStyle.label}
        </span>

        {/* Table name */}
        <span style={{
          fontFamily: "var(--font-mono)",
          fontSize: "13px",
          fontWeight: 700,
          color: "var(--text-primary)",
        }}>
          `{rec.table}`
        </span>

        {/* Columns preview */}
        {hasNewIndex && (
          <span style={{ color: "var(--text-muted)", fontSize: "12px" }}>
            → index on ({rec.columns.join(", ")})
          </span>
        )}

        {/* Expand/collapse chevron */}
        <span style={{ marginLeft: "auto", color: "var(--text-muted)", fontSize: "12px" }}>
          {expanded ? "▲" : "▼"}
        </span>
      </div>

      {/* Expanded body */}
      {expanded && (
        <div style={{
          borderTop: "1px solid var(--border)",
          padding: "14px 16px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}>
          {/* Reason */}
          <p style={{ fontSize: "12.5px", color: "var(--text-secondary)", lineHeight: 1.6 }}>
            {rec.reason}
          </p>

          {/* Existing indexes */}
          {rec.existing_indexes.length > 0 && (
            <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
              Existing indexed columns:{" "}
              {rec.existing_indexes.map((col) => (
                <span key={col} style={{
                  fontFamily: "var(--font-mono)",
                  background: "var(--bg-hover)",
                  padding: "1px 6px",
                  borderRadius: "3px",
                  marginRight: "4px",
                }}>
                  {col}
                </span>
              ))}
            </div>
          )}

          {/* Cost comparison */}
          <CostBadge before={rec.cost_before} after={rec.cost_after} />

          {/* CREATE INDEX SQL */}
          {hasNewIndex && (
            <div>
              <div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "6px",
              }}>
                <span style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase" }}>
                  Recommended SQL
                </span>
                <CopyButton text={rec.create_sql} />
              </div>
              <pre style={{
                background: "var(--bg-base)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-sm)",
                padding: "10px 14px",
                fontFamily: "var(--font-mono)",
                fontSize: "12px",
                color: "var(--success)",
                overflowX: "auto",
                margin: 0,
                lineHeight: 1.6,
              }}>
                {rec.create_sql}
              </pre>
            </div>
          )}

          {/* No-action case */}
          {!hasNewIndex && (
            <pre style={{
              background: "var(--bg-base)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-sm)",
              padding: "10px 14px",
              fontFamily: "var(--font-mono)",
              fontSize: "12px",
              color: "var(--text-muted)",
              overflowX: "auto",
              margin: 0,
              lineHeight: 1.6,
            }}>
              {rec.create_sql}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main panel ───────────────────────────────────────────────────────────────
export function IndexAdvisorPanel({ recommendations, summary }: Props) {
  const hasRecs = recommendations.some((r) => r.columns.length > 0);

  return (
    <div className="card">
      <div className="card-header">
        <span>Index Advisor</span>
        <span style={{
          color: hasRecs ? "var(--warning)" : "var(--success)",
          fontWeight: 400,
          textTransform: "none",
          letterSpacing: 0,
          fontSize: "12px",
          display: "flex",
          alignItems: "center",
          gap: "5px",
        }}>
          {hasRecs
            ? <AlertTriangle size={12} />
            : <CheckCircle size={12} />
          }
          {summary}
        </span>
      </div>

      <div style={{ padding: "14px", display: "flex", flexDirection: "column", gap: "10px" }}>
        {recommendations.length === 0 ? (
          <div style={{
            padding: "24px",
            textAlign: "center",
            color: "var(--text-muted)",
            fontSize: "13px",
          }}>
            <CheckCircle size={24} color="var(--success)" style={{ marginBottom: "8px" }} />
            <div>No performance issues detected. Query is well-optimized.</div>
          </div>
        ) : (
          recommendations.map((rec, i) => (
            <RecommendationCard key={i} rec={rec} index={i} />
          ))
        )}
      </div>
    </div>
  );
}