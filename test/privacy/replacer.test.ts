import { describe, expect, it } from "vitest";
import { PrivacyReplacer } from "../../src/privacy/replacer.js";
import type { DetectionMatch, RiskLevel } from "../../src/privacy/types.js";

function makeMatch(
  type: string,
  content: string,
  start: number,
  riskLevel: RiskLevel = "high",
): DetectionMatch {
  return {
    type,
    content,
    start,
    end: start + content.length,
    riskLevel,
    description: `test ${type}`,
  };
}

describe("PrivacyReplacer", () => {
  describe("replaceAll", () => {
    it("replaces email addresses", () => {
      const replacer = new PrivacyReplacer("test-session");
      const text = "Contact user@gmail.com for info";
      const match = makeMatch("email", "user@gmail.com", 8);
      const { replaced } = replacer.replaceAll(text, [match]);
      expect(replaced).not.toContain("user@gmail.com");
      expect(replaced).toContain("@example.net");
    });

    it("handles multiple matches", () => {
      const replacer = new PrivacyReplacer("test-session");
      const text = "email: a@b.com phone: 13800001111";
      const matches = [makeMatch("email", "a@b.com", 7), makeMatch("phone_cn", "13800001111", 22)];
      const { replaced } = replacer.replaceAll(text, matches);
      expect(replaced).not.toContain("a@b.com");
      expect(replaced).not.toContain("13800001111");
    });
  });

  describe("idempotency", () => {
    it("returns same replacement for same original", () => {
      const replacer = new PrivacyReplacer("test-session");
      const match1 = makeMatch("email", "same@test.com", 0);
      const match2 = makeMatch("email", "same@test.com", 5);

      const { replaced: r1 } = replacer.replaceAll("same@test.com", [match1]);
      const { replaced: r2, newMappings } = replacer.replaceAll("xxx same@test.com", [match2]);

      expect(r2).toContain(r1);
      expect(newMappings).toHaveLength(0);
    });
  });

  describe("restore", () => {
    it("restores replaced text to original", () => {
      const replacer = new PrivacyReplacer("test-session");
      const original = "Send to user@example.com please";
      const match = makeMatch("email", "user@example.com", 8);
      const { replaced } = replacer.replaceAll(original, [match]);

      const restored = replacer.restore(replaced);
      expect(restored).toBe(original);
    });

    it("handles text with no replacements", () => {
      const replacer = new PrivacyReplacer("test-session");
      expect(replacer.restore("no replacements here")).toBe("no replacements here");
    });
  });

  describe("loadMappings", () => {
    it("loads previously saved mappings", () => {
      const replacer = new PrivacyReplacer("test-session");
      const match = makeMatch("email", "old@test.com", 0);
      const { newMappings } = replacer.replaceAll("old@test.com", [match]);

      const replacer2 = new PrivacyReplacer("test-session");
      replacer2.loadMappings(newMappings);
      const restored = replacer2.restore(newMappings[0].replacement);
      expect(restored).toBe("old@test.com");
    });
  });

  describe("clear", () => {
    it("clears all mappings", () => {
      const replacer = new PrivacyReplacer("test-session");
      const match = makeMatch("email", "test@test.com", 0);
      replacer.replaceAll("test@test.com", [match]);
      replacer.clear();
      expect(replacer.getMappings()).toHaveLength(0);
    });
  });
});
