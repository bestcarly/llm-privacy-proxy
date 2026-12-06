/**
 * Response handler — restores privacy placeholders in JSON and SSE responses.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { SlidingWindowRestorer } from "./sliding-window.js";
import type { Logger } from "./logger.js";
import type { PrivacySession } from "./types.js";

/** Handle a non-streaming JSON response. */
export function handleJsonResponse(
  proxyRes: IncomingMessage,
  res: ServerResponse,
  headers: Record<string, string | string[]>,
  session: PrivacySession,
  logger: Logger,
): void {
  const chunks: Buffer[] = [];

  proxyRes.on("data", (chunk: Buffer) => chunks.push(chunk));
  proxyRes.on("end", () => {
    const body = Buffer.concat(chunks).toString("utf-8");
    const restored = session.replacer.restore(body);

    headers["content-length"] = String(Buffer.byteLength(restored, "utf-8"));
    res.writeHead(proxyRes.statusCode ?? 200, headers);
    res.end(restored);

    if (restored !== body) {
      logger.debug("Restored placeholders in JSON response");
    }
  });

  proxyRes.on("error", (err) => {
    logger.error("Error reading upstream response", { error: err.message });
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Error reading upstream response" }));
    }
  });
}

/** Handle an SSE (text/event-stream) response with sliding window restoration. */
export function handleSSEResponse(
  proxyRes: IncomingMessage,
  res: ServerResponse,
  session: PrivacySession,
  logger: Logger,
): void {
  const restorer = new SlidingWindowRestorer(session.replacer);

  proxyRes.on("data", (chunk: Buffer) => {
    const text = chunk.toString("utf-8");
    const restored = restorer.processChunk(text);
    if (restored.length > 0) {
      res.write(restored);
    }
  });

  proxyRes.on("end", () => {
    const remaining = restorer.flush();
    if (remaining.length > 0) {
      res.write(remaining);
    }
    res.end();
    logger.debug("SSE stream completed");
  });

  proxyRes.on("error", (err) => {
    logger.error("Error in SSE stream", { error: err.message });
    const remaining = restorer.flush();
    if (remaining.length > 0) {
      res.write(remaining);
    }
    res.end();
  });
}
