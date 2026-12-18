export type WorkflowStepKind =
  | "plan"
  | "tool_call"
  | "schema_check"
  | "synthesis";

export type StepStatus = "idle" | "running" | "completed" | "error";

export type RunStatus =
  | "idle"
  | "streaming"
  | "completed"
  | "error"
  | "aborted";

export type ModelId = "gpt-4.1-mini" | "claude-sonnet-4" | "gemini-2.5-flash";

export interface ModelConfig {
  id: ModelId;
  label: string;
  provider: string;
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

export const MODEL_CATALOG: Record<ModelId, ModelConfig> = {
  "gpt-4.1-mini": {
    id: "gpt-4.1-mini",
    label: "GPT-4.1 Mini",
    provider: "OpenAI",
    inputPerMillionUsd: 0.4,
    outputPerMillionUsd: 1.6,
  },
  "claude-sonnet-4": {
    id: "claude-sonnet-4",
    label: "Claude Sonnet 4",
    provider: "Anthropic",
    inputPerMillionUsd: 3.0,
    outputPerMillionUsd: 15.0,
  },
  "gemini-2.5-flash": {
    id: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    provider: "Google",
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
  },
};

export const MODEL_LIST: ModelConfig[] = Object.values(MODEL_CATALOG);

export interface WorkflowTemplate {
  id: string;
  name: string;
  badge: string;
  description: string;
  defaultModel: ModelId;
  prompt: string;
}

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: "incident-triage",
    name: "Incident Root-Cause Triage",
    badge: "SRE",
    description:
      "Plans diagnostic queries, pulls simulated telemetry snapshots, validates incident severity schema, and drafts a structured mitigation brief.",
    defaultModel: "gpt-4.1-mini",
    prompt:
      "Investigate elevated p99 checkout API latency (2.4s vs 240ms baseline) in us-east-1 after release v4.18.2. Correlate DB pool exhaustion with retry amplification and output an actionable rollback & mitigation brief.",
  },
  {
    id: "pr-architecture-review",
    name: "PR Architecture & Security Review",
    badge: "Code",
    description:
      "Maps changed auth/data boundaries, inspects dependency and policy checks, validates structured review findings, and synthesizes actionable PR feedback.",
    defaultModel: "claude-sonnet-4",
    prompt:
      "Audit pull request #1408 migrating multi-tenant webhook ingestion to edge workers. Focus on HMAC replay protection, tenant isolation in KV cache keys, and idempotent retry semantics.",
  },
  {
    id: "rag-eval-audit",
    name: "RAG Pipeline Quality Audit",
    badge: "AI Eval",
    description:
      "Defines faithfulness rubric, inspects top-k retrieval traces, validates citation JSON contract, and recommends chunking and reranking improvements.",
    defaultModel: "gemini-2.5-flash",
    prompt:
      "Evaluate our documentation QA pipeline after switching to 1024-token semantic chunks. Diagnose why multi-hop API authentication questions dropped from 0.91 to 0.78 groundedness.",
  },
];

export interface WorkflowStep {
  id: WorkflowStepKind;
  index: number;
  kind: WorkflowStepKind;
  title: string;
  description: string;
  dependsOn: WorkflowStepKind[];
  status: StepStatus;
  startedAt: number | null;
  completedAt: number | null;
  durationMs: number | null;
  input: Record<string, unknown> | null;
  output: Record<string, unknown> | null;
  streamBuffer: string;
  tokenCount: number;
  error: string | null;
}

export type WorkflowEvent =
  | {
      type: "run_start";
      runId: string;
      templateId: string;
      model: string;
      providerMode: "simulated" | "upstream";
      timestamp: number;
    }
  | {
      type: "step_start";
      runId: string;
      stepId: WorkflowStepKind;
      title: string;
      input?: Record<string, unknown>;
      timestamp: number;
    }
  | {
      type: "token";
      runId: string;
      stepId: WorkflowStepKind;
      delta: string;
      timestamp: number;
    }
  | {
      type: "step_complete";
      runId: string;
      stepId: WorkflowStepKind;
      output?: Record<string, unknown>;
      tokenCount: number;
      durationMs: number;
      timestamp: number;
    }
  | {
      type: "step_error";
      runId: string;
      stepId: WorkflowStepKind;
      error: string;
      timestamp: number;
    }
  | {
      type: "done";
      runId: string;
      totalDurationMs: number;
      totalTokens: number;
      timestamp: number;
    }
  | {
      type: "error";
      runId?: string;
      message: string;
      timestamp: number;
    };

export interface WorkflowMetrics {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export interface WorkflowRunState {
  runId: string | null;
  status: RunStatus;
  providerMode: "simulated" | "upstream" | null;
  templateId: string;
  prompt: string;
  model: ModelId;
  steps: WorkflowStep[];
  selectedStepId: WorkflowStepKind;
  streamOutput: string;
  events: WorkflowEvent[];
  startedAt: number | null;
  completedAt: number | null;
  totalDurationMs: number | null;
  error: string | null;
  metrics: WorkflowMetrics;
}

export type WorkflowAction =
  | { type: "SET_TEMPLATE"; templateId: string }
  | { type: "SET_PROMPT"; prompt: string }
  | { type: "SET_MODEL"; model: ModelId }
  | { type: "SELECT_STEP"; stepId: WorkflowStepKind }
  | { type: "START_RUN"; runId: string; timestamp: number }
  | { type: "APPLY_EVENT"; event: WorkflowEvent }
  | { type: "ABORT_RUN"; timestamp: number }
  | { type: "RESET_RUN" };

interface StepBlueprint {
  id: WorkflowStepKind;
  index: number;
  kind: WorkflowStepKind;
  title: string;
  description: string;
  dependsOn: WorkflowStepKind[];
}

const STEP_BLUEPRINTS: StepBlueprint[] = [
  {
    id: "plan",
    index: 0,
    kind: "plan",
    title: "Plan Execution DAG",
    description: "Decomposes prompt intent into deterministic sub-goals and tool parameters.",
    dependsOn: [],
  },
  {
    id: "tool_call",
    index: 1,
    kind: "tool_call",
    title: "Execute Tool Call",
    description: "Queries domain context and returns structured telemetry or artifact evidence.",
    dependsOn: ["plan"],
  },
  {
    id: "schema_check",
    index: 2,
    kind: "schema_check",
    title: "Validate Output Schema",
    description: "Verifies typed contract invariants, required fields, and confidence bounds.",
    dependsOn: ["tool_call"],
  },
  {
    id: "synthesis",
    index: 3,
    kind: "synthesis",
    title: "Stream Synthesis",
    description: "Streams the final decision-ready response grounded in verified step outputs.",
    dependsOn: ["schema_check"],
  },
];

export function createInitialSteps(): WorkflowStep[] {
  return STEP_BLUEPRINTS.map((bp) => ({
    ...bp,
    status: "idle",
    startedAt: null,
    completedAt: null,
    durationMs: null,
    input: null,
    output: null,
    streamBuffer: "",
    tokenCount: 0,
    error: null,
  }));
}

export function getTemplateById(templateId: string): WorkflowTemplate {
  return (
    WORKFLOW_TEMPLATES.find((item) => item.id === templateId) ??
    WORKFLOW_TEMPLATES[0]
  );
}

/**
 * Deterministic token heuristic (~4 chars per token plus punctuation weight),
 * suitable for live UI telemetry without bundling a heavyweight tokenizer.
 */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const wordCount = trimmed.split(/\s+/).length;
  const charEstimate = Math.ceil(trimmed.length / 4);
  return Math.max(1, Math.round((charEstimate + wordCount * 1.25) / 2));
}

export function estimateRunCost(
  inputTokens: number,
  outputTokens: number,
  model: string,
): number {
  const config =
    MODEL_CATALOG[model as ModelId] ?? MODEL_CATALOG["gpt-4.1-mini"];
  const safeInput = Math.max(0, inputTokens);
  const safeOutput = Math.max(0, outputTokens);
  const inputCost = (safeInput / 1_000_000) * config.inputPerMillionUsd;
  const outputCost = (safeOutput / 1_000_000) * config.outputPerMillionUsd;
  return Number((inputCost + outputCost).toFixed(6));
}

function buildMetrics(
  inputTokens: number,
  outputTokens: number,
  model: ModelId,
): WorkflowMetrics {
  const safeIn = Math.max(0, inputTokens);
  const safeOut = Math.max(0, outputTokens);
  return {
    inputTokens: safeIn,
    outputTokens: safeOut,
    totalTokens: safeIn + safeOut,
    estimatedCostUsd: estimateRunCost(safeIn, safeOut, model),
  };
}

export function createInitialWorkflowState(
  templateId: string = WORKFLOW_TEMPLATES[0].id,
): WorkflowRunState {
  const template = getTemplateById(templateId);
  const inputTokens = estimateTokens(template.prompt);
  return {
    runId: null,
    status: "idle",
    providerMode: null,
    templateId: template.id,
    prompt: template.prompt,
    model: template.defaultModel,
    steps: createInitialSteps(),
    selectedStepId: "plan",
    streamOutput: "",
    events: [],
    startedAt: null,
    completedAt: null,
    totalDurationMs: null,
    error: null,
    metrics: buildMetrics(inputTokens, 0, template.defaultModel),
  };
}

export function workflowReducer(
  state: WorkflowRunState,
  action: WorkflowAction,
): WorkflowRunState {
  switch (action.type) {
    case "SET_TEMPLATE": {
      const template = getTemplateById(action.templateId);
      const inputTokens = estimateTokens(template.prompt);
      return {
        ...createInitialWorkflowState(template.id),
        prompt: template.prompt,
        model: template.defaultModel,
        metrics: buildMetrics(inputTokens, 0, template.defaultModel),
      };
    }

    case "SET_PROMPT": {
      const inputTokens = estimateTokens(action.prompt);
      return {
        ...state,
        prompt: action.prompt,
        metrics: buildMetrics(
          inputTokens,
          state.metrics.outputTokens,
          state.model,
        ),
      };
    }

    case "SET_MODEL": {
      return {
        ...state,
        model: action.model,
        metrics: buildMetrics(
          state.metrics.inputTokens,
          state.metrics.outputTokens,
          action.model,
        ),
      };
    }

    case "SELECT_STEP": {
      return {
        ...state,
        selectedStepId: action.stepId,
      };
    }

    case "START_RUN": {
      const inputTokens = estimateTokens(state.prompt) + 120; // system + DAG schema framing
      const freshSteps = createInitialSteps();
      // Optimistically mark the first DAG node as running so UI responds immediately.
      freshSteps[0] = {
        ...freshSteps[0],
        status: "running",
        startedAt: action.timestamp,
      };
      return {
        ...state,
        runId: action.runId,
        status: "streaming",
        providerMode: null,
        steps: freshSteps,
        selectedStepId: "plan",
        streamOutput: "",
        events: [],
        startedAt: action.timestamp,
        completedAt: null,
        totalDurationMs: null,
        error: null,
        metrics: buildMetrics(inputTokens, 0, state.model),
      };
    }

    case "APPLY_EVENT": {
      const event = action.event;
      const nextEvents = [...state.events, event];

      switch (event.type) {
        case "run_start": {
          return {
            ...state,
            runId: event.runId,
            status: "streaming",
            providerMode: event.providerMode,
            startedAt: state.startedAt ?? event.timestamp,
            events: nextEvents,
          };
        }

        case "step_start": {
          const steps = state.steps.map((step) =>
            step.id === event.stepId
              ? {
                  ...step,
                  title: event.title || step.title,
                  status: "running" as const,
                  startedAt: event.timestamp,
                  completedAt: null,
                  durationMs: null,
                  input: event.input ?? step.input,
                  error: null,
                }
              : step,
          );
          return {
            ...state,
            status: "streaming",
            steps,
            selectedStepId: event.stepId,
            events: nextEvents,
          };
        }

        case "token": {
          let nextOutputTokens = state.metrics.outputTokens;
          const steps = state.steps.map((step) => {
            if (step.id !== event.stepId) return step;
            const streamBuffer = step.streamBuffer + event.delta;
            const tokenCount = estimateTokens(streamBuffer);
            return {
              ...step,
              status: step.status === "idle" ? ("running" as const) : step.status,
              streamBuffer,
              tokenCount,
            };
          });

          const nextStreamOutput =
            event.stepId === "synthesis"
              ? state.streamOutput + event.delta
              : state.streamOutput;

          nextOutputTokens = steps.reduce((sum, s) => sum + s.tokenCount, 0);

          return {
            ...state,
            steps,
            streamOutput: nextStreamOutput,
            events: nextEvents,
            metrics: buildMetrics(
              state.metrics.inputTokens,
              nextOutputTokens,
              state.model,
            ),
          };
        }

        case "step_complete": {
          const steps = state.steps.map((step) =>
            step.id === event.stepId
              ? {
                  ...step,
                  status: "completed" as const,
                  completedAt: event.timestamp,
                  durationMs:
                    event.durationMs ??
                    (step.startedAt ? Math.max(1, event.timestamp - step.startedAt) : 0),
                  output: event.output ?? step.output,
                  tokenCount: Math.max(step.tokenCount, event.tokenCount),
                }
              : step,
          );

          const outputTokens = steps.reduce((sum, s) => sum + s.tokenCount, 0);

          return {
            ...state,
            steps,
            events: nextEvents,
            metrics: buildMetrics(
              state.metrics.inputTokens,
              outputTokens,
              state.model,
            ),
          };
        }

        case "step_error": {
          const steps = state.steps.map((step) =>
            step.id === event.stepId
              ? {
                  ...step,
                  status: "error" as const,
                  completedAt: event.timestamp,
                  durationMs: step.startedAt
                    ? Math.max(1, event.timestamp - step.startedAt)
                    : null,
                  error: event.error,
                }
              : step,
          );
          return {
            ...state,
            status: "error",
            steps,
            selectedStepId: event.stepId,
            completedAt: event.timestamp,
            totalDurationMs: state.startedAt
              ? Math.max(1, event.timestamp - state.startedAt)
              : null,
            error: event.error,
            events: nextEvents,
          };
        }

        case "done": {
          const outputTokens = Math.max(
            state.metrics.outputTokens,
            event.totalTokens,
          );
          return {
            ...state,
            status: "completed",
            completedAt: event.timestamp,
            totalDurationMs:
              event.totalDurationMs ??
              (state.startedAt ? Math.max(1, event.timestamp - state.startedAt) : 0),
            events: nextEvents,
            metrics: buildMetrics(
              state.metrics.inputTokens,
              outputTokens,
              state.model,
            ),
          };
        }

        case "error": {
          const steps = state.steps.map((step) =>
            step.status === "running"
              ? {
                  ...step,
                  status: "error" as const,
                  completedAt: event.timestamp,
                  error: event.message,
                }
              : step,
          );
          return {
            ...state,
            status: "error",
            steps,
            completedAt: event.timestamp,
            totalDurationMs: state.startedAt
              ? Math.max(1, event.timestamp - state.startedAt)
              : null,
            error: event.message,
            events: nextEvents,
          };
        }
      }
    }

    case "ABORT_RUN": {
      const steps = state.steps.map((step) =>
        step.status === "running"
          ? {
              ...step,
              status: "error" as const,
              completedAt: action.timestamp,
              durationMs: step.startedAt
                ? Math.max(1, action.timestamp - step.startedAt)
                : null,
              error: "Stream cancelled by user",
            }
          : step,
      );
      return {
        ...state,
        status: "aborted",
        steps,
        completedAt: action.timestamp,
        totalDurationMs: state.startedAt
          ? Math.max(1, action.timestamp - state.startedAt)
          : null,
        error: "Workflow run was cancelled before completion.",
      };
    }

    case "RESET_RUN": {
      const inputTokens = estimateTokens(state.prompt);
      return {
        ...state,
        runId: null,
        status: "idle",
        providerMode: null,
        steps: createInitialSteps(),
        selectedStepId: "plan",
        streamOutput: "",
        events: [],
        startedAt: null,
        completedAt: null,
        totalDurationMs: null,
        error: null,
        metrics: buildMetrics(inputTokens, 0, state.model),
      };
    }
  }
}

/**
 * Formats a typed WorkflowEvent into a standards-compliant SSE frame.
 */
export function formatSseEvent(event: WorkflowEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

/**
 * Parses an incremental UTF-8 chunk of Server-Sent Events into typed WorkflowEvents,
 * returning any incomplete trailing frame as `remainder` for the next read.
 */
export function parseSseChunk(raw: string): {
  events: WorkflowEvent[];
  remainder: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const remainder = blocks.pop() ?? "";
  const events: WorkflowEvent[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    const payload = dataLines.join("\n");
    try {
      const parsed = JSON.parse(payload) as WorkflowEvent;
      if (parsed && typeof parsed === "object" && typeof parsed.type === "string") {
        events.push(parsed);
      }
    } catch {
      // Ignore malformed JSON frames rather than crashing the stream consumer.
    }
  }

  return { events, remainder };
}

export interface WorkflowExportPayload {
  schemaVersion: "1.0.0";
  exportedAt: string;
  run: {
    id: string | null;
    status: RunStatus;
    providerMode: "simulated" | "upstream" | null;
    templateId: string;
    model: ModelId;
    prompt: string;
    startedAt: number | null;
    completedAt: number | null;
    totalDurationMs: number | null;
    error: string | null;
  };
  metrics: WorkflowMetrics;
  steps: Array<{
    id: WorkflowStepKind;
    title: string;
    status: StepStatus;
    dependsOn: WorkflowStepKind[];
    durationMs: number | null;
    tokenCount: number;
    input: Record<string, unknown> | null;
    output: Record<string, unknown> | null;
    error: string | null;
  }>;
  synthesisOutput: string;
}

export function exportRunToJson(
  state: WorkflowRunState,
  exportedAt: string = new Date().toISOString(),
): string {
  const payload: WorkflowExportPayload = {
    schemaVersion: "1.0.0",
    exportedAt,
    run: {
      id: state.runId,
      status: state.status,
      providerMode: state.providerMode,
      templateId: state.templateId,
      model: state.model,
      prompt: state.prompt,
      startedAt: state.startedAt,
      completedAt: state.completedAt,
      totalDurationMs: state.totalDurationMs,
      error: state.error,
    },
    metrics: state.metrics,
    steps: state.steps.map((step) => ({
      id: step.id,
      title: step.title,
      status: step.status,
      dependsOn: step.dependsOn,
      durationMs: step.durationMs,
      tokenCount: step.tokenCount,
      input: step.input,
      output: step.output,
      error: step.error,
    })),
    synthesisOutput: state.streamOutput,
  };

  return JSON.stringify(payload, null, 2);
}

export function formatCostUsd(usd: number): string {
  if (usd === 0) return "$0.0000";
  if (usd < 0.0001) return "<$0.0001";
  return `$${usd.toFixed(4)}`;
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}
