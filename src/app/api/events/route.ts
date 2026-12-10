import { NextRequest } from "next/server";
import { sseManager } from "@/lib/sse";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Vercel stops a function at maxDuration and logs "Task timed out". End the stream a little
// earlier instead: EventSource reconnects on its own, and the feed also polls every minute.
const STREAM_LIFETIME_MS = (maxDuration - 15) * 1000;

export async function GET(request: NextRequest) {
  const clientId = crypto.randomUUID();
  let lifetimeTimer: ReturnType<typeof setTimeout> | undefined;
  const release = () => {
    clearTimeout(lifetimeTimer);
    sseManager.removeClient(clientId);
  };

  const stream = new ReadableStream({
    start(controller) {
      sseManager.addClient(clientId, controller);
      request.signal.addEventListener("abort", release);
      lifetimeTimer = setTimeout(() => {
        release();
        try {
          controller.close();
        } catch {
          // The client already went away.
        }
      }, STREAM_LIFETIME_MS);
    },
    cancel: release,
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
