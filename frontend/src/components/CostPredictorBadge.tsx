import { useState } from "react";
import { Brain, ChevronDown, ChevronUp } from "lucide-react";

interface Prediction {
  predicted_cost: number;
  confidence_interval: [number, number];
  cost_tier: "low" | "medium" | "high" | "critical";
  model_available: boolean;
  features: Record<string, number>;
}

interface Props {
  prediction: Prediction;
}

const TIER_STYLES = {
  low:      { color: "#22c55e", bg: "rgba(34,197,94,0.12)",   label: "Low",      bar: 1 },
  medium:   { color: "#eab308", bg: "rgba(234,179,8,0.12)",   label: "Medium",   bar: 2 },
  high:     { color: "#f97316", bg: "rgba(249,115,22,0.12)",  label: "High",     bar: 3 },
  critical: { color: "#ef4444", bg: "rgba(239,68,68,0.12)",   label: "Critical", bar: 4 },
};

// Human-readable feature labels
const FEATURE_LABELS: Record<string, string> = {
  num_tables:     "Tables in plan",
  has_full_scan:  "Full table scan",
  has_index_scan: "Full index scan",
  has_range:      "Range scan",
  has_ref:        "Ref / eq_ref lookup",
  num_no_key:     "Steps with no key",
  total_est_rows: "Total estimated rows",
  max_est_rows:   "Max rows (single table)",
  has_filesort:   "Filesort required",
  has_temporary:  "Temporary table",
  num_joins:      "Join count",
  avg_filtered:   "Avg filtered %",
};

function TierBar({ tier }: { tier: "low" | "medium" | "high" | "critical" }) {
  const filled = TIER_STYLES[tier].bar;
  return (
    <div style={{ display: "flex", gap: "3px", alignItems: "center" }}>
      {[1, 2, 3, 4].map((i) => (
        <div key={i} style={{
          width: "18px",
          height: "6px",
          borderRadius: "2px",
          background: i <= filled
            ? TIER_STYLES[tier].color
            : "var(--bg-hover)",
          transition: "background 0.2s",
        }} />
      ))}
    </div>
  );
}

export function CostPredictorBadge({ prediction }: Props) {
  const [expanded, setExpanded] = useState(false);

  if (!prediction.model_available) return null;

  const style = TIER_STYLES[prediction.cost_tier];
  const [lo, hi] = prediction.confidence_interval;

  // Sort features by absolute value descending for the breakdown
  const featureEntries = Object.entries(prediction.features)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));

  return (
    <div className="card">
      <div className="card-header">
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Brain size={14} color="var(--accent)" />
          <span>ML Cost Prediction</span>
        </div>
        <span style={{
          fontSize: "11px",
          fontWeight: 400,
          textTransform: "none",
          letterSpacing: 0,
          color: "var(--text-muted)",
        }}>
          Random Forest · trained on 8k synthetic plans
        </span>
      </div>

      <div style={{ padding: "16px" }}>
        {/* Main prediction row */}
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: "20px",
          flexWrap: "wrap",
        }}>
          {/* Predicted cost */}
          <div>
            <div style={{ fontSize: "11px", color: "var(--text-muted)", marginBottom: "4px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Predicted Cost
            </div>
            <div style={{ fontSize: "28px", fontWeight: 800, fontFamily: "var(--font-mono)", color: style.color, lineHeight: 1 }}>
              {prediction.predicted_cost.toFixed(2)}
            </div>
            <div style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "3px", fontFamily: "var(--font-mono)" }}>
              90% CI: [{lo.toFixed(2)}, {hi.toFixed(2)}]
            </div>
          </div>

          {/* Tier badge */}
          <div style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            padding: "12px 20px",
            background: style.bg,
            border: `1px solid ${style.color}30`,
            borderRadius: "var(--radius-md)",
          }}>
            <div style={{ fontSize: "11px", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Cost Tier
            </div>
            <div style={{ fontSize: "18px", fontWeight: 700, color: style.color }}>
              {style.label}
            </div>
            <TierBar tier={prediction.cost_tier} />
          </div>

          {/* Tier scale reference */}
          <div style={{ fontSize: "11px", color: "var(--text-muted)", lineHeight: 2 }}>
            <div style={{ color: TIER_STYLES.low.color }}>● Low      &lt; 2.0</div>
            <div style={{ color: TIER_STYLES.medium.color }}>● Medium   2.0 – 6.0</div>
            <div style={{ color: TIER_STYLES.high.color }}>● High     6.0 – 15.0</div>
            <div style={{ color: TIER_STYLES.critical.color }}>● Critical &gt; 15.0</div>
          </div>
        </div>

        {/* Feature breakdown toggle */}
        <button
          onClick={() => setExpanded((e) => !e)}
          className="btn btn-ghost"
          style={{ marginTop: "14px", fontSize: "12px", padding: "5px 12px" }}
        >
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          {expanded ? "Hide" : "Show"} feature breakdown
        </button>

        {/* Feature breakdown table */}
        {expanded && (
          <div style={{
            marginTop: "12px",
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "6px 20px",
          }}>
            {featureEntries.map(([key, val]) => (
              <div key={key} style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "5px 8px",
                borderRadius: "4px",
                background: "var(--bg-elevated)",
                fontSize: "12px",
              }}>
                <span style={{ color: "var(--text-secondary)" }}>
                  {FEATURE_LABELS[key] ?? key}
                </span>
                <span style={{
                  fontFamily: "var(--font-mono)",
                  color: val > 0 ? "var(--text-primary)" : "var(--text-muted)",
                  fontWeight: val > 0 ? 600 : 400,
                }}>
                  {Number.isInteger(val) ? val : val.toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}