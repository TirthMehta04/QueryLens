import axios from "axios";
import type {
  QueryRequest,
  ExplainResponse,
  ExecuteResponse,
  IndexAdvisorResponse,
  HealthResponse,
} from "../types";

// Points to the FastAPI backend. Vite will proxy this in dev (configured in vite.config.ts)
const api = axios.create({
  baseURL: "/api",
  headers: { "Content-Type": "application/json" },
  timeout: 30_000,
});

// ── Interceptor: unwrap axios errors into readable messages ──────────────────
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const detail = err.response?.data?.detail;
    if (detail) err.message = typeof detail === "string" ? detail : JSON.stringify(detail);
    return Promise.reject(err);
  }
);

// ── Typed API calls ──────────────────────────────────────────────────────────

export async function checkHealth(): Promise<HealthResponse> {
  const res = await api.get<HealthResponse>("/health");
  return res.data;
}

export async function explainQuery(req: QueryRequest): Promise<ExplainResponse> {
  const res = await api.post<ExplainResponse>("/explain", req);
  return res.data;
}

export async function executeQuery(req: QueryRequest): Promise<ExecuteResponse> {
  const res = await api.post<ExecuteResponse>("/execute", req);
  return res.data;
}

export async function getIndexAdvice(req: QueryRequest): Promise<IndexAdvisorResponse> {
  const res = await api.post<IndexAdvisorResponse>("/index-advisor", req);
  return res.data;
}