import { describe, expect, it } from "vitest";
import { resolveTarget } from "../src/router.js";
import type { IncomingMessage } from "node:http";

function mockReq(url: string, headers: Record<string, string> = {}): IncomingMessage {
  return { url, headers } as unknown as IncomingMessage;
}

describe("resolveTarget", () => {
  describe("path mode", () => {
    it("resolves /proxy/https://api.openai.com/v1/chat/completions", () => {
      const req = mockReq("/proxy/https://api.openai.com/v1/chat/completions");
      const result = resolveTarget(req);
      expect(result).not.toBeNull();
      expect(result!.url).toBe("https://api.openai.com/v1/chat/completions");
    });

    it("resolves /proxy/http://localhost:3000/api/test", () => {
      const req = mockReq("/proxy/http://localhost:3000/api/test");
      const result = resolveTarget(req);
      expect(result).not.toBeNull();
      expect(result!.url).toBe("http://localhost:3000/api/test");
    });

    it("preserves query parameters", () => {
      const req = mockReq("/proxy/https://api.example.com/v1/test?key=value&foo=bar");
      const result = resolveTarget(req);
      expect(result).not.toBeNull();
      expect(result!.url).toContain("key=value");
      expect(result!.url).toContain("foo=bar");
    });

    it("returns null for invalid URL after /proxy/", () => {
      const req = mockReq("/proxy/not-a-url");
      const result = resolveTarget(req);
      expect(result).toBeNull();
    });
  });

  describe("header mode", () => {
    it("resolves using X-Target-URL header", () => {
      const req = mockReq("/v1/chat/completions", {
        "x-target-url": "https://api.openai.com",
      });
      const result = resolveTarget(req);
      expect(result).not.toBeNull();
      expect(result!.url).toBe("https://api.openai.com/v1/chat/completions");
    });

    it("returns null when X-Target-URL is invalid", () => {
      const req = mockReq("/v1/test", { "x-target-url": "not-a-url" });
      const result = resolveTarget(req);
      expect(result).toBeNull();
    });
  });

  describe("no target", () => {
    it("returns null when no target can be resolved", () => {
      const req = mockReq("/v1/chat/completions");
      const result = resolveTarget(req);
      expect(result).toBeNull();
    });

    it("returns null for health check endpoint", () => {
      const req = mockReq("/health");
      const result = resolveTarget(req);
      expect(result).toBeNull();
    });
  });
});
