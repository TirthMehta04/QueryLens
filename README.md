# QueryLens — MySQL Query Optimizer Advisor

An interactive execution plan visualizer and automated database tuning system built with FastAPI + React/TypeScript.

---

## What It Does

QueryLens lets you paste any MySQL SELECT query and instantly see:
- How MySQL plans to execute it (EXPLAIN output)
- An interactive visual tree of the execution plan
- Which indexes are used or missing
- Automated performance warnings in plain English
- Concrete `CREATE INDEX` recommendations with before/after cost comparison
- An ML-predicted cost tier (Low / Medium / High / Critical) from a Random Forest model

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python 3.12, FastAPI, mysql-connector-python |
| Frontend | React 18, TypeScript, Vite |
| Editor | Monaco Editor (same engine as VS Code) |
| Database | MySQL 8.0 (Docker) |
| ML | scikit-learn (Random Forest), joblib, numpy |
| HTTP Client | Axios + TanStack React Query |

---

## Project Structure

```
QueryLens/
├── backend/
│   ├── main.py                    # FastAPI app entry point
│   ├── database.py                # MySQL connection pool
│   ├── models.py                  # Pydantic request/response models
│   ├── train_model.py             # Synthetic data generator + RF trainer
│   ├── model.joblib               # Trained model (generated, not committed)
│   ├── routers/
│   │   └── query.py               # All API endpoints
│   └── services/
│       ├── explain_parser.py      # EXPLAIN output parser + warning generator
│       ├── index_advisor.py       # CREATE INDEX recommendation engine
│       ├── ml_features.py         # EXPLAIN → feature vector extractor
│       └── cost_predictor.py      # Model loader + inference
├── frontend/
│   └── src/
│       ├── api/client.ts          # Typed Axios API calls
│       ├── types/index.ts         # TypeScript types
│       ├── components/
│       │   ├── Header.tsx         # Title + live DB health badge
│       │   ├── QueryEditor.tsx    # Monaco SQL editor
│       │   ├── ExplainTable.tsx   # EXPLAIN rows table
│       │   ├── WarningsPanel.tsx  # Performance warnings
│       │   ├── ResultsTable.tsx   # Query results
│       │   ├── PlanTreeViewer.tsx # Interactive SVG plan tree
│       │   ├── IndexAdvisorPanel.tsx  # Index recommendation cards
│       │   └── CostPredictorBadge.tsx # ML prediction badge
│       └── utils/
│           ├── planParser.ts      # EXPLAIN JSON → nodes/edges + tree layout
│           └── nodeStyles.ts      # Node color config
├── docker-compose.yml             # MySQL 8.0 container
├── seed.sql                       # Sample e-commerce schema + ~2000 rows
└── .gitignore
```

---

## Getting Started

### Prerequisites
- Docker Desktop
- Python 3.12
- Node.js 18+

### 1. Environment setup

Create `.env` in the root `QueryLens/` folder:
```
MYSQL_ROOT_PASSWORD=rootpass
MYSQL_DATABASE=optimizer_db
MYSQL_USER=optimizer_user
MYSQL_PASSWORD=optimizer_pass
```

Create `backend/.env`:
```
MYSQL_HOST=localhost
MYSQL_PORT=3307
MYSQL_USER=optimizer_user
MYSQL_PASSWORD=optimizer_pass
MYSQL_DATABASE=optimizer_db
MYSQL_ROOT_PASSWORD=rootpass
```

### 2. Start MySQL

```bash
docker-compose up -d
docker-compose ps   # wait until status shows "healthy"
```

### 3. Install backend dependencies and train the model

```bash
cd backend
pip install -r requirements.txt
py -3.12 train_model.py   # trains Random Forest, saves model.joblib (~15s)
```

Training output:
```
R²   : 0.9425
CV R²: 0.9420 ± 0.0041
✅  Model saved to backend/model.joblib
```

### 4. Start the backend

```bash
py -3.12 -m uvicorn main:app --reload --port 8000
```

API runs at `http://localhost:8000` · Swagger UI at `http://localhost:8000/docs`

### 5. Start the frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend runs at `http://localhost:5173`

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | DB connectivity check + MySQL version |
| POST | `/api/explain` | EXPLAIN a query — returns plan, warnings, cost |
| POST | `/api/execute` | Run a SELECT — returns rows (capped at 500) |
| POST | `/api/index-advisor` | Analyse plan and return CREATE INDEX recommendations |
| POST | `/api/cost-predict` | Extract ML features and predict cost tier |

---

## Sample Queries to Test

```sql
-- Full table scan (no index on country) — triggers Full Scan warning
SELECT * FROM customers WHERE country = 'USA';

-- Filesort warning (no index on ordered_at)
SELECT * FROM orders ORDER BY ordered_at DESC;

-- Temporary table warning (GROUP BY on unindexed column)
SELECT customer_id, COUNT(*) FROM orders GROUP BY customer_id;

-- Multi-table JOIN — shows nested loop in plan tree
SELECT c.name, COUNT(o.id) as order_count
FROM customers c
LEFT JOIN orders o ON c.id = o.customer_id
GROUP BY c.id
ORDER BY order_count DESC;

-- Full scan + filesort + ML High tier prediction
SELECT * FROM orders o
JOIN customers c ON o.customer_id = c.id
WHERE o.status = 'delivered'
ORDER BY o.ordered_at DESC;

-- Good query — uses PRIMARY key, Low tier
SELECT * FROM customers WHERE id = 5;
```

---

## ML Model Details

The cost predictor uses a **Random Forest Regressor** trained on 8,000 synthetically generated query execution profiles.

**Feature vector (12 features):**

| Feature | Description |
|---|---|
| `num_tables` | Number of tables in the plan |
| `has_full_scan` | Full table scan present (ALL) |
| `has_index_scan` | Full index scan present |
| `has_range` | Range scan present |
| `has_ref` | Ref/eq_ref/const lookup present |
| `num_no_key` | Steps with no index used |
| `total_est_rows` | Sum of estimated rows across all tables |
| `max_est_rows` | Max estimated rows in any single table |
| `has_filesort` | ORDER BY requires filesort |
| `has_temporary` | GROUP BY requires temporary table |
| `num_joins` | Number of JOIN operations |
| `avg_filtered` | Average filtered % across steps |

**Training metrics:**
- MAE: 0.7959
- R²: 0.9425
- CV R² (5-fold): 0.9420 ± 0.0041

**Cost tiers:** Low (< 2.0) · Medium (2–6) · High (6–15) · Critical (> 15)

The model predicts cost **at scale** — trained on row distributions up to 500k rows — so predictions will be higher than MySQL's estimate on small seed data. This is intentional: it surfaces queries that would become expensive as data grows.

---

## Roadmap

- [x] **Phase 1** — FastAPI backend: MySQL connection pool, EXPLAIN parser, performance warnings
- [x] **Phase 2** — React frontend: Monaco editor, EXPLAIN table, warnings panel, results table
- [x] **Phase 3** — Execution plan tree visualizer: interactive SVG node graph, pan/zoom, hover tooltips
- [x] **Phase 4** — Index advisor: INFORMATION_SCHEMA analysis, CREATE INDEX recommendations, before/after cost comparison
- [x] **Phase 5** — ML cost predictor: Random Forest trained on synthetic plans, cost tier badge, 90% confidence interval, feature breakdown

---

## Notes

- Only `SELECT`, `EXPLAIN`, `SHOW`, and `DESCRIBE` are permitted. All write operations are blocked.
- Result sets are capped at 500 rows to protect the frontend from large datasets.
- The seed database mimics a simple e-commerce schema: `customers`, `products`, `orders`.
- `model.joblib` is generated locally and excluded from version control.