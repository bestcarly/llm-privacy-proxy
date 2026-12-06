#!/usr/bin/env node

/**
 * CLI entry point for llm-privacy-proxy.
 */

import { loadConfig } from "./config.js";
import { createProxyServer } from "./server.js";
import type { ProxyConfig } from "./types.js";

function parseArgs(argv: string[]): Partial<ProxyConfig> {
  const overrides: Partial<ProxyConfig> = {};
  const args = argv.slice(2);

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const next = args[i + 1];

    switch (arg) {
      case "-p":
      case "--port": {
        const port = parseInt(next, 10);
        if (!isNaN(port)) overrides.port = port;
        i++;
        break;
      }
      case "-h":
      case "--host":
        overrides.host = next;
        i++;
        break;
      case "-r":
      case "--rules":
        overrides.rules = next;
        i++;
        break;
      case "-v":
      case "--verbose":
        overrides.logLevel = "debug";
        overrides.logReplacements = true;
        break;
      case "--help":
        printHelp();
        process.exit(0);
      default:
        if (arg.startsWith("-")) {
          console.error(`Unknown option: ${arg}`);
          printHelp();
          process.exit(1);
        }
    }
  }

  return overrides;
}

function printHelp(): void {
  console.log(`
llm-privacy-proxy - Local LLM privacy proxy

Usage: llm-privacy-proxy [options]

Options:
  -p, --port <number>     Listen port (default: 8990)
  -h, --host <address>    Bind address (default: 127.0.0.1)
  -r, --rules <preset>    Rule set: basic, extended, or custom JSON5 path
  -v, --verbose           Debug logging
  --help                  Show this help message

Usage with LLM clients:
  Set base_url to http://localhost:8990/proxy/https://api.openai.com
  `);
}

async function main(): Promise<void> {
  const overrides = parseArgs(process.argv);
  const config = loadConfig(overrides);
  const proxy = createProxyServer(config);

  process.on("SIGINT", async () => {
    proxy.logger.info("Shutting down...");
    await proxy.stop();
    process.exit(0);
  });

  process.on("SIGTERM", async () => {
    proxy.logger.info("Shutting down...");
    await proxy.stop();
    process.exit(0);
  });

  await proxy.start();
}

main().catch((err) => {
  console.error("Failed to start proxy:", err);
  process.exit(1);
});
