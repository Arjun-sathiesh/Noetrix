# Noetrix — Project Requirements & Final Implementation Plan

## 1. Vision & Problem Statement
**Noetrix** is a multi-agent AI platform that automates the full lifecycle from **raw dataset upload** to **actionable analytics** and **intent-driven AutoML**:
1. **8-Step Automated Data Analytics:** Data Collection → Understanding & Profiling → Cleaning → EDA → Statistical Analysis → Visualization → Insight Generation → Decision-Making & Reporting.
2. **Conversational AutoML:** After analytics, the user describes their desired outcome in plain English. The system classifies the ML task (classification, regression, clustering — expandable to time-series, NLP, and deep learning), trains and evaluates candidate models from a pluggable registry, recommends the best model, and supports hyperparameter tuning and explainability.

---

## 2. Core Design Principles
1. **LLM for thinking, Python for math, Graph for routing:**
   - **Orchestrator (LangGraph):** Mostly deterministic state-machine routing (LLM only for freeform user requests like *"redo cleaning with median"*).
   - **Specialist Agents (LLM):** Reason over compact summaries, propose plans, choose tests/charts, classify ML intent, and interpret results.
   - **Tools (Pure Python):** Execute all profiling, cleaning, statistics, charting, training, and tuning deterministically so numbers are never hallucinated.
2. **No raw data in prompts:** Agents pass a compact `RunState` containing schema summaries, highlights, and file pointers to a shared **Artifact Store** (Parquet, JSON, PNG, Joblib).
3. **Anti-leakage separation:** `clean_analytics.parquet` powers EDA/visuals. For ML, imputers, encoders, and scalers are fit **strictly inside cross-validation folds** using a `scikit-learn` `Pipeline` / `ColumnTransformer`.
4. **Human-in-the-Loop (HITL) checkpoints:** Lightweight pause/resume approval gates prevent destructive silent assumptions:
   - **Gate 1:** Proposed Cleaning Plan (before mutating data)
   - **Gate 2:** ML Task, Target Column, Metric & Split Strategy (before training)
   - **Gate 3:** Model Selection & Hyperparameter Tuning Budget
5. **Pluggable Model Registry:** Start with `scikit-learn` + `xgboost` + `lightgbm` + `catboost` for tabular data; add `PyTorch`, `statsmodels`/`prophet`, or `transformers` later as registry plugins without rewriting agents.

---

## 3. Requirements Summary

### Functional Requirements
| ID | Area | Requirement |
|---|---|---|
| **FR-1** | Collection | Upload CSV, Excel (`.xlsx`), or JSON; validate integrity/size; store immutable `raw.parquet` per `run_id`. |
| **FR-2** | Profiling | Infer column types, missingness, cardinality, duplicates, skew, anomalies, ID/leakage flags, and candidate targets. |
| **FR-3** | Cleaning | Propose structured cleaning plan with reasoning; pause for HITL approval/override; emit `clean_analytics.parquet` + audit log. |
| **FR-4** | EDA | Univariate distributions, bivariate correlations, cross-tabs, grouped stats, and outlier summaries. |
| **FR-5** | Statistics | Auto-select & run type-appropriate tests (Pearson/Spearman, Chi-square, t-test/Mann-Whitney, ANOVA/Kruskal-Wallis, normality) with p-values & effect sizes. |
| **FR-6** | Visualization | Generate interactive Plotly JSON (UI) and static PNGs (reports); enforce readability rules (Top-N grouping, proper chart types). |
| **FR-7** | Insights | Produce grounded insights referencing verified JSON artifacts; highlight drivers, anomalies, and caveats. |
| **FR-8** | Reporting | Generate prioritized recommendations and export a cohesive HTML/Markdown/PDF report. |
| **FR-9** | Intent Capture | Parse plain-English ML goals into task type, target column, candidate features, and leakage exclusions. |
| **FR-10** | Framing Gate | Confirm task, target, metric (e.g., F1/ROC-AUC, RMSE/R²), and split strategy via HITL Gate 2. |
| **FR-11** | ML Preprocessing | Build leakage-safe `ColumnTransformer` + `Pipeline` fit strictly on training folds. |
| **FR-12** | Multi-Model Zoo | Train baseline-to-strong models per task (sklearn + XGBoost/LightGBM/CatBoost) with row/time budgets. |
| **FR-13** | Leaderboard | Cross-validated & holdout metrics, train/val overfitting gap, runtime, confusion matrix/residuals, and plain-English recommendation. |
| **FR-14** | Tuning | Optuna hyperparameter tuning on top-N models with before/after delta *(Phase 3)*. |
| **FR-15** | Explainability & Export | Feature importance + SHAP plots, downloadable `.joblib` pipeline, metrics JSON, and inference script. |

### Non-Functional Requirements
- **Grounding:** Verify every numeric claim in reports against computed artifacts.
- **Security:** Use pre-built typed tools in Phases 1–2; if freeform code generation is added later, isolate execution in a restricted Docker sandbox.
- **Async Execution:** Run heavy profiling, training, and tuning as background jobs with live progress updates.
- **Reproducibility:** Persist random seeds, dataset hashes, cleaning logs, split configs, and library versions per `run_id`.
- **Observability:** Track agent transitions, tool calls, runtimes, errors, and token usage in `trace.json`.
- **Scale Target (v1):** Up to ~50–100 MB / 100k–250k tabular rows smoothly on a single machine using Parquet and row-threshold guards for $O(n^2)$ models.

---

## 4. Final Multi-Agent Architecture (9 Agents)

**1 Orchestrator + 5 Analytics Agents + 3 AutoML Agents:**

```mermaid
flowchart TD
    UI["Frontend UI (Next.js + React + TypeScript)"] --> API["FastAPI Backend + Progress Stream"]
    API --> SUP["Agent 0: Orchestrator / Supervisor (LangGraph)"]

    subgraph ANALYTICS["8-Step Data Analytics Pipeline"]
        A1["Agent 1: Ingestion & Profiler (Steps 1-2)"]
        A2["Agent 2: Cleaning Agent (Step 3)"]
        A3["Agent 3: EDA & Stats Agent (Steps 4-5)"]
        A4["Agent 4: Visualization Agent (Step 6)"]
        A5["Agent 5: Insight & Reporting Agent (Steps 7-8)"]
    end

    subgraph AUTOML["Intent-Driven AutoML Pipeline"]
        A6["Agent 6: ML Problem Framing Agent"]
        A7["Agent 7: AutoML Training & Eval Agent"]
        A8["Agent 8: Tuning & Explainability Agent"]
    end

    SUP --> A1
    A1 --> A2
    A2 -. "HITL Gate 1" .-> UI
    A2 --> A3
    A3 --> A4
    A4 --> A5
    A5 --> A6
    A6 -. "HITL Gate 2" .-> UI
    A6 --> A7
    A7 -. "HITL Gate 3" .-> UI
    A7 --> A8

    ANALYTICS --> TOOLS["Deterministic Analytics Tools (pandas, scipy, plotly)"]
    AUTOML --> REG["Pluggable ML Registry (sklearn, xgb, lgbm, catboost, optuna, shap)"]
    TOOLS --> STORE["Artifact Store (Parquet / JSON / PNG / Joblib)"]
    REG --> STORE
    SUP <--> DB["Checkpoint DB (SQLite -> PostgreSQL)"]
```

| # | Agent | Stages | LLM Responsibility | Key Tools / Outputs |
|---|---|---|---|---|
| **0** | **Orchestrator** | Control | Deterministic routing; LLM only for freeform user re-runs/edits | State graph, checkpoints, retries, `trace.json` |
| **1** | **Ingestion & Profiler** | Steps 1–2 | Interpret schema anomalies, flag ID/leakage & target candidates | `raw.parquet`, `profile.json` |
| **2** | **Cleaning** | Step 3 | Design per-column cleaning plan + rationale | `clean_analytics.parquet`, `cleaning_log.json` |
| **3** | **EDA & Stats** | Steps 4–5 | Choose variable pairs & appropriate statistical tests; interpret | `eda.json`, `stats_tests.json` |
| **4** | **Visualization** | Step 6 | Select informative, readable charts; write titles & captions | `charts/*.json`, `charts/*.png` |
| **5** | **Insight & Reporting** | Steps 7–8 | Synthesize grounded insights & prioritized recommendations | `insights.json`, `report.html` / `report.md` |
| **6** | **ML Problem Framing** | AutoML Entry | Classify task from user intent; pick target, metric, split | `ml_spec.json` |
| **7** | **AutoML Training & Eval** | Model Zoo | Select candidate models under budget; interpret leaderboard | `leaderboard.json`, `models/*.joblib`, `eval_plots/*.json` |
| **8** | **Tuning & Explainability** | Post-Train | Propose Optuna search space; explain SHAP & overfitting | `tuned_model.joblib`, `shap/*.png`, `predict.py` |

---

## 5. Recommended Tech Stack
- **Language:** Python 3.11+
- **Orchestration:** `langgraph` (stateful graph, conditional routing, built-in HITL pause/resume)
- **LLM Provider:** **Google Gemini** (`langchain-google-genai`, default `gemini-2.5-flash`) behind a provider-agnostic factory so OpenAI, Anthropic, or Ollama can be swapped via config
- **Data & Stats:** `pandas`, `numpy`, `scipy`, `statsmodels`, `pyarrow` (Parquet)
- **Visualization:** `plotly` (interactive JSON) + `matplotlib` / `seaborn` (static PNG)
- **ML & Tuning:** `scikit-learn`, `xgboost`, `lightgbm`, `catboost`, `optuna`, `shap`, `joblib`
- **Backend API:** `fastapi` + `uvicorn` + background tasks (later Celery/RQ + Redis)
- **Storage:** SQLite (MVP) → PostgreSQL for run metadata & checkpoints; local `artifacts/{run_id}/` → S3/MinIO
- **Frontend:** **Next.js (React + TypeScript) + Tailwind CSS + Plotly.js** communicating with FastAPI via REST + WebSockets for live agent progress and HITL approval gates

---

## 6. Proposed Repository Structure
```text
Noetrix/
├── backend/
│   ├── app/
│   │   ├── api/                 # FastAPI routes & WebSocket progress stream
│   │   ├── core/                # Config, RunState schema, LLM factory, Artifact Store
│   │   ├── orchestrator/        # LangGraph workflow graph, checkpoints, routing
│   │   ├── agents/              # Agent 1–8 definitions & structured prompts
│   │   ├── tools/               # Deterministic Python tools (profiling, cleaning, eda, stats, viz, report)
│   │   └── ml_registry/         # Pluggable model registries
│   │       ├── base.py
│   │       ├── classification.py
│   │       ├── regression.py
│   │       ├── clustering.py
│   │       ├── tuning.py        # Optuna wrapper
│   │       └── explain.py       # SHAP & permutation importance
│   ├── tests/                   # Unit & integration tests + sample messy CSVs
│   └── pyproject.toml
├── frontend/                    # Next.js (React + TypeScript + Tailwind + Plotly.js)
│   ├── src/
│   │   ├── app/                 # Pages: upload, run workspace, report, AutoML studio
│   │   ├── components/          # Step tracker, HITL approval cards, Plotly charts, leaderboard
│   │   └── lib/                 # API client & WebSocket hooks
│   └── package.json
├── artifacts/                   # Git-ignored per-run artifact outputs
├── .env.example
└── PROJECT_PLAN.md
```

---

## 7. Phased Roadmap

### Phase 1 — 8-Step Analytics MVP (Weeks 1–3)
- Scaffold repo, `RunState`, `ArtifactStore`, SQLite checkpointing, and provider-agnostic LLM config.
- Implement deterministic tools for Ingestion, Profiling, Cleaning, EDA, Stats, Visualization, and Reporting.
- Wire Agents 0–5 in LangGraph with **HITL Gate 1** (cleaning approval).
- Build the Next.js UI + FastAPI endpoints/WebSocket stream to upload CSV/Excel, review/approve cleaning, inspect interactive Plotly.js charts, and download the HTML/Markdown report.
- **Exit Criteria:** 3–5 messy real-world datasets run end-to-end with zero hallucinated metrics and reproducible outputs.

### Phase 2 — Conversational AutoML (Weeks 4–6)
- Implement `ml_registry` for **Binary/Multiclass Classification**, **Regression**, and **Clustering** (`sklearn` + `XGBoost` + `LightGBM` + `CatBoost`).
- Wire Agents 6–7 with **HITL Gate 2** (confirm task, target, metric, split).
- Build leakage-safe CV training, row/time guards, leaderboard UI, confusion matrix/residual plots, and `.joblib` + `predict.py` export.
- **Exit Criteria:** Raw dataset → analytics report → plain-English goal → ranked leaderboard → working exported model.

### Phase 3 — Hyperparameter Tuning & Explainability (Weeks 7–8)
- Add Agent 8 with Optuna tuning, before/after comparison, **HITL Gate 3** (model selection & tuning budget).
- Add SHAP global/local plots, permutation importance, overfitting/imbalance warnings, and optional ensembling/stacking.

### Phase 4 — Advanced ML/DL & Production (Week 9+)
- Add registry plugins for **Time-Series** (`statsmodels`/`prophet`), **NLP** (`transformers`), and **Deep Learning** (`PyTorch`).
- Add Docker-sandboxed execution for optional freeform Python code generation.
- Add multi-table joins, SQL connectors, user authentication, and persistent project history.

---

## 8. Key Risks & Mitigations
| Risk | Mitigation |
|---|---|
| LLM hallucinates stats or insights | Deterministic tools compute everything; lightweight verifier checks numbers in reports against artifacts. |
| Data leakage inflates ML scores | Strict separation of analytics cleaning vs. CV-fitted sklearn `Pipeline`s. |
| Slow training on large datasets | Row-threshold guards for SVM/KNN, per-model timeouts, background jobs, sampling warnings. |
| Destructive auto-cleaning | Mandatory HITL Gate 1 approval + immutable `raw.parquet` backup. |
| Context window overflow | Compact `RunState` summaries + disk-backed artifact store; never dump full CSVs into prompts. |

---

## 9. First Concrete Milestone (Start Here)
1. Initialize monorepo structure (`backend/` with `pyproject.toml`, `frontend/` with Next.js + TypeScript + Tailwind, and `.env.example`).
2. Implement `backend/app/core/state.py`, `artifacts.py`, and `llm.py`.
3. Build deterministic `tools/profiling.py` and `tools/cleaning.py` with unit tests on a sample messy CSV.
4. Wire Agent 1 (Profiler) + Agent 2 (Cleaning) into the first LangGraph slice with HITL Gate 1 and expose via FastAPI.
