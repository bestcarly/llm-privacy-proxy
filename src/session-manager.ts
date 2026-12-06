/**
 * Session manager — creates, retrieves, and expires privacy sessions.
 */

import { createHash } from "node:crypto";
import { PrivacyDetector, PrivacyReplacer } from "./privacy/index.js";
import type { PrivacySession, ProxyConfig } from "./types.js";

export class SessionManager {
  private sessions = new Map<string, PrivacySession>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;
  private ttlMs: number;
  private rules: string;

  constructor(config: ProxyConfig) {
    this.ttlMs = config.sessionTtlMs;
    this.rules = config.rules;
    this.cleanupTimer = setInterval(() => this.cleanup(), 60_000);
    // Allow Node to exit even if timer is active.
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  /** Get or create a session by ID. */
  getOrCreate(sessionId: string): PrivacySession {
    let session = this.sessions.get(sessionId);
    if (session) {
      session.lastAccessedAt = Date.now();
      return session;
    }

    session = {
      id: sessionId,
      detector: new PrivacyDetector(this.rules),
      replacer: new PrivacyReplacer(sessionId),
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
    };
    this.sessions.set(sessionId, session);
    return session;
  }

  /** Derive a session ID from request headers. */
  resolveSessionId(headers: Record<string, string | string[] | undefined>, targetOrigin: string): string {
    const explicit = headers["x-privacy-session"];
    if (explicit) return Array.isArray(explicit) ? explicit[0] : explicit;

    const auth = headers["authorization"] ?? "";
    const authStr = Array.isArray(auth) ? auth[0] : auth;
    return createHash("sha256").update(`${targetOrigin}:${authStr}`).digest("hex").slice(0, 16);
  }

  /** Remove expired sessions. */
  private cleanup(): void {
    const now = Date.now();
    for (const [id, session] of this.sessions) {
      if (now - session.lastAccessedAt > this.ttlMs) {
        this.sessions.delete(id);
      }
    }
  }

  /** Get session count (for testing/monitoring). */
  get size(): number {
    return this.sessions.size;
  }

  /** Destroy the manager and clear timers. */
  destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.sessions.clear();
  }
}
