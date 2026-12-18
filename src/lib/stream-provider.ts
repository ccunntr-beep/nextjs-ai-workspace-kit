import {
  estimateTokens,
  getTemplateById,
  type ModelId,
  type WorkflowEvent,
  type WorkflowStepKind,
} from "./workflow";

export interface WorkflowExecutionRequest {
  runId: string;
  templateId: string;
  prompt: string;
  model: ModelId;
  simulateError?: boolean;
  signal: AbortSignal;
}

export interface UpstreamSynthesisHook {
  name: string;
  isConfigured: () => boolean;
  streamSynthesis: (
    ctx: {
      prompt: string;
      model: ModelId;
      planOutput: Record<string, unknown>;
      toolOutput: Record<string, unknown>;
      schemaOutput: Record<string, unknown>;
      signal: AbortSignal;
    },
    onDelta: (delta: string) => void,
  ) => Promise<boolean>;
}

interface TemplateScenario {
  planOutput: Record<string, unknown>;
  toolInput: Record<string, unknown>;
  toolOutput: Record<string, unknown>;
  schemaOutput: Record<string, unknown>;
  synthesisText: string;
}

function buildScenario(templateId: string, prompt: string): TemplateScenario {
  const snippet = prompt.trim().slice(0, 140);

  if (templateId === "pr-architecture-review") {
    return {
      planOutput: {
        objective: "Audit multi-tenant webhook ingestion edge migration",
        promptSummary: snippet,
        plannedChecks: [
          "Verify HMAC signature validation and timestamp replay window",
          "Inspect tenant key prefixing in edge KV namespaces",
          "Confirm dead-letter idempotency key semantics",
        ],
        riskSurface: "high",
      },
      toolInput: {
        tool: "static_boundary_analyzer",
        scope: ["src/edge/webhook-ingest.ts", "src/lib/kv-cache.ts", "migrations/0042.sql"],
        ruleset: "multi-tenant-edge-v2",
      },
      toolOutput: {
        findings: [
          {
            id: "SEC-104",
            severity: "high",
            file: "src/edge/webhook-ingest.ts:48",
            issue: "HMAC timestamp skew check allows +/- 30m window without nonce cache.",
          },
          {
            id: "ISO-209",
            severity: "medium",
            file: "src/lib/kv-cache.ts:19",
            issue: "Fallback key omits tenantId when x-workspace-id header is absent.",
          },
        ],
        testsInspected: 34,
        policyComplianceScore: 0.82,
      },
      schemaOutput: {
        contract: "ArchitectureReviewReport.v1",
        valid: true,
        checkedFields: ["verdict", "blockingFindings", "remediationSteps", "rolloutGate"],
        blockingCount: 1,
        confidence: 0.94,
      },
      synthesisText: [
        "### Architecture & Security Verdict: Changes Requested\n\n",
        "1. **Tighten HMAC Replay Window (`SEC-104` — Blocking)**\n",
        "   - Reduce timestamp tolerance from `30m` to `5m` and store `(tenantId, eventId)` delivery nonces with a 10-minute TTL.\n",
        "   - Use constant-time digest comparison via Web Crypto `crypto.subtle.verify` before parsing JSON bodies.\n\n",
        "2. **Enforce Mandatory Tenant Scoping in KV (`ISO-209`)**\n",
        "   - Reject requests missing a verified `tenantId` at the edge boundary instead of falling back to a shared cache namespace.\n",
        "   - Prefix all keys with `tenant:{tenantId}:webhook:{idempotencyKey}`.\n\n",
        "3. **Idempotent Retry Semantics**\n",
        "   - Return `202 Accepted` on duplicate `idempotencyKey` hits while forwarding the original enqueue trace ID.\n",
        "   - Gate production traffic behind a 5% canary with dead-letter queue lag alerts (< 30s).",
      ].join(""),
    };
  }

  if (templateId === "rag-eval-audit") {
    return {
      planOutput: {
        objective: "Diagnose groundedness regression on multi-hop API auth queries",
        promptSummary: snippet,
        evalDimensions: ["context_recall", "citation_precision", "groundedness"],
        baselineComparison: { before: 0.91, after: 0.78, delta: -0.13 },
      },
      toolInput: {
        tool: "retrieval_trace_inspector",
        dataset: "docs-qa-golden-v3",
        slice: "multi_hop_auth",
        topK: 8,
      },
      toolOutput: {
        samplesAnalyzed: 120,
        failureClusters: [
          {
            cluster: "split_oauth_scope_table",
            share: 0.54,
            detail: "1024-token chunks separate token exchange rules from scope tables.",
          },
          {
            cluster: "missing_rerank_tiebreak",
            share: 0.29,
            detail: "Lexical overlap favors legacy v1 auth guides over v2 reference pages.",
          },
        ],
        recallAt5: 0.71,
        mrr: 0.64,
      },
      schemaOutput: {
        contract: "RagAuditReport.v1",
        valid: true,
        checkedFields: ["rootCauses", "chunkingPatch", "rerankerConfig", "evalGate"],
        regressionExplainedPct: 83,
        confidence: 0.92,
      },
      synthesisText: [
        "### RAG Groundedness Audit Summary\n\n",
        "**Root Cause:** Moving to flat `1024`-token semantic chunks broke cross-section coherence in `54%` of failing multi-hop authentication queries, separating OAuth exchange examples from their required scope tables.\n\n",
        "**Recommended Remediation**\n",
        "- **Parent-Child Hybrid Chunking:** Index `384`-token child chunks for dense+BM25 retrieval, but inject the enclosing `1536`-token section parent into the synthesis context.\n",
        "- **Version-Aware Metadata Boost:** Add `api_version` filtering + cross-encoder reranking over top-20 candidates before truncating to top-6.\n",
        "- **CI Regression Gate:** Block index promotions whenever `multi_hop_auth` groundedness falls below `0.88` or citation precision drops below `0.90`.",
      ].join(""),
    };
  }

  return {
    planOutput: {
      objective: "Triage us-east-1 checkout API p99 latency regression after v4.18.2",
      promptSummary: snippet,
      hypotheses: [
        "Connection pool saturation triggered by unindexed query in v4.18.2",
        "Client retry storms amplifying queue depth under 504 timeouts",
      ],
      targetRegion: "us-east-1",
    },
    toolInput: {
      tool: "telemetry_query_runner",
      service: "checkout-api",
      region: "us-east-1",
      window: "last_30m",
      metrics: ["http_p99_ms", "pg_pool_wait_ms", "retry_ratio"],
    },
    toolOutput: {
      release: "v4.18.2",
      httpP99Ms: 2410,
      baselineP99Ms: 240,
      pgPoolActiveConnections: "100 / 100",
      pgPoolWaitP99Ms: 1890,
      upstreamRetryMultiplier: 3.4,
      suspectedQuery: "SELECT * FROM payment_intents WHERE merchant_ref = $1 ORDER BY created_at DESC",
    },
    schemaOutput: {
      contract: "IncidentTriageBrief.v1",
      valid: true,
      checkedFields: ["severity", "primaryCause", "immediateAction", "followUpTasks"],
      severity: "SEV-2",
      confidence: 0.96,
    },
    synthesisText: [
      "### Incident Brief (`SEV-2`) — Checkout API p99 Latency Spike\n\n",
      "**Primary Cause:** Release `v4.18.2` introduced a hot-path lookup on `payment_intents(merchant_ref, created_at)` without a composite index, pinning `us-east-1` Postgres pool utilization at `100/100` (`1890ms` pool wait). Synchronous client retries then amplified load by `3.4x`.\n\n",
      "**Immediate Mitigation (0–10 min)**\n",
      "1. Roll back `checkout-api` in `us-east-1` from `v4.18.2` to `v4.18.1` via canary-bypass deploy.\n",
      "2. Enable adaptive retry budget cap (`max_retry_ratio = 0.15`) at the API gateway to break the feedback loop.\n",
      "3. Verify `pg_pool_wait_ms` drops below `25ms` and `http_p99_ms` returns under `300ms`.\n\n",
      "**Permanent Fix**\n",
      "- Ship `CREATE INDEX CONCURRENTLY idx_payment_intents_merchant_created` before re-deploying `v4.18.2`.\n",
      "- Add a CI query-plan budget check blocking sequential scans on tables exceeding 1M rows.",
    ].join(""),
  };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new Error("Aborted"));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Aborted"));
    };

    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function chunkTextForStream(text: string): string[] {
  const matches = text.match(/\S+\s*|\n+/g);
  return matches ?? [text];
}

/**
 * Pluggable OpenAI-compatible upstream LLM hook.
 * Automatically activates only when OPENAI_API_KEY is configured in the server environment.
 */
export const openAICompatibleHook: UpstreamSynthesisHook = {
  name: "openai-compatible",
  isConfigured: () => Boolean(process.env.OPENAI_API_KEY?.trim()),
  async streamSynthesis(ctx, onDelta) {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) return false;

    const baseUrl = (
      process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1"
    ).replace(/\/$/, "");
    const upstreamModel = process.env.OPENAI_MODEL?.trim() || ctx.model;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: upstreamModel,
        stream: true,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "You are a concise, senior engineering workflow synthesizer. Produce a crisp markdown brief grounded strictly in the provided tool telemetry and schema verification JSON.",
          },
          {
            role: "user",
            content: JSON.stringify(
              {
                prompt: ctx.prompt,
                plan: ctx.planOutput,
                toolOutput: ctx.toolOutput,
                schemaValidation: ctx.schemaOutput,
              },
              null,
              2,
            ),
          },
        ],
      }),
      signal: ctx.signal,
    });

    if (!response.ok || !response.body) {
      throw new Error(`Upstream LLM responded with HTTP ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const parsed = JSON.parse(data) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            onDelta(delta);
          }
        } catch {
          // Skip malformed partial lines
        }
      }
    }

    return true;
  },
};

export async function runWorkflowStream(
  req: WorkflowExecutionRequest,
  emit: (event: WorkflowEvent) => void,
  upstreamHook: UpstreamSynthesisHook = openAICompatibleHook,
): Promise<void> {
  const runStartedAt = Date.now();
  const template = getTemplateById(req.templateId);
  const scenario = buildScenario(template.id, req.prompt);
  const useUpstream = upstreamHook.isConfigured();

  emit({
    type: "run_start",
    runId: req.runId,
    templateId: template.id,
    model: req.model,
    providerMode: useUpstream ? "upstream" : "simulated",
    timestamp: runStartedAt,
  });

  let cumulativeOutputTokens = 0;

  const runDeterministicStep = async (
    stepId: WorkflowStepKind,
    title: string,
    input: Record<string, unknown>,
    output: Record<string, unknown>,
    delayMs: number,
  ) => {
    const startedAt = Date.now();
    emit({
      type: "step_start",
      runId: req.runId,
      stepId,
      title,
      input,
      timestamp: startedAt,
    });

    await sleep(delayMs, req.signal);

    const tokenCount = estimateTokens(JSON.stringify(output));
    cumulativeOutputTokens += tokenCount;
    const completedAt = Date.now();

    emit({
      type: "step_complete",
      runId: req.runId,
      stepId,
      output,
      tokenCount,
      durationMs: Math.max(1, completedAt - startedAt),
      timestamp: completedAt,
    });
  };

  // Stage 1: Plan
  await runDeterministicStep(
    "plan",
    "Plan Execution DAG",
    {
      template: template.id,
      model: req.model,
      promptChars: req.prompt.length,
    },
    scenario.planOutput,
    260,
  );

  // Stage 2: Tool Call
  await runDeterministicStep(
    "tool_call",
    "Execute Tool Call",
    scenario.toolInput,
    scenario.toolOutput,
    340,
  );

  // Stage 3: Schema Check
  if (req.simulateError) {
    const failedAt = Date.now();
    emit({
      type: "step_start",
      runId: req.runId,
      stepId: "schema_check",
      title: "Validate Output Schema",
      input: { contract: scenario.schemaOutput.contract, strict: true },
      timestamp: failedAt,
    });
    await sleep(180, req.signal);
    emit({
      type: "step_error",
      runId: req.runId,
      stepId: "schema_check",
      error: "Schema validation failed: missing required field 'remediationOwner'.",
      timestamp: Date.now(),
    });
    return;
  }

  await runDeterministicStep(
    "schema_check",
    "Validate Output Schema",
    {
      contract: scenario.schemaOutput.contract,
      strictMode: true,
      evidenceSource: "tool_call",
    },
    scenario.schemaOutput,
    240,
  );

  // Stage 4: Streaming Synthesis
  const synthStart = Date.now();
  emit({
    type: "step_start",
    runId: req.runId,
    stepId: "synthesis",
    title: "Stream Synthesis",
    input: {
      model: req.model,
      providerMode: useUpstream ? "upstream" : "simulated",
      groundedEvidenceNodes: ["plan", "tool_call", "schema_check"],
    },
    timestamp: synthStart,
  });

  let synthAccumulated = "";

  if (useUpstream) {
    await upstreamHook.streamSynthesis(
      {
        prompt: req.prompt,
        model: req.model,
        planOutput: scenario.planOutput,
        toolOutput: scenario.toolOutput,
        schemaOutput: scenario.schemaOutput,
        signal: req.signal,
      },
      (delta) => {
        synthAccumulated += delta;
        emit({
          type: "token",
          runId: req.runId,
          stepId: "synthesis",
          delta,
          timestamp: Date.now(),
        });
      },
    );
  } else {
    const chunks = chunkTextForStream(scenario.synthesisText);
    for (const chunk of chunks) {
      await sleep(18, req.signal);
      synthAccumulated += chunk;
      emit({
        type: "token",
        runId: req.runId,
        stepId: "synthesis",
        delta: chunk,
        timestamp: Date.now(),
      });
    }
  }

  const synthEnd = Date.now();
  const synthTokens = estimateTokens(synthAccumulated);
  cumulativeOutputTokens += synthTokens;

  emit({
    type: "step_complete",
    runId: req.runId,
    stepId: "synthesis",
    output: {
      characters: synthAccumulated.length,
      tokens: synthTokens,
      providerMode: useUpstream ? "upstream" : "simulated",
      finishReason: "stop",
    },
    tokenCount: synthTokens,
    durationMs: Math.max(1, synthEnd - synthStart),
    timestamp: synthEnd,
  });

  const finishedAt = Date.now();
  emit({
    type: "done",
    runId: req.runId,
    totalDurationMs: Math.max(1, finishedAt - runStartedAt),
    totalTokens: cumulativeOutputTokens,
    timestamp: finishedAt,
  });
}
