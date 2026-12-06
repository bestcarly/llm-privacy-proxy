/**
 * Proxy-layer type definitions.
 */

import type { PrivacyDetector, PrivacyReplacer } from "./privacy/index.js";

/** Proxy configuration. */
export interface ProxyConfig {
  port: number;
  host: string;
  rules: string;
  sessionTtlMs: number;
  logLevel: "debug" | "info" | "warn" | "error";
  logReplacements: boolean;
}

/** A privacy session — holds detector + replacer for a target. */
export interface PrivacySession {
  id: string;
  detector: PrivacyDetector;
  replacer: PrivacyReplacer;
  createdAt: number;
  lastAccessedAt: number;
}

/** Resolved target from router. */
export interface ResolvedTarget {
  url: string;
  path: string;
}

/** Privacy types to skip in stream filtering (high false-positive rate). */
export const STREAM_FILTER_SKIP_TYPES = new Set([
  "bare_password",
  "high_entropy_string",
]);
