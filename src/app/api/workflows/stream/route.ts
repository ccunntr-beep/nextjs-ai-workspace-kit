import { NextRequest } from "next/server";
import { runWorkflowStream } from "@/lib/stream-provider";
import {
  formatSseEvent,
  MODEL_CATALOG,
  WORKFLOW_TEMPLATES,
  type ModelId,
  type WorkflowEvent,
} from "@/lib/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StreamRequestBody {
  runId?: unknown;
  templateId?: unknown;
  prompt?: unknown;
  model?: unknown;
  simulateError?: unknown;
}

function isValidModel(value: unknown): value is ModelId {
  return typeof value === "string" && value in MODEL_CATALOG;
}

export async function POST(request: NextRequest): Promise<Response> {
  let body: StreamRequestBody;
  try {
    body = (await request.json()) as StreamRequestBody;
  } catch {
    return Response.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return Response.json(
      { error: "A non-empty `prompt` string is required." },
      { status: 400 },
    );
  }

  if (prompt.length > 4000) {
    return Response.json(
      { error: "Prompt exceeds maximum length of 4,000 characters." },
      { status: 400 },
    );
  }

  const templateId =
    typeof body.templateId === "string"
      ? body.templateId
      : WORKFLOW_TEMPLATES[0].id;
  const model: ModelId = isValidModel(body.model)
    ? body.model
    : "gpt-4.1-mini";
  const runId =
    typeof body.runId === "string" && body.runId.trim()
      ? body.runId.trim()
      : `run_${crypto.randomUUID().slice(0, 8)}`;
  const simulateError = Boolean(body.simulateError);

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const safeClose = () => {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed by client disconnect
          }
        }
      };

      const emit = (event: WorkflowEvent) => {
        if (closed || request.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(formatSseEvent(event)));
        } catch {
          closed = true;
        }
      };

      request.signal.addEventListener("abort", safeClose, { once: true });

      try {
        await runWorkflowStream(
          {
            runId,
            templateId,
            prompt,
            model,
            simulateError,
            signal: request.signal,
          },
          emit,
        );
      } catch (err) {
        if (!request.signal.aborted) {
          const message =
            err instanceof Error ? err.message : "Unexpected workflow stream failure";
          emit({
            type: "error",
            runId,
            message,
            timestamp: Date.now(),
          });
        }
      } finally {
        safeClose();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
