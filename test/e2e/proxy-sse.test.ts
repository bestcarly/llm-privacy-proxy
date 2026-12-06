import { describe, expect, it, afterEach, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { createProxyServer, type ProxyServer } from "../../src/server.js";
import { loadConfig } from "../../src/config.js";

let mockServer: Server;
let proxy: ProxyServer;
let mockPort: number;
let proxyPort: number;

function startMockSSE(handler: (body: string) => string[]): Promise<number> {
  return new Promise((resolve) => {
    mockServer = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf-8");
        const events = handler(body);

        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });

        // Send events with small delays to simulate streaming
        let i = 0;
        const send = () => {
          if (i < events.length) {
            res.write(events[i]);
            i++;
            setTimeout(send, 10);
          } else {
            res.end();
          }
        };
        send();
      });
    });
    mockServer.listen(0, "127.0.0.1", () => {
      const addr = mockServer.address();
      resolve(typeof addr === "object" && addr ? addr.port : 0);
    });
  });
}

function startProxy(): Promise<number> {
  return new Promise(async (resolve) => {
    const config = loadConfig({
      port: 0,
      host: "127.0.0.1",
      rules: "basic",
      logLevel: "error",
    });
    proxy = createProxyServer(config);
    await proxy.start();
    const addr = proxy.server.address();
    resolve(typeof addr === "object" && addr ? addr.port : 0);
  });
}

describe("Proxy SSE e2e", () => {
  beforeEach(async () => {
    // Mock SSE LLM that echoes back content in streaming chunks
    mockPort = await startMockSSE((body) => {
      const parsed = JSON.parse(body);
      const userContent = parsed.messages?.[0]?.content ?? "hello";
      // Split content into SSE events (simulate token-by-token streaming)
      const words = userContent.split(" ");
      const events: string[] = [];
      for (const word of words) {
        events.push(
          `data: ${JSON.stringify({ choices: [{ delta: { content: word + " " } }] })}\n\n`,
        );
      }
      events.push("data: [DONE]\n\n");
      return events;
    });
    proxyPort = await startProxy();
  });

  afterEach(async () => {
    await proxy?.stop();
    await new Promise<void>((r) => mockServer?.close(() => r()));
  });

  it("streams SSE events and restores placeholders", async () => {
    const targetUrl = `http://127.0.0.1:${mockPort}/v1/chat/completions`;
    const response = await fetch(
      `http://127.0.0.1:${proxyPort}/proxy/${targetUrl}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "test",
          stream: true,
          messages: [{ role: "user", content: "Email is test@example.com ok" }],
        }),
      },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");

    const text = await response.text();
    // The SSE response should contain the original email (restored)
    expect(text).toContain("test@example.com");
    expect(text).toContain("[DONE]");
  });

  it("handles SSE stream with no sensitive data", async () => {
    const targetUrl = `http://127.0.0.1:${mockPort}/v1/chat/completions`;
    const response = await fetch(
      `http://127.0.0.1:${proxyPort}/proxy/${targetUrl}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "test",
          stream: true,
          messages: [{ role: "user", content: "Hello world" }],
        }),
      },
    );

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain("Hello");
    expect(text).toContain("world");
  });
});
