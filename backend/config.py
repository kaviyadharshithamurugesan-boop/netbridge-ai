"""Environment-based configuration loader for NetBridge AI backend."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(BACKEND_DIR / ".env")


def _resolve_database_url() -> str:
    raw = os.getenv("DATABASE_URL", "sqlite:///./netbridge_local.db").strip()
    # Normalize relative SQLite path against backend/ directory so starting uvicorn
    # from any working directory always opens the exact same SQLite file!
    if raw.startswith("sqlite:///./"):
        rel = raw[len("sqlite:///./") :]
        abs_path = (BACKEND_DIR / rel).resolve()
        return f"sqlite:///{abs_path.as_posix()}"
    # Normalize managed PostgreSQL URLs (Render / Heroku / Supabase / Neon) for SQLAlchemy 2.x + psycopg2
    if raw.startswith("postgres://"):
        return "postgresql+psycopg2://" + raw[len("postgres://") :]
    if raw.startswith("postgresql://"):
        return "postgresql+psycopg2://" + raw[len("postgresql://") :]
    return raw


DATABASE_URL: str = _resolve_database_url()
JWT_SECRET: str = os.getenv("JWT_SECRET", "nb-ai-local-dev-fallback-secret-change-me")
JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
JWT_EXPIRE_MINUTES: int = int(os.getenv("JWT_EXPIRE_MINUTES", "1440"))
CORS_ORIGINS: list[str] = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if o.strip()
]
SEED_DEMO_DATA: bool = os.getenv("SEED_DEMO_DATA", "true").lower() in ("1", "true", "yes")
DEMO_USER_EMAIL: str = os.getenv("DEMO_USER_EMAIL", "kaviya.explorer@netbridge.demo").lower()
DEMO_USER_PASSWORD: str = os.getenv("DEMO_USER_PASSWORD", "NetBridge@Demo2026")
SUPABASE_URL: str = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_JWT_AUDIENCE: str = os.getenv("SUPABASE_JWT_AUDIENCE", "authenticated").strip()

# OpenRouteService / HeiGIT (free API key — backend-only, NEVER expose in frontend VITE_* vars!)
OPENROUTESERVICE_API_KEY: str = os.getenv("OPENROUTESERVICE_API_KEY", "").strip()
OPENROUTESERVICE_BASE_URL: str = os.getenv(
    "OPENROUTESERVICE_BASE_URL", "https://api.heigit.org/openrouteservice"
).strip().rstrip("/")
OPENROUTESERVICE_GEOCODE_BASE_URL: str = os.getenv(
    "OPENROUTESERVICE_GEOCODE_BASE_URL", "https://api.heigit.org/pelias/v1"
).strip().rstrip("/")
# Optional: free OpenCelliD key for real nearest cell-tower distances per operator (backend-only)
OPENCELLID_API_KEY: str = os.getenv("OPENCELLID_API_KEY", "").strip()
