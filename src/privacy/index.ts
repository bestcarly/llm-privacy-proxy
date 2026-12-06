export { PrivacyDetector } from "./detector.js";
export { PrivacyReplacer } from "./replacer.js";
export { BASIC_RULES, EXTENDED_RULES, resolveRules } from "./rules.js";
export {
  loadCustomRules,
  processCustomRulesConfig,
  registerNamedValidator,
  getNamedValidators,
  validateUserRule,
  validateRegexSafety,
} from "./custom-rules.js";
export type { RuleValidationError, CustomRulesResult } from "./custom-rules.js";
export type {
  CustomRulesConfig,
  DetectionMatch,
  FilterResult,
  PrivacyMapping,
  PrivacyRule,
  RiskLevel,
  RuleContext,
  UserDefinedRule,
} from "./types.js";
