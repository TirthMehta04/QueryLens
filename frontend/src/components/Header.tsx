import { useQuery } from "@tanstack/react-query";
import { Database, Wifi, WifiOff } from "lucide-react";
import { checkHealth } from "../api/client";

export function Header() {
  const { data, isError, isLoading } = useQuery({
    queryKey: ["health"],
    queryFn: checkHealth,
    refetchInterval: 30_000,   // re-ping every 30s
    retry: 1,
  });

  return (
    <header style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "0 24px",
      height: "56px",
      background: "var(--bg-surface)",
      borderBottom: "1px solid var(--border)",
      flexShrink: 0,
    }}>
      {/* Left — logo + title */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <Database size={20} color="var(--accent)" />
        <span style={{ fontWeight: 700, fontSize: "15px", letterSpacing: "-0.01em" }}>
          QueryLens
        </span>
        <span style={{
          color: "var(--text-muted)",
          fontSize: "12px",
          marginLeft: "4px",
        }}>
          MySQL Query Optimizer
        </span>
      </div>

      {/* Right — DB connection status */}
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        {isLoading ? (
          <span className="badge badge-info">
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--accent)", display: "inline-block" }} />
            Connecting…
          </span>
        ) : isError ? (
          <span className="badge badge-danger">
            <WifiOff size={12} />
            DB Offline
          </span>
        ) : (
          <span className="badge badge-success">
            <Wifi size={12} />
            MySQL {data?.mysql_version}
          </span>
        )}
      </div>
    </header>
  );
}