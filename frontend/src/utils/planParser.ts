/**
 * planParser.ts
 * -------------
 * Converts MySQL's EXPLAIN FORMAT=JSON nested structure into a flat list
 * of PlanNode and PlanEdge objects that the SVG renderer can position and draw.
 *
 * MySQL's JSON plan has a few different shapes depending on query type:
 *
 *   Simple SELECT:
 *     { query_block: { table: { ... } } }
 *
 *   JOIN (nested loop):
 *     { query_block: { nested_loop: [ { table: {...} }, { table: {...} } ] } }
 *
 *   Subquery:
 *     { query_block: { table: { attached_subqueries: [ { query_block: {...} } ] } } }
 *
 * We handle all three recursively.
 */

export type JoinType =
  | "ALL" | "index" | "range" | "ref" | "eq_ref" | "const" | "system" | "NULL" | "unknown";

export interface PlanNode {
  id: string;
  label: string;          // table name or operation name
  type: "table" | "join" | "subquery" | "root";
  joinType: JoinType;
  rows: number | null;
  cost: number | null;
  isActualTable: boolean;
  extra: string[];        // e.g. "Using filesort", "Using temporary"
  depth: number;          // distance from root
  // Layout assigned later
  x: number;
  y: number;
}

export interface PlanEdge {
  fromId: string;
  toId: string;
}

let nodeCounter = 0;
function nextId() {
  return `node_${nodeCounter++}`;
}

// ── Cost extraction helpers ─────────────────────────────────────────────────

function parseCost(costInfo: Record<string, string> | undefined): number | null {
  if (!costInfo) return null;
  const val = costInfo["read_cost"] ?? costInfo["eval_cost"] ?? costInfo["query_cost"];
  return val ? parseFloat(val) : null;
}

// ── Main recursive walker ───────────────────────────────────────────────────

function walkTable(
  tableObj: Record<string, unknown>,
  parentId: string | null,
  depth: number,
  nodes: PlanNode[],
  edges: PlanEdge[]
): string {
  const id = nextId();

  const tableName = (tableObj["table_name"] as string) ?? "unknown";
  const accessType = (tableObj["access_type"] as JoinType) ?? "unknown";
  const rowsExamined = tableObj["rows_examined_per_scan"] as number | null ?? null;
  const costInfo = tableObj["cost_info"] as Record<string, string> | undefined;
  const cost = parseCost(costInfo);

  // Collect "extra" flags
  const extra: string[] = [];
  if (tableObj["using_filesort"])    extra.push("Using filesort");
  if (tableObj["using_temporary"])   extra.push("Using temporary");
  if (tableObj["using_index"])       extra.push("Using index");
  if (tableObj["using_where"])       extra.push("Using where");
  if (tableObj["using_join_buffer"]) extra.push("Using join buffer");

  const node: PlanNode = {
    id,
    label: tableName,
    type: "table",
    joinType: accessType,
    rows: rowsExamined,
    cost,
    isActualTable: true,
    extra,
    depth,
    x: 0,
    y: 0,
  };

  nodes.push(node);
  if (parentId) edges.push({ fromId: parentId, toId: id });

  // Recurse into attached subqueries
  const subqueries = tableObj["attached_subqueries"] as unknown[] | undefined;
  if (subqueries) {
    for (const sub of subqueries) {
      walkQueryBlock(
        sub as Record<string, unknown>,
        id,
        depth + 1,
        nodes,
        edges
      );
    }
  }

  return id;
}

function walkNestedLoop(
  loopArr: unknown[],
  parentId: string | null,
  depth: number,
  nodes: PlanNode[],
  edges: PlanEdge[]
): string {
  // Create a synthetic JOIN node as the parent of this nested loop
  const joinId = nextId();
  const joinNode: PlanNode = {
    id: joinId,
    label: "Nested Loop Join",
    type: "join",
    joinType: "unknown",
    rows: null,
    cost: null,
    isActualTable: false,
    extra: [],
    depth,
    x: 0,
    y: 0,
  };
  nodes.push(joinNode);
  if (parentId) edges.push({ fromId: parentId, toId: joinId });

  for (const item of loopArr) {
    const obj = item as Record<string, unknown>;
    if (obj["table"]) {
      walkTable(obj["table"] as Record<string, unknown>, joinId, depth + 1, nodes, edges);
    } else if (obj["nested_loop"]) {
      walkNestedLoop(obj["nested_loop"] as unknown[], joinId, depth + 1, nodes, edges);
    }
  }

  return joinId;
}

function walkQueryBlock(
  block: Record<string, unknown>,
  parentId: string | null,
  depth: number,
  nodes: PlanNode[],
  edges: PlanEdge[]
): string {
  const qb = (block["query_block"] ?? block) as Record<string, unknown>;

  // Create a root node for this query block
  const rootId = nextId();
  const selectId = (qb["select_id"] as number) ?? 1;
  const costInfo = qb["cost_info"] as Record<string, string> | undefined;

  const rootNode: PlanNode = {
    id: rootId,
    label: `Query Block #${selectId}`,
    type: "root",
    joinType: "unknown",
    rows: null,
    cost: costInfo ? parseFloat(costInfo["query_cost"] ?? "0") : null,
    isActualTable: false,
    extra: [],
    depth,
    x: 0,
    y: 0,
  };
  nodes.push(rootNode);
  if (parentId) edges.push({ fromId: parentId, toId: rootId });

  if (qb["nested_loop"]) {
    walkNestedLoop(qb["nested_loop"] as unknown[], rootId, depth + 1, nodes, edges);
  } else if (qb["table"]) {
    walkTable(qb["table"] as Record<string, unknown>, rootId, depth + 1, nodes, edges);
  } else if (qb["ordering_operation"]) {
    // ORDER BY wraps the inner table/join
    const ordering = qb["ordering_operation"] as Record<string, unknown>;
    if (ordering["nested_loop"]) {
      walkNestedLoop(ordering["nested_loop"] as unknown[], rootId, depth + 1, nodes, edges);
    } else if (ordering["table"]) {
      walkTable(ordering["table"] as Record<string, unknown>, rootId, depth + 1, nodes, edges);
    }
  } else if (qb["grouping_operation"]) {
    const grouping = qb["grouping_operation"] as Record<string, unknown>;
    if (grouping["nested_loop"]) {
      walkNestedLoop(grouping["nested_loop"] as unknown[], rootId, depth + 1, nodes, edges);
    } else if (grouping["table"]) {
      walkTable(grouping["table"] as Record<string, unknown>, rootId, depth + 1, nodes, edges);
    }
  }

  return rootId;
}

// ── Public entry point ──────────────────────────────────────────────────────

export function parsePlanTree(explainJson: Record<string, unknown>): {
  nodes: PlanNode[];
  edges: PlanEdge[];
} {
  nodeCounter = 0; // reset between calls
  const nodes: PlanNode[] = [];
  const edges: PlanEdge[] = [];
  walkQueryBlock(explainJson, null, 0, nodes, edges);
  return { nodes, edges };
}

// ── Tree layout (Reingold-Tilford simplified) ────────────────────────────────
// Assigns x,y coordinates to each node so they form a readable top-down tree.

const NODE_W = 160;   // horizontal spacing between nodes
const NODE_H = 110;   // vertical spacing between depth levels

export function assignLayout(
  nodes: PlanNode[],
  edges: PlanEdge[]
): { nodes: PlanNode[]; width: number; height: number } {
  if (nodes.length === 0) return { nodes, width: 0, height: 0 };

  // Build adjacency: parentId → [childId, ...]
  const children: Record<string, string[]> = {};
  for (const n of nodes) children[n.id] = [];
  for (const e of edges) {
    if (children[e.fromId]) children[e.fromId].push(e.toId);
  }

  const root = nodes[0];

  // Post-order: count leaf-subtree width for each node
  const subtreeWidth: Record<string, number> = {};
  function calcWidth(id: string): number {
    const kids = children[id] ?? [];
    if (kids.length === 0) {
      subtreeWidth[id] = 1;
      return 1;
    }
    const total = kids.reduce((sum, kid) => sum + calcWidth(kid), 0);
    subtreeWidth[id] = total;
    return total;
  }
  calcWidth(root.id);

  // Pre-order: assign x based on accumulated leaf widths
  const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));
  function assignX(id: string, leftOffset: number) {
    const kids = children[id] ?? [];
    const node = nodeMap[id];
    if (kids.length === 0) {
      node.x = (leftOffset + 0.5) * NODE_W;
    } else {
      let cursor = leftOffset;
      for (const kid of kids) {
        assignX(kid, cursor);
        cursor += subtreeWidth[kid];
      }
      // Parent centres over its children
      const firstChild = nodeMap[kids[0]];
      const lastChild = nodeMap[kids[kids.length - 1]];
      node.x = (firstChild.x + lastChild.x) / 2;
    }
    node.y = node.depth * NODE_H + 40;
  }
  assignX(root.id, 0);

  const maxX = Math.max(...nodes.map((n) => n.x));
  const maxY = Math.max(...nodes.map((n) => n.y));

  return { nodes, width: maxX + NODE_W, height: maxY + 80 };
}