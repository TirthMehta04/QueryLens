import Editor from "@monaco-editor/react";
import { Play, Search, RotateCcw } from "lucide-react";

interface Props {
  sql: string;
  onChange: (val: string) => void;
  onExplain: () => void;
  onExecute: () => void;
  isLoading: boolean;
}

const PLACEHOLDER = `-- Paste or type any SELECT query to analyze it
-- Example queries to try:

SELECT * FROM customers WHERE country = 'USA';

SELECT c.name, COUNT(o.id) as order_count
FROM customers c
LEFT JOIN orders o ON c.id = o.customer_id
GROUP BY c.id
ORDER BY order_count DESC;

SELECT p.name, p.category, SUM(o.quantity) as units_sold
FROM products p
JOIN orders o ON p.id = o.product_id
WHERE o.status = 'delivered'
GROUP BY p.id;`;

export function QueryEditor({ sql, onChange, onExplain, onExecute, isLoading }: Props) {
  return (
    <div className="card" style={{ display: "flex", flexDirection: "column" }}>
      {/* Card header */}
      <div className="card-header">
        <span>SQL Editor</span>
        <span style={{ color: "var(--text-muted)", fontWeight: 400, textTransform: "none", letterSpacing: 0, fontSize: "11px" }}>
          Ctrl+Enter to explain
        </span>
      </div>

      {/* Monaco editor */}
      <div style={{ flex: 1, minHeight: "220px" }}>
        <Editor
          height="220px"
          language="sql"
          theme="vs-dark"
          value={sql}
          onChange={(val) => onChange(val ?? "")}
          options={{
            minimap: { enabled: false },
            fontSize: 13,
            fontFamily: "JetBrains Mono, Fira Code, monospace",
            lineNumbers: "on",
            scrollBeyondLastLine: false,
            wordWrap: "on",
            padding: { top: 12, bottom: 12 },
            renderLineHighlight: "line",
            suggestOnTriggerCharacters: true,
            quickSuggestions: true,
          }}
          onMount={(editor, monaco) => {
            // Ctrl+Enter triggers Explain
            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, onExplain);
            // Set placeholder if empty
            if (!sql) onChange(PLACEHOLDER);
          }}
        />
      </div>

      {/* Action buttons */}
      <div style={{
        display: "flex",
        gap: "8px",
        padding: "12px 16px",
        borderTop: "1px solid var(--border)",
        background: "var(--bg-elevated)",
      }}>
        <button
          className="btn btn-primary"
          onClick={onExplain}
          disabled={isLoading || !sql.trim()}
        >
          <Search size={14} />
          Explain Query
        </button>

        <button
          className="btn btn-ghost"
          onClick={onExecute}
          disabled={isLoading || !sql.trim()}
        >
          <Play size={14} />
          Run Query
        </button>

        <button
          className="btn btn-ghost"
          style={{ marginLeft: "auto" }}
          onClick={() => onChange("")}
          disabled={isLoading}
        >
          <RotateCcw size={13} />
          Clear
        </button>
      </div>
    </div>
  );
}