# Noetrix

**Noetrix** is a multi-agent AI platform that automates the end-to-end **data analytics lifecycle** and **intent-driven AutoML**.

Upload a dataset, let a coordinated team of AI agents clean, analyze, visualize, and report insights—with human-in-the-loop checkpoints—then describe what you want to predict in plain English to automatically frame the ML problem, train candidate models, compare metrics, and tune the best model.

> **Status:** Planning & architecture complete. Phase 1 implementation up next. See [PROJECT_PLAN.md](PROJECT_PLAN.md) for the full requirements list, architecture, and roadmap.

---

## What Noetrix Automates

### 1. 8-Step Data Analytics Pipeline
1. **Data Collection** — Ingest and validate CSV, Excel (`.xlsx`), and JSON datasets.
2. **Data Understanding & Profiling** — Detect schema, types, missingness, duplicates, outliers, ID/leakage flags, and candidate target columns.
3. **Data Cleaning** — Propose a structured cleaning plan with reasoning, pause for user approval, and apply approved transformations with a full audit log.
4. **Exploratory Data Analysis (EDA)** — Compute distributions, correlations, cross-tabs, and grouped summaries.
5. **Statistical Analysis** — Auto-select and run type-appropriate tests (Pearson/Spearman, Chi-square, t-test/Mann-Whitney, ANOVA/Kruskal-Wallis, normality).
6. **Data Visualization** — Build interactive Plotly.js charts for the UI and static PNGs for reports.
7. **Insight Generation** — Synthesize grounded insights strictly linked to computed outputs.
8. **Decision-Making & Reporting** — Generate prioritized recommendations and exportable HTML/Markdown/PDF reports.

### 2. Intent-Driven AutoML
- Ask the user what outcome they want in plain English.
- Classify the task (**Binary/Multiclass Classification**, **Regression**, **Clustering** — expandable to **Time-Series**, **NLP**, and **Deep Learning**).
- Confirm target column, metric, and split strategy before training.
- Build leakage-safe `scikit-learn` pipelines fitted strictly inside cross-validation folds.
- Benchmark candidate models (`scikit-learn`, `XGBoost`, `LightGBM`, `CatBoost`), present a ranked leaderboard with overfitting & runtime diagnostics, and export the best pipeline.
- Support **Optuna** hyperparameter tuning and **SHAP** explainability in Phase 3.

---

## Architecture (9 Agents)

Noetrix separates **routing**, **reasoning**, and **computation**:
- **Orchestrator (LangGraph):** Mostly deterministic state-machine routing, retries, and pause/resume HITL checkpoints (LLM invoked only for freeform user edits/re-runs).
- **Specialist Agents (Gemini):** Plan, select tests/charts, classify ML intent, and interpret verified summaries.
- **Deterministic Tools (Python):** Execute all math, cleaning, plotting, training, and tuning so numbers are never hallucinated.

```mermaid
flowchart TD
    UI["Next.js Frontend (TypeScript + Tailwind + Plotly.js)"] --> API["FastAPI Backend + WebSockets"]
    API --> SUP["Agent 0: Orchestrator (LangGraph)"]

    subgraph ANALYTICS["8-Step Data Analytics"]
        A1["Agent 1: Ingestion & Profiler (Steps 1-2)"]
        A2["Agent 2: Cleaning (Step 3)"]
        A3["Agent 3: EDA & Stats (Steps 4-5)"]
        A4["Agent 4: Visualization (Step 6)"]
        A5["Agent 5: Insight & Reporting (Steps 7-8)"]
    end

    subgraph AUTOML["Intent-Driven AutoML"]
        A6["Agent 6: ML Problem Framing"]
        A7["Agent 7: AutoML Training & Eval"]
        A8["Agent 8: Tuning & Explainability"]
    end

    SUP --> A1 --> A2 --> A3 --> A4 --> A5 --> A6 --> A7 --> A8
    A2 -. "HITL Gate 1: Cleaning Plan" .-> UI
    A6 -. "HITL Gate 2: Task, Target, Metric" .-> UI
    A7 -. "HITL Gate 3: Tuning Budget" .-> UI
```

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js (React + TypeScript), Tailwind CSS, Plotly.js |
| **Backend** | Python 3.11+, FastAPI, Uvicorn, WebSockets |
| **Orchestration** | LangGraph (stateful graph, HITL pause/resume checkpoints) |
| **LLM** | Google Gemini (`langchain-google-genai`, swappable provider factory) |
| **Data & Stats** | `pandas`, `numpy`, `scipy`, `statsmodels`, `pyarrow` |
| **Visualization** | `plotly`, `matplotlib`, `seaborn` |
| **ML & Tuning** | `scikit-learn`, `xgboost`, `lightgbm`, `catboost`, `optuna`, `shap`, `joblib` |
| **Storage** | Parquet / JSON / PNG / Joblib artifact store, SQLite (MVP) → PostgreSQL |

---

## Planned Repository Structure

```text
Noetrix/
├── backend/
│   ├── app/
│   │   ├── api/                 # FastAPI routes & WebSocket progress stream
│   │   ├── core/                # Config, RunState schema, LLM factory, Artifact Store
│   │   ├── orchestrator/        # LangGraph workflow graph & checkpoints
│   │   ├── agents/              # Specialist agents (1-8)
│   │   ├── tools/               # Deterministic analytics & reporting tools
│   │   └── ml_registry/         # Pluggable model registries, Optuna & SHAP
│   ├── tests/                   # Unit & integration tests
│   └── pyproject.toml
├── frontend/                    # Next.js (React + TypeScript + Tailwind + Plotly.js)
├── artifacts/                   # Per-run generated outputs (git-ignored)
├── .env.example
├── PROJECT_PLAN.md
└── README.md
```

---

## Roadmap

- **Phase 1 — 8-Step Analytics MVP:** Upload, profiling, HITL cleaning, EDA, statistical tests, Plotly charts, grounded insights/report, Next.js UI.
- **Phase 2 — Conversational AutoML:** Natural-language intent framing, leakage-safe pipelines, multi-model leaderboard, downloadable `.joblib` model + inference script.
- **Phase 3 — Tuning & Explainability:** Optuna tuning, before/after comparison, SHAP explanations, overfitting/imbalance warnings.
- **Phase 4 — Advanced ML/DL & Scale:** Time-series (`statsmodels`/`prophet`), NLP (`transformers`), Deep Learning (`PyTorch`), sandboxed code execution, SQL connectors, auth.

---

## Configuration (Preview)

Copy `.env.example` to `.env` and fill in your credentials when running locally:

```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
ARTIFACTS_DIR=../artifacts
MAX_UPLOAD_MB=100
CORS_ORIGINS=http://localhost:3000
```
