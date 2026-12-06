import { describe, expect, it, afterEach } from "vitest";
import { SessionManager } from "../src/session-manager.js";
import type { ProxyConfig } from "../src/types.js";

const testConfig: ProxyConfig = {
  port: 8990,
  host: "127.0.0.1",
  rules: "basic",
  sessionTtlMs: 1000,
  logLevel: "error",
  logReplacements: false,
};

describe("SessionManager", () => {
  let manager: SessionManager;

  afterEach(() => {
    manager?.destroy();
  });

  it("creates a new session", () => {
    manager = new SessionManager(testConfig);
    const session = manager.getOrCreate("test-1");
    expect(session.id).toBe("test-1");
    expect(session.detector).toBeDefined();
    expect(session.replacer).toBeDefined();
    expect(manager.size).toBe(1);
  });

  it("returns the same session for the same ID", () => {
    manager = new SessionManager(testConfig);
    const s1 = manager.getOrCreate("test-1");
    const s2 = manager.getOrCreate("test-1");
    expect(s1).toBe(s2);
    expect(manager.size).toBe(1);
  });

  it("creates separate sessions for different IDs", () => {
    manager = new SessionManager(testConfig);
    manager.getOrCreate("test-1");
    manager.getOrCreate("test-2");
    expect(manager.size).toBe(2);
  });

  it("resolves session ID from X-Privacy-Session header", () => {
    manager = new SessionManager(testConfig);
    const id = manager.resolveSessionId(
      { "x-privacy-session": "custom-session" },
      "https://api.openai.com",
    );
    expect(id).toBe("custom-session");
  });

  it("derives session ID from authorization + origin", () => {
    manager = new SessionManager(testConfig);
    const id1 = manager.resolveSessionId(
      { authorization: "Bearer sk-xxx" },
      "https://api.openai.com",
    );
    const id2 = manager.resolveSessionId(
      { authorization: "Bearer sk-xxx" },
      "https://api.openai.com",
    );
    const id3 = manager.resolveSessionId(
      { authorization: "Bearer sk-yyy" },
      "https://api.openai.com",
    );

    expect(id1).toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id1).toHaveLength(16);
  });
});
