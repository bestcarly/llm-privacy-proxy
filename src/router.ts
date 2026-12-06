/**
 * Router — resolves the target URL from the request.
 * Supports path mode (/proxy/https://...) and header mode (X-Target-URL).
 */

import type { IncomingMessage } from "node:http";
import type { ResolvedTarget } from "./types.js";

const PROXY_PREFIX = "/proxy/";

export function resolveTarget(req: IncomingMessage): ResolvedTarget | null {
  const reqUrl = req.url ?? "/";

  // Path mode: /proxy/https://api.openai.com/v1/chat/completions
  if (reqUrl.startsWith(PROXY_PREFIX)) {
    const raw = reqUrl.slice(PROXY_PREFIX.length);
    // raw = "https://api.openai.com/v1/chat/completions"
    // We need to reconstruct a valid URL. The raw string should start with http(s)://
    try {
      const parsed = new URL(raw);
      return { url: parsed.href, path: parsed.pathname + parsed.search };
    } catch {
      return null;
    }
  }

  // Header mode: X-Target-URL header
  const targetHeader = req.headers["x-target-url"] as string | undefined;
  if (targetHeader) {
    try {
      const base = new URL(targetHeader);
      const fullUrl = new URL(reqUrl, base);
      return { url: fullUrl.href, path: fullUrl.pathname + fullUrl.search };
    } catch {
      return null;
    }
  }

  return null;
}

/** Extract origin from a full URL for session keying. */
export function extractOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}
