import { AlertTriangle, CheckCircle, Info } from "lucide-react";

interface Props {
  warnings: string[];
  estimatedCost: number | null;
}

function getWarningStyle(w: string): { icon: React.ReactNode; color: string; bg: string } {
  if (w.startsWith("✅")) return {
    icon: <CheckCircle size={14} />,
    color: "var(--success)",
    bg: "rgba(34,197,94,.08)",
  };
  if (w.startsWith("⚠️")) return {
    icon: <AlertTriangle size={14} />,
    color: "var(--warning)",
    bg: "rgba(249,115,22,.08)",
  };
  return {
    icon: <Info size={14} />,
    color: "var(--accent)",
    bg: "rgba(79,142,247,.08)",
  };
}

export function WarningsPanel({ warnings, estimatedCost }: Props) {
  return (
    <div className="card">
      <div className="card-header">
        <span>Performance Advisor</span>
        {estimatedCost !== null && (
          <span style={{
            fontFamily: "var(--font-mono)",
            fontSize: "11px",
            color: "var(--text-secondary)",
            fontWeight: 400,
            textTransform: "none",
            letterSpacing: 0,
          }}>
            Est. cost: <strong style={{ color: "var(--text-primary)" }}>{estimatedCost.toFixed(2)}</strong>
          </span>
        )}
      </div>

      <div style={{ padding: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
        {warnings.map((w, i) => {
          const style = getWarningStyle(w);
          // Strip the emoji prefix for clean display
          const text = w.replace(/^[✅⚠️ℹ️]+\s*/, "");
          return (
            <div key={i} style={{
              display: "flex",
              gap: "10px",
              alignItems: "flex-start",
              padding: "10px 12px",
              borderRadius: "var(--radius-sm)",
              background: style.bg,
              border: `1px solid ${style.color}22`,
              color: style.color,
            }}>
              <span style={{ marginTop: "1px", flexShrink: 0 }}>{style.icon}</span>
              <span style={{ fontSize: "12.5px", lineHeight: "1.5", color: "var(--text-primary)" }}>
                {text}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}