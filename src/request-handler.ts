/**
 * Request handler — intercepts, filters, and forwards proxy requests.
 */

import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolveTarget, extractOrigin } from "./router.js";
import { handleJsonResponse, handleSSEResponse } from "./response-handler.js";
import type { SessionManager } from "./session-manager.js";
import type { Logger } from "./logger.js";
import type { ProxyConfig, PrivacySession } from "./types.js";
import { STREAM_FILTER_SKIP_TYPES } from "./types.js";

export function createRequestHandler(
  sessionManager: SessionManager,
  config: ProxyConfig,
  logger: Logger,
) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      await handleProxyRequest(req, res, sessionManager, config, logger);
    } catch (err) {
      logger.error("Unhandled error in proxy request", { error: String(err) });
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Internal proxy error" }));
      }
    }
  };
}

async function handleProxyRequest(
  req: IncomingMessage,
  res: ServerResponse,
  sessionManager: SessionManager,
  config: ProxyConfig,
  logger: Logger,
): Promise<void> {
  // Health check endpoint
  if (req.url === "/health" || req.url === "/_health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", sessions: sessionManager.size }));
    return;
  }

  const target = resolveTarget(req);
  if (!target) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      error: "Cannot resolve target URL. Use /proxy/https://... or X-Target-URL header.",
    }));
    return;
  }

  logger.info(`${req.method} ${target.url}`);

  const origin = extractOrigin(target.url);
  const sessionId = sessionManager.resolveSessionId(
    req.headers as Record<string, string | string[] | undefined>,
    origin,
  );
  const session = sessionManager.getOrCreate(sessionId);

  // Read request body
  const rawBody = await readBody(req);

  // Filter request payload
  let filteredBody = rawBody;
  if (rawBody.length > 0) {
    try {
      const parsed = JSON.parse(rawBody.toString("utf-8"));
      const filtered = filterRequestPayload(parsed, session, config, logger);
      filteredBody = Buffer.from(JSON.stringify(filtered), "utf-8");
    } catch {
      // Not JSON — forward as-is.
      logger.debug("Request body is not JSON, forwarding as-is");
    }
  }

  // Forward request to target
  const targetUrl = new URL(target.url);
  const isHttps = targetUrl.protocol === "https:";
  const requestFn = isHttps ? httpsRequest : httpRequest;

  const forwardHeaders: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (!value) continue;
    // Skip hop-by-hop headers and proxy-specific headers
    const lower = key.toLowerCase();
    if (
      lower === "host" ||
      lower === "x-target-url" ||
      lower === "x-privacy-session" ||
      lower === "connection" ||
      lower === "transfer-encoding"
    ) continue;
    forwardHeaders[key] = value;
  }
  forwardHeaders["host"] = targetUrl.host;
  forwardHeaders["content-length"] = String(filteredBody.length);

  const proxyReq = requestFn(
    {
      hostname: targetUrl.hostname,
      port: targetUrl.port || (isHttps ? 443 : 80),
      path: targetUrl.pathname + targetUrl.search,
      method: req.method,
      headers: forwardHeaders,
    },
    (proxyRes) => {
      const contentType = proxyRes.headers["content-type"] ?? "";
      const isSSE = contentType.includes("text/event-stream");

      // Copy response headers
      const responseHeaders: Record<string, string | string[]> = {};
      for (const [key, value] of Object.entries(proxyRes.headers)) {
        if (!value) continue;
        const lower = key.toLowerCase();
        if (lower === "transfer-encoding" || lower === "content-length") continue;
        responseHeaders[key] = value;
      }

      if (isSSE) {
        responseHeaders["transfer-encoding"] = "chunked";
        res.writeHead(proxyRes.statusCode ?? 200, responseHeaders);
        handleSSEResponse(proxyRes, res, session, logger);
      } else {
        handleJsonResponse(proxyRes, res, responseHeaders, session, logger);
      }
    },
  );

  proxyReq.on("error", (err) => {
    logger.error("Proxy request failed", { error: err.message, target: target.url });
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Failed to connect to target", details: err.message }));
    }
  });

  proxyReq.write(filteredBody);
  proxyReq.end();
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/**
 * Filter sensitive data from request payload.
 * Recognizes common LLM API formats (OpenAI, Anthropic, Gemini) and
 * falls back to recursive scanning.
 */
function filterRequestPayload(
  payload: unknown,
  session: PrivacySession,
  config: ProxyConfig,
  logger: Logger,
): unknown {
  if (typeof payload !== "object" || payload === null) return payload;

  const obj = payload as Record<string, unknown>;

  // OpenAI/DeepSeek format: messages[].content
  if (Array.isArray(obj.messages)) {
    obj.messages = obj.messages.map((msg: unknown) => filterMessage(msg, session, config, logger));
  }

  // Anthropic format: system field
  if (typeof obj.system === "string") {
    obj.system = filterString(obj.system, session, config, logger);
  }

  // Gemini format: contents[].parts[].text
  if (Array.isArray(obj.contents)) {
    obj.contents = obj.contents.map((content: unknown) => {
      if (typeof content === "object" && content !== null) {
        const c = content as Record<string, unknown>;
        if (Array.isArray(c.parts)) {
          c.parts = c.parts.map((part: unknown) => {
            if (typeof part === "object" && part !== null) {
              const p = part as Record<string, unknown>;
              if (typeof p.text === "string") {
                p.text = filterString(p.text, session, config, logger);
              }
            }
            return part;
          });
        }
      }
      return content;
    });
  }

  // If no known format matched, scan all string fields recursively.
  if (!obj.messages && !obj.system && !obj.contents) {
    return filterObjectRecursive(obj, session, config, logger);
  }

  return obj;
}

function filterMessage(
  msg: unknown,
  session: PrivacySession,
  config: ProxyConfig,
  logger: Logger,
): unknown {
  if (typeof msg !== "object" || msg === null) return msg;
  const m = msg as Record<string, unknown>;

  if (typeof m.content === "string") {
    m.content = filterString(m.content, session, config, logger);
  } else if (Array.isArray(m.content)) {
    // Multi-part content (e.g., text + image)
    m.content = m.content.map((part: unknown) => {
      if (typeof part === "object" && part !== null) {
        const p = part as Record<string, unknown>;
        if (typeof p.text === "string") {
          p.text = filterString(p.text, session, config, logger);
        }
      }
      return part;
    });
  }

  return m;
}

function filterString(
  text: string,
  session: PrivacySession,
  config: ProxyConfig,
  logger: Logger,
): string {
  const result = session.detector.detect(text);
  if (!result.hasPrivacyRisk) return text;

  // Filter out high-false-positive types
  const filteredMatches = result.matches.filter((m) => !STREAM_FILTER_SKIP_TYPES.has(m.type));
  if (filteredMatches.length === 0) return text;

  const { replaced, newMappings } = session.replacer.replaceAll(text, filteredMatches);

  if (config.logReplacements && newMappings.length > 0) {
    logger.debug("Privacy replacements", {
      count: newMappings.length,
      types: newMappings.map((m) => m.type),
    });
  } else if (newMappings.length > 0) {
    logger.info(`Filtered ${newMappings.length} sensitive item(s)`, {
      types: [...new Set(newMappings.map((m) => m.type))],
    });
  }

  return replaced;
}

function filterObjectRecursive(
  obj: Record<string, unknown>,
  session: PrivacySession,
  config: ProxyConfig,
  logger: Logger,
): Record<string, unknown> {
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === "string") {
      obj[key] = filterString(value, session, config, logger);
    } else if (Array.isArray(value)) {
      obj[key] = value.map((item) => {
        if (typeof item === "string") return filterString(item, session, config, logger);
        if (typeof item === "object" && item !== null) {
          return filterObjectRecursive(item as Record<string, unknown>, session, config, logger);
        }
        return item;
      });
    } else if (typeof value === "object" && value !== null) {
      obj[key] = filterObjectRecursive(value as Record<string, unknown>, session, config, logger);
    }
  }
  return obj;
}
