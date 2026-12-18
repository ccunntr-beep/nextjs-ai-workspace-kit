import { describe, expect, it } from "vitest";
import {
  createInitialWorkflowState,
  estimateRunCost,
  estimateTokens,
  exportRunToJson,
  formatSseEvent,
  parseSseChunk,
  WORKFLOW_TEMPLATES,
  workflowReducer,
  type WorkflowEvent,
} from "@/lib/workflow";

describe("workflow token and cost estimation", () => {
  it("estimates zero tokens for empty or whitespace-only text", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("   \n\t  ")).toBe(0);
  });

  it("estimates reasonable positive token counts for prose", () => {
    const tokens = estimateTokens(
      "Investigate elevated p99 checkout API latency in us-east-1 after v4.18.2.",
    );
    expect(tokens).toBeGreaterThanOrEqual(10);
    expect(tokens).toBeLessThanOrEqual(30);
  });

  it("computes USD cost accurately per model catalog and falls back cleanly", () => {
    // gpt-4.1-mini: $0.40/1M input, $1.60/1M output
    expect(estimateRunCost(1_000_000, 500_000, "gpt-4.1-mini")).toBeCloseTo(
      1.2,
      5,
    );
    // claude-sonnet-4: $3.00/1M input, $15.00/1M output
    expect(estimateRunCost(100_000, 100_000, "claude-sonnet-4")).toBeCloseTo(
      1.8,
      5,
    );
    // unknown model falls back to gpt-4.1-mini rates, negative values clamped to 0
    expect(estimateRunCost(-100, 1_000_000, "unknown-model")).toBeCloseTo(
      1.6,
      5,
    );
  });
});

describe("workflowReducer state machine", () => {
  it("initializes cleanly with 4 idle DAG steps and default template", () => {
    const state = createInitialWorkflowState();
    expect(state.status).toBe("idle");
    expect(state.templateId).toBe(WORKFLOW_TEMPLATES[0].id);
    expect(state.steps).toHaveLength(4);
    expect(state.steps.map((s) => s.id)).toEqual([
      "plan",
      "tool_call",
      "schema_check",
      "synthesis",
    ]);
    expect(state.steps.every((s) => s.status === "idle")).toBe(true);
  });

  it("handles optimistic START_RUN and full SSE lifecycle transitions", () => {
    let state = createInitialWorkflowState("incident-triage");

    // Optimistic start marks first node running immediately
    state = workflowReducer(state, {
      type: "START_RUN",
      runId: "run_test01",
      timestamp: 1000,
    });
    expect(state.status).toBe("streaming");
    expect(state.runId).toBe("run_test01");
    expect(state.steps[0].status).toBe("running");

    const events: WorkflowEvent[] = [
      {
        type: "run_start",
        runId: "run_test01",
        templateId: "incident-triage",
        model: "gpt-4.1-mini",
        providerMode: "simulated",
        timestamp: 1005,
      },
      {
        type: "step_start",
        runId: "run_test01",
        stepId: "plan",
        title: "Plan Execution DAG",
        input: { template: "incident-triage" },
        timestamp: 1010,
      },
      {
        type: "step_complete",
        runId: "run_test01",
        stepId: "plan",
        output: { targetRegion: "us-east-1" },
        tokenCount: 42,
        durationMs: 120,
        timestamp: 1130,
      },
      {
        type: "step_start",
        runId: "run_test01",
        stepId: "synthesis",
        title: "Stream Synthesis",
        input: { model: "gpt-4.1-mini" },
        timestamp: 1200,
      },
      {
        type: "token",
        runId: "run_test01",
        stepId: "synthesis",
        delta: "Rollback ",
        timestamp: 1210,
      },
      {
        type: "token",
        runId: "run_test01",
        stepId: "synthesis",
        delta: "v4.18.2 immediately.",
        timestamp: 1225,
      },
      {
        type: "step_complete",
        runId: "run_test01",
        stepId: "synthesis",
        output: { finishReason: "stop" },
        tokenCount: 12,
        durationMs: 80,
        timestamp: 1280,
      },
      {
        type: "done",
        runId: "run_test01",
        totalDurationMs: 280,
        totalTokens: 54,
        timestamp: 1285,
      },
    ];

    for (const event of events) {
      state = workflowReducer(state, { type: "APPLY_EVENT", event });
    }

    expect(state.status).toBe("completed");
    expect(state.providerMode).toBe("simulated");
    expect(state.streamOutput).toBe("Rollback v4.18.2 immediately.");
    expect(state.selectedStepId).toBe("synthesis");
    expect(state.steps[0].status).toBe("completed");
    expect(state.steps[0].output).toEqual({ targetRegion: "us-east-1" });
    expect(state.steps[3].status).toBe("completed");
    expect(state.metrics.outputTokens).toBe(54);
    expect(state.metrics.estimatedCostUsd).toBeGreaterThan(0);
    expect(state.totalDurationMs).toBe(280);
  });

  it("handles step_error and top-level error events cleanly", () => {
    let state = createInitialWorkflowState();
    state = workflowReducer(state, {
      type: "START_RUN",
      runId: "run_err",
      timestamp: 2000,
    });
    state = workflowReducer(state, {
      type: "APPLY_EVENT",
      event: {
        type: "step_start",
        runId: "run_err",
        stepId: "schema_check",
        title: "Validate Output Schema",
        timestamp: 2100,
      },
    });
    state = workflowReducer(state, {
      type: "APPLY_EVENT",
      event: {
        type: "step_error",
        runId: "run_err",
        stepId: "schema_check",
        error: "Missing required field 'severity'",
        timestamp: 2250,
      },
    });

    expect(state.status).toBe("error");
    expect(state.error).toBe("Missing required field 'severity'");
    expect(state.selectedStepId).toBe("schema_check");
    expect(state.steps[2].status).toBe("error");
    expect(state.steps[2].durationMs).toBe(150);
  });

  it("handles ABORT_RUN and RESET_RUN transitions", () => {
    let state = createInitialWorkflowState();
    state = workflowReducer(state, {
      type: "START_RUN",
      runId: "run_abort",
      timestamp: 3000,
    });
    state = workflowReducer(state, {
      type: "ABORT_RUN",
      timestamp: 3400,
    });

    expect(state.status).toBe("aborted");
    expect(state.steps[0].status).toBe("error");
    expect(state.totalDurationMs).toBe(400);

    state = workflowReducer(state, { type: "RESET_RUN" });
    expect(state.status).toBe("idle");
    expect(state.runId).toBeNull();
    expect(state.events).toHaveLength(0);
    expect(state.steps.every((s) => s.status === "idle")).toBe(true);
  });

  it("switches templates and recalculates cost on model switch", () => {
    let state = createInitialWorkflowState("incident-triage");
    state = workflowReducer(state, {
      type: "SET_TEMPLATE",
      templateId: "pr-architecture-review",
    });

    expect(state.templateId).toBe("pr-architecture-review");
    expect(state.model).toBe("claude-sonnet-4");
    const sonnetCost = state.metrics.estimatedCostUsd;

    state = workflowReducer(state, {
      type: "SET_MODEL",
      model: "gemini-2.5-flash",
    });
    expect(state.model).toBe("gemini-2.5-flash");
    expect(state.metrics.estimatedCostUsd).toBeLessThan(sonnetCost);
  });
});

describe("SSE framing and export utilities", () => {
  it("round-trips SSE frames across partial TCP chunk boundaries", () => {
    const ev1: WorkflowEvent = {
      type: "step_start",
      runId: "run_1",
      stepId: "plan",
      title: "Plan Execution DAG",
      timestamp: 10,
    };
    const ev2: WorkflowEvent = {
      type: "token",
      runId: "run_1",
      stepId: "synthesis",
      delta: "Hello world",
      timestamp: 20,
    };

    const wire = formatSseEvent(ev1) + formatSseEvent(ev2);
    const splitAt = Math.floor(wire.length / 2);

    const firstPass = parseSseChunk(wire.slice(0, splitAt));
    const secondPass = parseSseChunk(firstPass.remainder + wire.slice(splitAt));

    const combined = [...firstPass.events, ...secondPass.events];
    expect(combined).toEqual([ev1, ev2]);
    expect(secondPass.remainder).toBe("");
  });

  it("ignores malformed SSE frames without throwing", () => {
    const raw =
      'event: token\ndata: {"broken": true\n\n' +
      formatSseEvent({
        type: "done",
        runId: "run_safe",
        totalDurationMs: 50,
        totalTokens: 10,
        timestamp: 99,
      });

    const parsed = parseSseChunk(raw);
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0].type).toBe("done");
  });

  it("exports versioned deterministic JSON payloads", () => {
    let state = createInitialWorkflowState("rag-eval-audit");
    state = workflowReducer(state, {
      type: "START_RUN",
      runId: "run_export",
      timestamp: 500,
    });
    state = workflowReducer(state, {
      type: "APPLY_EVENT",
      event: {
        type: "token",
        runId: "run_export",
        stepId: "synthesis",
        delta: "Use hybrid parent-child chunking.",
        timestamp: 550,
      },
    });

    const json = exportRunToJson(state, "2026-01-01T00:00:00.000Z");
    const parsed = JSON.parse(json) as {
      schemaVersion: string;
      exportedAt: string;
      run: { id: string; templateId: string };
      steps: Array<{ id: string }>;
      synthesisOutput: string;
    };

    expect(parsed.schemaVersion).toBe("1.0.0");
    expect(parsed.exportedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(parsed.run.id).toBe("run_export");
    expect(parsed.run.templateId).toBe("rag-eval-audit");
    expect(parsed.steps).toHaveLength(4);
    expect(parsed.synthesisOutput).toBe("Use hybrid parent-child chunking.");
  });
});
