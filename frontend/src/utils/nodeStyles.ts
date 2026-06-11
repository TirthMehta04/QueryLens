import type { JoinType } from "./planParser";

// ── Join type → color ────────────────────────────────────────────────────────
// Same severity scale as the ExplainTable, but as full color tokens for SVG

export const JOIN_TYPE_COLORS: Record<string, { bg: string; border: string; text: string; label: string }> = {
  ALL: {
    bg: "rgba(239,68,68,0.15)",
    border: "#ef4444",
    text: "#ef4444",
    label: "Full Scan",
  },
  index: {
    bg: "rgba(249,115,22,0.15)",
    border: "#f97316",
    text: "#f97316",
    label: "Index Scan",
  },
  range: {
    bg: "rgba(234,179,8,0.15)",
    border: "#eab308",
    text: "#eab308",
    label: "Range",
  },
  ref: {
    bg: "rgba(34,197,94,0.15)",
    border: "#22c55e",
    text: "#22c55e",
    label: "Ref",
  },
  eq_ref: {
    bg: "rgba(34,197,94,0.15)",
    border: "#22c55e",
    text: "#22c55e",
    label: "Eq Ref",
  },
  const: {
    bg: "rgba(34,197,94,0.15)",
    border: "#22c55e",
    text: "#22c55e",
    label: "Const",
  },
  system: {
    bg: "rgba(34,197,94,0.15)",
    border: "#22c55e",
    text: "#22c55e",
    label: "System",
  },
};

export const NODE_TYPE_COLORS = {
  root: {
    bg: "rgba(79,142,247,0.15)",
    border: "#4f8ef7",
    text: "#4f8ef7",
  },
  join: {
    bg: "rgba(168,85,247,0.15)",
    border: "#a855f7",
    text: "#a855f7",
  },
  subquery: {
    bg: "rgba(20,184,166,0.15)",
    border: "#14b8a6",
    text: "#14b8a6",
  },
};

export function getJoinTypeStyle(joinType: JoinType) {
  return JOIN_TYPE_COLORS[joinType] ?? {
    bg: "rgba(139,144,168,0.15)",
    border: "#8b90a8",
    text: "#8b90a8",
    label: joinType,
  };
}