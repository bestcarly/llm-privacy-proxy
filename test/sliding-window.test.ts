import { describe, expect, it } from "vitest";
import { SlidingWindowRestorer } from "../src/sliding-window.js";
import { PrivacyReplacer } from "../src/privacy/index.js";
import type { DetectionMatch } from "../src/privacy/index.js";

function makeMatch(type: string, content: string, start: number): DetectionMatch {
  return {
    type,
    content,
    start,
    end: start + content.length,
    riskLevel: "high",
    description: `test ${type}`,
  };
}

describe("SlidingWindowRestorer", () => {
  it("restores a placeholder within a single chunk", () => {
    const replacer = new PrivacyReplacer("test");
    const match = makeMatch("email", "user@test.com", 0);
    const { replaced } = replacer.replaceAll("user@test.com", [match]);

    const restorer = new SlidingWindowRestorer(replacer);
    const output = restorer.processChunk(`data: hello ${replaced} world\n\n`);
    const flushed = restorer.flush();
    const full = output + flushed;

    expect(full).toContain("user@test.com");
    expect(full).not.toContain("pf_e");
  });

  it("restores a placeholder split across two chunks", () => {
    const replacer = new PrivacyReplacer("test");
    const match = makeMatch("email", "alice@example.com", 0);
    const { replaced } = replacer.replaceAll("alice@example.com", [match]);

    // Split the replacement in the middle
    const mid = Math.floor(replaced.length / 2);
    const chunk1 = `data: ${replaced.slice(0, mid)}`;
    const chunk2 = `${replaced.slice(mid)} end\n\n`;

    const restorer = new SlidingWindowRestorer(replacer);
    const out1 = restorer.processChunk(chunk1);
    const out2 = restorer.processChunk(chunk2);
    const flushed = restorer.flush();
    const full = out1 + out2 + flushed;

    expect(full).toContain("alice@example.com");
  });

  it("passes through when no mappings exist", () => {
    const replacer = new PrivacyReplacer("test");
    const restorer = new SlidingWindowRestorer(replacer);

    const chunk = "data: hello world\n\n";
    const output = restorer.processChunk(chunk);
    expect(output).toBe(chunk);
  });

  it("handles multiple chunks with multiple replacements", () => {
    const replacer = new PrivacyReplacer("test");
    const match1 = makeMatch("email", "a@b.com", 0);
    const match2 = makeMatch("phone_cn", "13800001111", 0);
    const { replaced: r1 } = replacer.replaceAll("a@b.com", [match1]);
    const { replaced: r2 } = replacer.replaceAll("13800001111", [match2]);

    const restorer = new SlidingWindowRestorer(replacer);
    const out1 = restorer.processChunk(`data: ${r1} `);
    const out2 = restorer.processChunk(`and ${r2}\n\n`);
    const flushed = restorer.flush();
    const full = out1 + out2 + flushed;

    expect(full).toContain("a@b.com");
    expect(full).toContain("13800001111");
  });

  it("flush returns empty string when buffer is empty", () => {
    const replacer = new PrivacyReplacer("test");
    const restorer = new SlidingWindowRestorer(replacer);
    expect(restorer.flush()).toBe("");
  });
});
