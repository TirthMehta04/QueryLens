import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Loader2, Lightbulb } from "lucide-react";

import { Header } from "./components/Header";
import { QueryEditor } from "./components/QueryEditor";
import { ExplainTable } from "./components/ExplainTable";
import { WarningsPanel } from "./components/WarningsPanel";
import { ResultsTable } from "./components/ResultsTable";
import { PlanTreeViewer } from "./components/PlanTreeViewer";
import { IndexAdvisorPanel } from "./components/IndexAdvisorPanel";
import { CostPredictorBadge } from "./components/CostPredictorBadge";
import { explainQuery, executeQuery, getIndexAdvice } from "./api/client";
import type { ExplainResponse, ExecuteResponse, IndexAdvisorResponse } from "./types";
import axios from "axios";

const queryClient = new QueryClient();
type Tab = "explain" | "tree" | "advisor" | "results";

interface Prediction {
  predicted_cost: number;
  confidence_interval: [number, number];
  cost_tier: "low" | "medium" | "high" | "critical";
  model_available: boolean;
  features: Record<string, number>;
}

function AppInner() {
  const [sql, setSql]                   = useState("");
  const [isLoading, setIsLoading]       = useState(false);
  const [activeLoader, setActiveLoader] = useState("");
  const [error, setError]               = useState<string | null>(null);
  const [explainResult, setExplainResult]   = useState<ExplainResponse | null>(null);
  const [executeResult, setExecuteResult]   = useState<ExecuteResponse | null>(null);
  const [advisorResult, setAdvisorResult]   = useState<IndexAdvisorResponse | null>(null);
  const [prediction, setPrediction]         = useState<Prediction | null>(null);
  const [activeTab, setActiveTab]           = useState<Tab>("explain");

  const getCleanSql = () =>
    sql.split("\n")
      .filter((l) => !l.trim().startsWith("--") && l.trim() !== "")
      .join("\n").trim();

  const handleExplain = async () => {
    const cleanSql = getCleanSql();
    if (!cleanSql) return;
    setIsLoading(true);
    setActiveLoader("Analyzing query…");
    setError(null);
    setExecuteResult(null);
    setAdvisorResult(null);
    setPrediction(null);
    try {
      // Run EXPLAIN + ML prediction in parallel
      const [expResult, predResult] = await Promise.allSettled([
        explainQuery({ sql: cleanSql }),
        axios.post<Prediction>("/api/cost-predict", { sql: cleanSql }),
      ]);

      if (expResult.status === "fulfilled") {
        setExplainResult(expResult.value);
        setActiveTab("explain");
      } else {
        throw new Error((expResult.reason as Error).message);
      }

      if (predResult.status === "fulfilled") {
        setPrediction(predResult.value.data);
      }
      // Prediction failure is non-fatal — just don't show the badge
    } catch (e: unknown) {
      setError((e as Error).message ?? "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleExecute = async () => {
    const cleanSql = getCleanSql();
    if (!cleanSql) return;
    setIsLoading(true);
    setActiveLoader("Running query…");
    setError(null);
    try {
      const result = await executeQuery({ sql: cleanSql });
      setExecuteResult(result);
      setActiveTab("results");
    } catch (e: unknown) {
      setError((e as Error).message ?? "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAdvise = async () => {
    const cleanSql = getCleanSql();
    if (!cleanSql) return;
    setIsLoading(true);
    setActiveLoader("Running index advisor…");
    setError(null);
    try {
      if (!explainResult) {
        const exp = await explainQuery({ sql: cleanSql });
        setExplainResult(exp);
      }
      const result = await getIndexAdvice({ sql: cleanSql });
      setAdvisorResult(result);
      setActiveTab("advisor");
    } catch (e: unknown) {
      setError((e as Error).message ?? "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  const hasResults = explainResult || executeResult || advisorResult;

  const tabs: { id: Tab; label: string; available: boolean }[] = [
    { id: "explain",  label: "Execution Plan", available: !!explainResult },
    { id: "tree",     label: "Plan Tree",       available: !!(explainResult?.explain_json) },
    { id: "advisor",  label: "Index Advisor",   available: !!advisorResult },
    { id: "results",  label: "Results",         available: !!executeResult },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>
      <Header />

      <main style={{
        flex: 1, overflow: "auto", padding: "20px 24px",
        display: "flex", flexDirection: "column", gap: "16px",
        maxWidth: "1300px", width: "100%", margin: "0 auto",
      }}>

        {/* Editor with injected Advise button */}
        <div style={{ position: "relative" }}>
          <QueryEditor
            sql={sql}
            onChange={setSql}
            onExplain={handleExplain}
            onExecute={handleExecute}
            isLoading={isLoading}
          />
          <div style={{
            position: "absolute", bottom: "12px",
            left: "calc(18px + 148px + 116px + 16px)",
          }}>
            <button
              className="btn btn-ghost"
              onClick={handleAdvise}
              disabled={isLoading || !sql.trim()}
              style={{ color: "var(--warning)", borderColor: "rgba(249,115,22,0.3)", fontSize: "13px" }}
            >
              <Lightbulb size={14} />
              Index Advisor
            </button>
          </div>
        </div>

        {isLoading && (
          <div style={{ display: "flex", alignItems: "center", gap: "10px", color: "var(--text-secondary)" }}>
            <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
            <span style={{ fontSize: "13px" }}>{activeLoader}</span>
          </div>
        )}

        {error && (
          <div style={{
            padding: "12px 16px", background: "rgba(239,68,68,.1)",
            border: "1px solid rgba(239,68,68,.3)", borderRadius: "var(--radius-sm)",
            color: "var(--danger)", fontSize: "13px", fontFamily: "var(--font-mono)",
          }}>
            {error}
          </div>
        )}

        {hasResults && !isLoading && (
          <>
            <div style={{ display: "flex", gap: "4px", borderBottom: "1px solid var(--border)" }}>
              {tabs.filter((t) => t.available).map((tab) => (
                <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
                  padding: "7px 16px", background: "none", border: "none",
                  borderBottom: activeTab === tab.id ? "2px solid var(--accent)" : "2px solid transparent",
                  color: activeTab === tab.id ? "var(--accent)" : "var(--text-secondary)",
                  fontWeight: activeTab === tab.id ? 600 : 400,
                  fontSize: "13px", cursor: "pointer", marginBottom: "-1px", transition: "color 0.15s",
                }}>
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === "explain" && explainResult && (
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                {prediction?.model_available && (
                  <CostPredictorBadge prediction={prediction} />
                )}
                <WarningsPanel warnings={explainResult.warnings} estimatedCost={explainResult.estimated_cost} />
                <ExplainTable rows={explainResult.explain_rows} />
              </div>
            )}

            {activeTab === "tree" && explainResult?.explain_json && (
              <PlanTreeViewer explainJson={explainResult.explain_json} />
            )}

            {activeTab === "advisor" && advisorResult && (
              <IndexAdvisorPanel recommendations={advisorResult.recommendations} summary={advisorResult.summary} />
            )}

            {activeTab === "results" && executeResult && (
              <ResultsTable result={executeResult} />
            )}
          </>
        )}

        {!hasResults && !isLoading && !error && (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", paddingTop: "40px" }}>
            <span style={{ fontSize: "13px" }}>
              Write a SELECT query and click{" "}
              <strong style={{ color: "var(--text-secondary)" }}>Explain Query</strong> to analyze it.
            </span>
          </div>
        )}
      </main>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppInner />
    </QueryClientProvider>
  );
}