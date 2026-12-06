import { describe, expect, it } from "vitest";
import { PrivacyDetector } from "../../src/privacy/detector.js";

describe("PrivacyDetector", () => {
  const detector = new PrivacyDetector("extended");

  describe("email detection", () => {
    it("detects email addresses", () => {
      const result = detector.detect("Contact me at user@gmail.com for details");
      expect(result.hasPrivacyRisk).toBe(true);
      expect(result.matches).toHaveLength(1);
      expect(result.matches[0].type).toBe("email");
      expect(result.matches[0].content).toBe("user@gmail.com");
    });

    it("detects multiple emails", () => {
      const result = detector.detect("Send to alice@test.com and bob@example.org");
      expect(result.matches.filter((m) => m.type === "email")).toHaveLength(2);
    });
  });

  describe("phone detection", () => {
    it("detects China mainland phone numbers", () => {
      const result = detector.detect("My phone is 13812345678");
      expect(result.hasPrivacyRisk).toBe(true);
      const phoneMatches = result.matches.filter((m) => m.type === "phone_cn");
      expect(phoneMatches).toHaveLength(1);
    });
  });

  describe("API key detection", () => {
    it("detects OpenAI API keys", () => {
      const result = detector.detect("Use key: sk-proj1234567890abcdefghijklm");
      expect(result.hasPrivacyRisk).toBe(true);
      expect(result.matches.some((m) => m.type === "openai_api_key")).toBe(true);
    });

    it("detects GitHub tokens", () => {
      const result = detector.detect("ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij");
      expect(result.hasPrivacyRisk).toBe(true);
      expect(result.matches.some((m) => m.type === "github_token")).toBe(true);
    });

    it("detects AWS access keys", () => {
      const result = detector.detect("AKIAIOSFODNN7EXAMPLE");
      expect(result.hasPrivacyRisk).toBe(true);
      expect(result.matches.some((m) => m.type === "aws_access_key")).toBe(true);
    });
  });

  describe("password detection", () => {
    it("detects password assignments", () => {
      const result = detector.detect("password=MyS3cretPass123");
      expect(result.hasPrivacyRisk).toBe(true);
      const pwdMatches = result.matches.filter(
        (m) => m.type === "password_assignment" || m.type === "env_password",
      );
      expect(pwdMatches.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("database URL detection", () => {
    it("detects MySQL connection strings", () => {
      const result = detector.detect("mysql://root:password123@localhost/mydb");
      expect(result.hasPrivacyRisk).toBe(true);
      expect(result.matches.some((m) => m.type === "database_url_mysql")).toBe(true);
    });
  });

  describe("edge cases", () => {
    it("handles empty text", () => {
      const result = detector.detect("");
      expect(result.hasPrivacyRisk).toBe(false);
      expect(result.matches).toHaveLength(0);
    });

    it("handles text without sensitive content", () => {
      const result = detector.detect("Hello, this is a normal message.");
      expect(result.hasPrivacyRisk).toBe(false);
    });
  });
});
