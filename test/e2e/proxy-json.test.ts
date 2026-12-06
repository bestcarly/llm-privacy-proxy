import { describe, expect, it, afterEach, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { createProxyServer, type ProxyServer } from "../../src/server.js";
import { loadConfig } from "../../src/config.js";

let mockServer: Server;
let proxy: ProxyServer;
let mockPort: number;
let proxyPort: number;

function startMockLLM(handler: (body: string) => string): Promise<number> {
  return new Promise((resolve) => {
    mockServer = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf-8");
        const response = handler(body);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(response);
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

describe("Proxy JSON e2e", () => {
  beforeEach(async () => {
    // Mock LLM that echoes back the content it received
    mockPort = await startMockLLM((body) => {
      const parsed = JSON.parse(body);
      const userContent = parsed.messages?.[0]?.content ?? "";
      return JSON.stringify({
        choices: [{ message: { content: `You said: ${userContent}` } }],
      });
    });
    proxyPort = await startProxy();
  });

  afterEach(async () => {
    await proxy?.stop();
    await new Promise<void>((r) => mockServer?.close(() => r()));
  });

  it("filters email in request and restores in response", async () => {
    const targetUrl = `http://127.0.0.1:${mockPort}/v1/chat/completions`;
    const response = await fetch(
      `http://127.0.0.1:${proxyPort}/proxy/${targetUrl}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "test",
          messages: [{ role: "user", content: "My email is test@example.com" }],
        }),
      },
    );

    expect(response.status).toBe(200);
    const data = await response.json();
    // The response should contain the original email (restored from placeholder)
    expect(data.choices[0].message.content).toContain("test@example.com");
  });

  it("filters phone numbers in request", async () => {
    const targetUrl = `http://127.0.0.1:${mockPort}/v1/chat/completions`;
    const response = await fetch(
      `http://127.0.0.1:${proxyPort}/proxy/${targetUrl}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "test",
          messages: [{ role: "user", content: "Call me at 13812345678" }],
        }),
      },
    );

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.choices[0].message.content).toContain("13812345678");
  });

  it("returns 400 for requests without target", async () => {
    const response = await fetch(`http://127.0.0.1:${proxyPort}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ test: true }),
    });
    expect(response.status).toBe(400);
  });

  it("health check returns 200", async () => {
    const response = await fetch(`http://127.0.0.1:${proxyPort}/health`);
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.status).toBe("ok");
  });
});
