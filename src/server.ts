/**
 * HTTP server creation and lifecycle management.
 */

import { createServer, type Server } from "node:http";
import { createRequestHandler } from "./request-handler.js";
import { SessionManager } from "./session-manager.js";
import { Logger } from "./logger.js";
import type { ProxyConfig } from "./types.js";

export interface ProxyServer {
  server: Server;
  sessionManager: SessionManager;
  logger: Logger;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createProxyServer(config: ProxyConfig): ProxyServer {
  const logger = new Logger(config.logLevel);
  const sessionManager = new SessionManager(config);
  const handler = createRequestHandler(sessionManager, config, logger);

  const server = createServer(handler);

  return {
    server,
    sessionManager,
    logger,
    start() {
      return new Promise<void>((resolve, reject) => {
        server.on("error", reject);
        server.listen(config.port, config.host, () => {
          logger.info(`llm-privacy-proxy listening on http://${config.host}:${config.port}`);
          logger.info(`Usage: set base_url to http://${config.host}:${config.port}/proxy/https://api.openai.com`);
          logger.info(`Rules: ${config.rules}, Session TTL: ${config.sessionTtlMs / 1000}s`);
          resolve();
        });
      });
    },
    stop() {
      return new Promise<void>((resolve) => {
        sessionManager.destroy();
        server.close(() => resolve());
      });
    },
  };
}
