/**
 * Public API exports for llm-privacy-proxy.
 */

// Privacy engine
export { PrivacyDetector, PrivacyReplacer } from "./privacy/index.js";
export { BASIC_RULES, EXTENDED_RULES, resolveRules } from "./privacy/index.js";
export type {
  DetectionMatch,
  FilterResult,
  PrivacyMapping,
  PrivacyRule,
  RiskLevel,
} from "./privacy/index.js";

// Proxy server
export { createProxyServer } from "./server.js";
export type { ProxyServer } from "./server.js";
export { loadConfig } from "./config.js";
export type { ProxyConfig } from "./types.js";

// Utilities
export { SlidingWindowRestorer } from "./sliding-window.js";
export { SessionManager } from "./session-manager.js";
export { resolveTarget } from "./router.js";
