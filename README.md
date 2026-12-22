# NetBridge AI
**AI-Powered Network Intelligence, Personal Safety & Smart Travel Companion**

## Quick Start

### Frontend (React + TypeScript + Vite + Tailwind + Framer Motion + Leaflet + Recharts)
```bash
cd frontend
npm install
npm run dev
```

### Backend (FastAPI + SQLAlchemy SQLite/PostgreSQL + AI/ML Pipeline)
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### Run the AI/ML Pipeline Standalone
```bash
python backend/ml/pipeline.py
```

## Architecture Principles
- **Zero GPS**: `navigator.geolocation` is intentionally never called anywhere. Positioning uses approximate cell-tower/network estimates, cached route checkpoints, and user-confirmed landmarks (`frontend/src/services/nativeBridge.ts`).
- **Safety Honesty**: Complete communication blackouts cannot be solved by cloud servers. Emergency SOS alerts use a multi-channel fallback queue and never fabricate delivery confirmations without real recipient/carrier receipts.
- **Data Transparency**: Every metric clearly distinguishes measured demo data, AI-predicted estimates (synthetic demo dataset in `backend/ml/pipeline.py`), native Android APIs (`TelephonyManager`, `SmsManager`, `SubscriptionManager`), and external APIs (FCM, SMS gateways, live routing APIs).

## Structure
- `frontend/src/components/AnimatedWorld.tsx` — Layered parallax hills, mountains, winding road, drifting clouds, flying birds, swaying trees, and continuously walking backpacker.
- `frontend/src/components/NetBuddy.tsx` — Friendly animated travel companion switching to serious safety posture during SOS.
- `frontend/src/components/RouteCoverageMap.tsx` — Leaflet + OpenStreetMap route overlays with offline schematic toggle.
- `frontend/src/pages/` — Complete 26-section long-scrolling Home dashboard plus all 28 dedicated views.
- `backend/main.py` — FastAPI REST + WebSocket API.
- `backend/database.py` — SQLite local offline DB (PostgreSQL-ready via `DATABASE_URL`).
- `backend/ml/pipeline.py` — Synthetic dataset generator, feature extraction, RandomForest/XGBoost (with NumPy Ridge fallback) training, evaluation (Precision, Recall, F1, MAE, RMSE), and operator comparison.
