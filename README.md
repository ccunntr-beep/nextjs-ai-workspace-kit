# Next.js AI Workspace Kit

> **Live Demo (Zero Setup · Interactive 4-Stage DAG):** https://ccunntr-beep.github.io/nextjs-ai-workspace-kit/
> Try three real business automation scenarios (supplier quote audit, ticket triage & KB reply draft, 30-day AI rollout scoping) with live step execution, contract JSON inspection, and cost telemetry right in your browser.

![AI Workflow Workspace Live Demo](docs/preview.png)

---

A production-structured **Next.js App Router + React + TypeScript + Tailwind CSS** starter for building streaming AI agent workspaces with deterministic DAG step inspection, typed Server-Sent Events (SSE), optimistic run controls, and live telemetry.

Designed as a clean, zero-bloat foundation you can run immediately with zero API keys—and wire directly to any OpenAI-compatible or custom LLM backend when ready for production.

---

## Architecture

```mermaid
flowchart LR
  UI["WorkspaceShell\n(useReducer + AbortController)"]
  Inspector["WorkflowInspector\n(4-Stage DAG + JSON I/O)"]
  Console["StreamConsole\n(Live Output · SSE Log · Run JSON)"]
  Route["POST /api/workflows/stream\n(Next.js Route Handler · ReadableStream)"]
  Provider["runWorkflowStream\n(Plan → Tool → Schema → Synthesis)"]
  Upstream["Upstream LLM Hook\n(OpenAI-Compatible or Simulated)"]

  UI -->|"POST JSON + AbortSignal"| Route
  Route --> Provider
  Provider --> Upstream
  Upstream -->|"Typed SSE Frames"| Route
  Route -->|"text/event-stream"| UI
  UI --> Inspector
  UI --> Console
```

### Key Features

- **Real SSE Route Handler (`src/app/api/workflows/stream/route.ts`)**: Streams standards-compliant Server-Sent Events (`run_start`, `step_start`, `token`, `step_complete`, `step_error`, `done`, `error`) via Web `ReadableStream` with clean `AbortSignal` teardown.
- **Typed Workflow State Machine (`src/lib/workflow.ts`)**: Pure, unit-tested DAG reducer (`plan → tool_call → schema_check → synthesis`), incremental SSE chunk parser resilient to split TCP frames, token & USD cost estimator, and versioned JSON run export.
- **Minimalist Linear/Vercel-Inspired Workspace UI**:
  - Optimistic **Run Workflow** and mid-flight **Stop Stream** cancellation controls (`⌘/Ctrl + Enter` shortcut).
  - Three built-in engineering prompt templates (*Incident Root-Cause Triage*, *PR Architecture & Security Review*, *RAG Pipeline Quality Audit*).
  - Clickable DAG timeline cards with structured **Input Context** and **Structured Output** JSON node inspection.
  - Multi-tab **Stream Console** (*Live Output*, *SSE Events*, *Run JSON*) with copy and `.json` file export.
  - Built-in schema-error injection toggle for testing failure paths, plus persisted Light/Dark theme polish.
- **Pluggable Upstream LLM Hook (`src/lib/stream-provider.ts`)**: Runs deterministically out-of-the-box without credentials, or streams live synthesis tokens automatically when `OPENAI_API_KEY` is configured.

---

## Project Structure

```text
├── src/
│   ├── app/
│   │   ├── api/workflows/stream/route.ts  # Next.js SSE streaming Route Handler
│   │   ├── globals.css                    # Tailwind CSS v4 + dark/light surface tokens
│   │   ├── layout.tsx                     # Root App Router layout
│   │   └── page.tsx                       # Workspace entry page
│   ├── components/
│   │   ├── WorkspaceShell.tsx             # State orchestration, stream consumer, controls
│   │   ├── WorkflowInspector.tsx          # DAG timeline & node I/O JSON inspector
│   │   └── StreamConsole.tsx              # Live token stream, SSE wire log, JSON export
│   └── lib/
│       ├── workflow.ts                    # Types, DAG reducer, SSE parser, cost & export utils
│       └── stream-provider.ts             # Multi-step runner + pluggable upstream LLM hook
├── tests/
│   └── workflow.test.ts                   # Vitest unit tests for reducer, SSE framing, cost, export
└── .github/workflows/ci.yml               # CI: typecheck, unit tests, production build
```

---

## Local Development

### Prerequisites

- Node.js `>= 20` (tested on Node 22)
- npm `>= 10`

### Install & Run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **Run Workflow** to watch live SSE frames stream through the 4-stage execution DAG.

### Verification Commands

```bash
npx tsc --noEmit   # Strict TypeScript check
npm test           # Run Vitest unit tests
npm run build      # Production Next.js build
```

---

## SSE Wire Protocol

`POST /api/workflows/stream` accepts:

```json
{
  "runId": "run_ab12cd34",
  "templateId": "incident-triage",
  "prompt": "Investigate elevated p99 checkout API latency...",
  "model": "gpt-4.1-mini",
  "simulateError": false
}
```

Each emitted SSE frame carries a strongly typed JSON event matching `WorkflowEvent` in `src/lib/workflow.ts`:

| Event | Purpose |
| :--- | :--- |
| `run_start` | Confirms `runId`, selected model, and provider mode (`simulated` or `upstream`). |
| `step_start` | Marks a DAG node (`plan`, `tool_call`, `schema_check`, `synthesis`) running with its input payload. |
| `token` | Streams incremental UTF-8 text deltas for live synthesis rendering. |
| `step_complete` | Finalizes a DAG node with structured JSON output, token count, and duration. |
| `step_error` | Records a node-level failure (e.g., schema contract violation) and halts the run. |
| `done` | Signals clean run completion with aggregate duration and output token totals. |

---

## Extending for Production

1. **Enable Live Upstream Synthesis**: Copy `.env.example` to `.env.local` and set `OPENAI_API_KEY` (plus optional `OPENAI_BASE_URL` and `OPENAI_MODEL` for OpenAI, OpenRouter, vLLM, or Azure-compatible gateways). `openAICompatibleHook` in `src/lib/stream-provider.ts` activates automatically.
2. **Swap in Real Tools & Validators**: Replace the deterministic `plan` / `tool_call` / `schema_check` stages in `runWorkflowStream` with your own MCP tools, database queries, or Zod schema validators while keeping the exact same SSE event envelope.
3. **Persist Runs**: Save the `WorkflowExportPayload` produced by `exportRunToJson()` to Postgres or object storage upon receiving the `done` event for audit logs and replayable debugging.

---

## License

MIT — Copyright (c) 2026 Yong Niu. See [LICENSE](./LICENSE).
