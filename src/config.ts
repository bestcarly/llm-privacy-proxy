/**
 * Configuration loading: CLI flags > environment variables > defaults.
 */

import type { ProxyConfig } from "./types.js";

const DEFAULT_CONFIG: ProxyConfig = {
  port: 8990,
  host: "127.0.0.1",
  rules: "extended",
  sessionTtlMs: 3_600_000,
  logLevel: "info",
  logReplacements: false,
};

export function loadConfig(overrides: Partial<ProxyConfig> = {}): ProxyConfig {
  const envPort = process.env.LPP_PORT ? parseInt(process.env.LPP_PORT, 10) : undefined;
  const envHost = process.env.LPP_HOST;
  const envRules = process.env.LPP_RULES;
  const envLogLevel = process.env.LPP_LOG_LEVEL as ProxyConfig["logLevel"] | undefined;

  return {
    port: overrides.port ?? envPort ?? DEFAULT_CONFIG.port,
    host: overrides.host ?? envHost ?? DEFAULT_CONFIG.host,
    rules: overrides.rules ?? envRules ?? DEFAULT_CONFIG.rules,
    sessionTtlMs: overrides.sessionTtlMs ?? DEFAULT_CONFIG.sessionTtlMs,
    logLevel: overrides.logLevel ?? envLogLevel ?? DEFAULT_CONFIG.logLevel,
    logReplacements: overrides.logReplacements ?? DEFAULT_CONFIG.logReplacements,
  };
}
