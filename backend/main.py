"""
main.py
-------
FastAPI application entry point.
Run with:  uvicorn main:app --reload --port 8000
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers.query import router as query_router

app = FastAPI(
    title="MySQL Query Optimizer Advisor",
    description="Interactive execution plan visualizer and automated database tuning system",
    version="1.0.0",
)

# ---------------------------------------------------------------------------
# CORS — allows the React frontend (localhost:5173) to call this API.
# In production you'd lock this down to your actual domain.
# ---------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# ROUTERS
# ---------------------------------------------------------------------------
app.include_router(query_router, prefix="/api", tags=["Query Analysis"])


# ---------------------------------------------------------------------------
# ROOT
# ---------------------------------------------------------------------------
@app.get("/")
def root():
    return {
        "message": "MySQL Query Optimizer Advisor API",
        "docs": "/docs",        # Swagger UI
        "redoc": "/redoc",      # ReDoc
    }