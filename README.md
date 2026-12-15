# PulseCSV — AI-Powered CSV Data Analysis & Quality Workbench

PulseCSV is a local-first, responsive **CSV Data Analysis and Quality Workbench** built with React, TypeScript, Tailwind CSS, Recharts, and Web Workers. Upload or paste any CSV file to inspect rows, map columns to analytical roles, audit and clean data quality issues non-destructively, explore interactive dashboards, ask natural-language questions backed by deterministic calculations, and export filtered results.

The architecture separates platform storage and file I/O behind clean TypeScript adapter interfaces (`StorageAdapter` and `FileIOAdapter`) and runs CSV parsing locally in an inlined Web Worker, keeping the codebase ready for future Tauri macOS desktop packaging without requiring a backend or user authentication.

---

## Main Features

- **Resilient CSV Import & Preview**
  - Drag-and-drop file upload or raw CSV text paste with delimiter auto-detection (`,`, `;`, `\t`, `|`) and header-row toggle.
  - Non-blocking inlined Web Worker parsing (`PapaParse`) with automatic encoding handling for UTF-8, UTF-8 BOM, UTF-16 LE/BE BOMs, and Windows-1252 fallback.
  - Immediate 8-row parsed preview before mapping.
- **Smart Column Inference & Field Mapping**
  - Automatic detection of `date`, `currency`, `percent`, `number`, `category`, and `text` columns while guarding ID-like fields (`order_id`, `sku`, `zip`) from accidental metric summation.
  - Two-sided mapping editor to customize roles (`Date`, `Category`, `Metric`, `Label / ID`, `Ignore`), display labels, numeric formats, default aggregations (`sum`, `avg`, `min`, `max`, `count`), and table visibility.
- **Data Quality Scanner & Non-Destructive Cleaning**
  - Detects missing values, exact duplicate records, invalid calendar dates (e.g., `2026-02-30`), invalid numeric tokens, inconsistent mixed types, statistical outliers (`1.5 × IQR`), and empty columns.
  - Computes a 0–100 Dataset Health Score with severity ratings, affected record counts, and suggested fixes.
  - Before/after diff preview before applying fixes, preserving `originalRows` with step-by-step **Undo** and **Revert Original** persisted in IndexedDB.
- **Interactive Analytics Dashboard & Automated Insights**
  - Dynamic KPI cards synced to filters and custom KPI preferences.
  - **Automated Insights** strip surfacing verified category leaders/laggards, period-over-period changes, z-score period anomalies, and Pearson correlations.
  - **AI Dashboard Generator ("Suggest Dashboard")** scoring schema coverage and variance to recommend KPIs and visualizations that users can accept, reject, or customize.
  - Interactive **Line/Area** (daily/weekly/monthly), **Donut**, and **Bar** charts with per-chart metric/dimension controls and click-to-filter cross-filtering.
- **Hybrid AI Data Analyst**
  - Toggleable right-side **AI Analyst** drawer with query scope toggle (**Active View** vs **Full CSV**) and dynamic dataset-specific **Suggested Questions**.
  - **Deterministic accuracy**: all numbers, rankings, trends, correlations, and outliers are computed in TypeScript (`aiQueryPlanner.ts`), never hallucinated by an LLM; generated chart specs are validated against the active schema before rendering and can be pinned to the dashboard.
  - Supports three modes: **Local Deterministic Engine** (default, 0 setup, offline), **Ollama** (`127.0.0.1:11434`, schema-only), and an **Optional Local `.env` Node Proxy** (`server/ai-proxy.mjs`, schema-only).
- **Search, Filtering, Table Explorer & Export**
  - Global search, multi-select category popovers, date-range and numeric min/max filters, type-aware column sorting, pagination (`10`/`25`/`50`/`100`), column visibility toggles, row detail inspector, Light/Dark themes, and UTF-8 BOM CSV export of filtered records.

---

## Screenshots

### Dashboard Overview & Automated Insights (Dark Mode)
![PulseCSV Dashboard Overview](docs/screenshots/dashboard-overview.png)

### Stepped CSV Import & Data Preview
![PulseCSV CSV Import and Preview](docs/screenshots/csv-import-preview.png)

### Interactive Column Field Mapping (Light Mode)
![PulseCSV Column Field Mapping](docs/screenshots/field-mapping.png)

---

## Technology Stack

- **Frontend:** React 18, TypeScript 5.7, Vite 6
- **Styling & UI Primitives:** Tailwind CSS v4 (`@tailwindcss/vite`), Radix UI (`Dialog`, `Popover`, `Select`, `Tabs`, `Checkbox`, `Tooltip`), Lucide React
- **Charts:** Recharts
- **CSV & Local Persistence:** PapaParse (inlined Web Worker), `idb` (IndexedDB)
- **Testing:** Vitest
- **Optional Local AI Proxy:** Node.js `http` server (`server/ai-proxy.mjs`) using native `fetch`

---

## Architecture Overview

```text
pulsecsv/
├── server/
│   └── ai-proxy.mjs                 # Optional localhost-only proxy reading API keys from .env
├── src/
│   ├── adapters/                    # Desktop-ready persistence & file I/O boundary
│   │   ├── types.ts                 # StorageAdapter & FileIOAdapter interfaces
│   │   ├── webStorageAdapter.ts     # IndexedDB persistence (cursor-based summaries)
│   │   └── webFileIOAdapter.ts      # Browser CSV download (UTF-8 BOM)
│   ├── engine/                      # Pure, React-free deterministic analytics engine
│   │   ├── csvInference.ts          # Type/role inference & strict calendar date validation
│   │   ├── queryEngine.ts           # Filtering, sorting, KPIs, chart aggregations, CSV export
│   │   ├── dataQuality.ts           # 7-category quality scanner & 0-100 health score
│   │   ├── dataCleaner.ts           # Diff preview, apply, step Undo, Revert to Original
│   │   ├── analyticsInsights.ts     # Automated insights, suggested questions, dashboard blueprint
│   │   └── aiQueryPlanner.ts        # NL-to-QueryPlan parser, validator, deterministic executor
│   ├── workers/
│   │   ├── csvParseCore.ts          # Shared UTF-8/UTF-16/Windows-1252 decoder & PapaParse core
│   │   └── csvParser.worker.ts      # Inlined Vite Web Worker (?worker&inline)
│   ├── services/
│   │   ├── csvImportService.ts      # Worker orchestration + transport fallback
│   │   └── aiAdapter.ts             # Hybrid AI adapter (Local Engine / Ollama / Local Proxy)
│   ├── hooks/
│   │   ├── useDashboardStore.ts     # State orchestration for datasets, filters, cleaning & pins
│   │   └── useTheme.ts              # Light/Dark theme persistence
│   └── components/                  # Modular UI views (layout, import, dashboard, quality, table, ai)
└── .env.example                     # Optional environment variables for server/ai-proxy.mjs
```

### Key Architectural Decisions
- **Deterministic Calculation Guarantee:** Even when Ollama or the optional Node proxy is enabled, external models only receive schema metadata (column keys, labels, roles, formats, unique counts)—never raw CSV rows—and only generate structured `AiQueryPlan` JSON validated and executed locally in TypeScript.
- **Tauri-Ready Boundaries:** All persistence (`StorageAdapter`) and CSV exports (`FileIOAdapter`) are isolated in `src/adapters/`, and the worker is bundled inline (`?worker&inline`) so static assets work cleanly in desktop WebViews.

---

## Installation

### Prerequisites
- **Node.js** `>= 20` (tested on Node `24.18.0`) and **npm** `>= 10`

### Steps

```bash
git clone <your-repository-url>
cd csv-data-dashboard
npm install
```

---

## Local Development

Start the Vite development server:

```bash
npm run dev
```

Run the unit test suite (`Vitest`):

```bash
npm test
```

Typecheck and create a production build:

```bash
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

### Optional AI Modes
By default, PulseCSV uses the **Built-in Local Deterministic Engine** with zero configuration or external API calls.

1. **Local Ollama (optional):**
   - Start Ollama locally (`http://127.0.0.1:11434`, e.g., `ollama run llama3.2`).
   - Open the **AI Analyst** drawer -> **Settings** -> select **Ollama (Localhost LLM)**.
2. **Optional Local `.env` Proxy (Gemini / OpenAI):**
   - Copy `.env.example` to `.env` and set your API key.
   - Start the local proxy in a separate terminal:
     ```bash
     npm run dev:ai
     ```
   - Open the **AI Analyst** drawer -> **Settings** -> select **Optional Local .env Proxy**.

---

## Environment Variable Requirements

No environment variables are required to run PulseCSV in its default local-first mode or with Ollama.

If you choose to run the optional `server/ai-proxy.mjs` helper (`npm run dev:ai`), configure `.env` from `.env.example`:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `AI_PROXY_PORT` | No | `8787` | Local port for `server/ai-proxy.mjs` (`127.0.0.1`) |
| `GEMINI_API_KEY` | Optional | — | Google Gemini API key (server-side only; checked first) |
| `GEMINI_MODEL` | No | `gemini-2.0-flash` | Gemini model ID used by the proxy |
| `OPENAI_API_KEY` | Optional | — | OpenAI API key (server-side only; used if `GEMINI_API_KEY` is unset) |
| `OPENAI_MODEL` | No | `gpt-4o-mini` | OpenAI model ID used by the proxy |

---

## Deployment

PulseCSV is configured for **Vercel** (Hobby free tier) via `vercel.json`:
- **Frontend:** Static Vite SPA build (`npm run build` -> `dist/`)
- **Serverless AI Backend:** `api/ai/plan.js` and `api/health.js` run on Vercel Node.js Functions (Fluid Compute), keeping `GEMINI_API_KEY` / `OPENAI_API_KEY` strictly server-side in Vercel Environment Variables.

```bash
npm run build
```

Deploy directly by connecting the GitHub repository in Vercel (framework `Vite`, build command `npm run build`, output directory `dist`). Optionally add `GEMINI_API_KEY` or `OPENAI_API_KEY` as a Sensitive/Secret Environment Variable in Vercel Project Settings -> Environment Variables. Without any external key configured, PulseCSV runs fully free using the **Local Deterministic Engine**.

---

## Known Limitations

- **Client Memory & IndexedDB Quotas:** All rows for the active dataset live in browser memory and IndexedDB. Files up to ~50k–100k rows run smoothly on typical machines, while very large CSVs (100 MB+) can hit browser memory or IndexedDB storage limits.
- **Ambiguous Slash Dates (`MM/DD/YYYY` vs `DD/MM/YYYY`):** When both day and month are `<= 12` (e.g., `03/04/2026`), `parseDateTimestamp` prioritizes `MM/DD/YYYY` unless the first segment exceeds `12`.
- **Deterministic Planner Vocabulary:** Without Ollama or the optional proxy enabled, the built-in query planner uses keyword/schema matching and supports rankings, aggregations, trends, anomalies, and correlations, rather than arbitrary multi-clause conversational phrasing.
- **Bundle Size:** The `vendor-charts` bundle (`Recharts`) exceeds Vite's default 500 kB chunk warning threshold (~579 kB minified / ~163 kB gzipped).
- **No Cloud Sync:** Datasets, mappings, cleaning history, and pinned charts are stored locally in the browser's IndexedDB and are not synced across devices.
