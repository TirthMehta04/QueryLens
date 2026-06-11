import { useState, useRef, useCallback } from "react";
import { parsePlanTree, assignLayout } from "../utils/planParser";
import { getJoinTypeStyle, NODE_TYPE_COLORS } from "../utils/nodeStyles";
import type { PlanNode, PlanEdge } from "../utils/planParser";

interface Props {
  explainJson: Record<string, unknown>;
}

// Node card dimensions
const NW = 150; // node width
const NH = 80;  // node height
const RX = 10;  // border radius

// ── Curved edge between two nodes ──────────────────────────────────────────

function Edge({ from, to }: { from: PlanNode; to: PlanNode }) {
  const x1 = from.x;
  const y1 = from.y + NH;
  const x2 = to.x;
  const y2 = to.y;
  const cy = (y1 + y2) / 2;

  const path = `M ${x1} ${y1} C ${x1} ${cy}, ${x2} ${cy}, ${x2} ${y2}`;

  return (
    <path
      d={path}
      fill="none"
      stroke="#3a3f5c"
      strokeWidth={2}
      strokeDasharray="5,3"
      opacity={0.7}
    />
  );
}

// ── Single node card ────────────────────────────────────────────────────────

function Node({
  node,
  onHover,
  onLeave,
  isHovered,
}: {
  node: PlanNode;
  onHover: (n: PlanNode, e: React.MouseEvent) => void;
  onLeave: () => void;
  isHovered: boolean;
}) {
  const x = node.x - NW / 2;
  const y = node.y;

  // Pick colors based on node type
  let colors: { bg: string; border: string; text: string };
  if (node.type === "root") {
    colors = NODE_TYPE_COLORS.root;
  } else if (node.type === "join") {
    colors = NODE_TYPE_COLORS.join;
  } else if (node.type === "subquery") {
    colors = NODE_TYPE_COLORS.subquery;
  } else {
    const jStyle = getJoinTypeStyle(node.joinType);
    colors = { bg: jStyle.bg, border: jStyle.border, text: jStyle.text };
  }

  const joinStyle = node.isActualTable ? getJoinTypeStyle(node.joinType) : null;

  return (
    <g
      transform={`translate(${x}, ${y})`}
      style={{ cursor: "pointer" }}
      onMouseEnter={(e) => onHover(node, e)}
      onMouseLeave={onLeave}
    >
      {/* Drop shadow */}
      {isHovered && (
        <rect
          x={2} y={4}
          width={NW} height={NH}
          rx={RX}
          fill="rgba(0,0,0,0.4)"
        />
      )}

      {/* Card background */}
      <rect
        width={NW} height={NH}
        rx={RX}
        fill={colors.bg}
        stroke={colors.border}
        strokeWidth={isHovered ? 2 : 1.5}
        style={{ transition: "stroke-width 0.15s" }}
      />

      {/* Top accent bar */}
      <rect
        width={NW} height={4}
        rx={RX}
        fill={colors.border}
        opacity={0.8}
      />

      {/* Table / operation name */}
      <text
        x={NW / 2} y={26}
        textAnchor="middle"
        fill={colors.text}
        fontSize={13}
        fontWeight={700}
        fontFamily="JetBrains Mono, monospace"
      >
        {node.label.length > 16 ? node.label.slice(0, 15) + "…" : node.label}
      </text>

      {/* Join type badge — only for real tables */}
      {joinStyle && (
        <>
          <rect
            x={NW / 2 - 36} y={34}
            width={72} height={16}
            rx={4}
            fill={`${joinStyle.border}25`}
            stroke={`${joinStyle.border}55`}
            strokeWidth={1}
          />
          <text
            x={NW / 2} y={46}
            textAnchor="middle"
            fill={joinStyle.text}
            fontSize={10}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
            letterSpacing={0.5}
          >
            {node.joinType.toUpperCase()}
          </text>
        </>
      )}

      {/* Rows + cost stats */}
      <text
        x={12} y={66}
        fill="#8b90a8"
        fontSize={10}
        fontFamily="Inter, sans-serif"
      >
        {node.rows !== null ? `${node.rows.toLocaleString()} rows` : ""}
        {node.cost !== null ? `  ·  cost ${node.cost.toFixed(2)}` : ""}
      </text>

      {/* Warning dot if node has "bad" join type */}
      {(node.joinType === "ALL" || node.joinType === "index") && (
        <circle cx={NW - 12} cy={12} r={5} fill="#ef4444" opacity={0.9} />
      )}
    </g>
  );
}

// ── Tooltip ─────────────────────────────────────────────────────────────────

function Tooltip({ node, x, y }: { node: PlanNode; x: number; y: number }) {
  const joinStyle = getJoinTypeStyle(node.joinType);
  const lines: string[] = [
    `Table: ${node.label}`,
    `Join type: ${node.joinType}`,
    node.rows !== null ? `Est. rows: ${node.rows.toLocaleString()}` : "",
    node.cost !== null ? `Cost: ${node.cost.toFixed(4)}` : "",
    ...node.extra,
  ].filter(Boolean);

  const W = 200;
  const H = lines.length * 18 + 20;

  return (
    <g transform={`translate(${x + 12}, ${y - 10})`} style={{ pointerEvents: "none" }}>
      <rect
        width={W} height={H}
        rx={8}
        fill="#1a1d27"
        stroke={joinStyle.border}
        strokeWidth={1.5}
        filter="drop-shadow(0 4px 12px rgba(0,0,0,0.5))"
      />
      {lines.map((line, i) => (
        <text
          key={i}
          x={12}
          y={18 + i * 18}
          fill={i === 0 ? "#e8eaf0" : "#8b90a8"}
          fontSize={11}
          fontFamily="JetBrains Mono, monospace"
          fontWeight={i === 0 ? 700 : 400}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export function PlanTreeViewer({ explainJson }: Props) {
  const { nodes: rawNodes, edges } = parsePlanTree(explainJson);
  const { nodes, width, height } = assignLayout(rawNodes, edges);

  const [hoveredNode, setHoveredNode] = useState<PlanNode | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  // Pan state
  const [pan, setPan] = useState({ x: 40, y: 20 });
  const [scale, setScale] = useState(1);
  const isDragging = useRef(false);
  const lastMouse = useRef({ x: 0, y: 0 });

  const svgRef = useRef<SVGSVGElement>(null);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    isDragging.current = true;
    lastMouse.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDragging.current) return;
    const dx = e.clientX - lastMouse.current.x;
    const dy = e.clientY - lastMouse.current.y;
    setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
    lastMouse.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseUp = useCallback(() => {
    isDragging.current = false;
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    setScale((s) => Math.max(0.4, Math.min(2, s - e.deltaY * 0.001)));
  }, []);

  const handleNodeHover = useCallback((node: PlanNode, e: React.MouseEvent) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    setTooltipPos({
      x: (e.clientX - rect.left - pan.x) / scale,
      y: (e.clientY - rect.top - pan.y) / scale,
    });
    setHoveredNode(node);
  }, [pan, scale]);

  if (nodes.length === 0) {
    return (
      <div style={{ padding: "24px", color: "var(--text-muted)", fontSize: "13px" }}>
        Could not parse execution plan tree from this query.
      </div>
    );
  }

  const edgeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));

  return (
    <div className="card">
      <div className="card-header">
        <span>Execution Plan Tree</span>
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          {/* Legend */}
          {[
            { color: "#ef4444", label: "Full Scan" },
            { color: "#f97316", label: "Index Scan" },
            { color: "#eab308", label: "Range" },
            { color: "#22c55e", label: "Ref / Const" },
            { color: "#a855f7", label: "Join" },
          ].map(({ color, label }) => (
            <span key={label} style={{ display: "flex", alignItems: "center", gap: "5px", fontWeight: 400, textTransform: "none", letterSpacing: 0, fontSize: "11px", color: "var(--text-secondary)" }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: color, display: "inline-block" }} />
              {label}
            </span>
          ))}
          <span style={{ color: "var(--text-muted)", fontWeight: 400, textTransform: "none", letterSpacing: 0, fontSize: "11px" }}>
            Scroll to zoom · Drag to pan
          </span>
        </div>
      </div>

      {/* SVG canvas */}
      <div style={{ overflow: "hidden", background: "var(--bg-base)", borderRadius: "0 0 var(--radius-md) var(--radius-md)" }}>
        <svg
          ref={svgRef}
          width="100%"
          height={Math.max(400, height + 80)}
          style={{ cursor: isDragging.current ? "grabbing" : "grab", display: "block" }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
        >
          {/* Subtle dot-grid background */}
          <defs>
            <pattern id="dotgrid" x="0" y="0" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="1" fill="#2e3347" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#dotgrid)" />

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${scale})`}>
            {/* Edges first (behind nodes) */}
            {edges.map((edge, i) => {
              const from = edgeMap[edge.fromId];
              const to = edgeMap[edge.toId];
              if (!from || !to) return null;
              return <Edge key={i} from={from} to={to} />;
            })}

            {/* Nodes */}
            {nodes.map((node) => (
              <Node
                key={node.id}
                node={node}
                onHover={handleNodeHover}
                onLeave={() => setHoveredNode(null)}
                isHovered={hoveredNode?.id === node.id}
              />
            ))}

            {/* Tooltip */}
            {hoveredNode && (
              <Tooltip
                node={hoveredNode}
                x={tooltipPos.x}
                y={tooltipPos.y}
              />
            )}
          </g>
        </svg>
      </div>
    </div>
  );
}