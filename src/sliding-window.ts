/**
 * SSE sliding window restorer — handles placeholders that span chunk boundaries.
 */

import type { PrivacyReplacer } from "./privacy/index.js";

export class SlidingWindowRestorer {
  private buffer = "";
  private maxReplacementLen: number;
  private replacer: PrivacyReplacer;

  constructor(replacer: PrivacyReplacer) {
    this.replacer = replacer;
    this.maxReplacementLen = replacer.getMaxReplacementLength();
  }

  /** Process a chunk of SSE data, returning the safe-to-emit portion. */
  processChunk(chunk: string): string {
    // Refresh max replacement length in case new mappings were added.
    this.maxReplacementLen = this.replacer.getMaxReplacementLength();

    if (this.maxReplacementLen === 0) {
      // No mappings exist — pass through directly.
      return chunk;
    }

    this.buffer += chunk;
    const restored = this.replacer.restore(this.buffer);

    // Keep tail (maxReplacementLen - 1) chars to prevent truncated placeholder restoration.
    const safeLen = Math.max(0, restored.length - this.maxReplacementLen + 1);
    const emit = restored.slice(0, safeLen);
    this.buffer = restored.slice(safeLen);
    return emit;
  }

  /** Flush remaining buffer (call when stream ends). */
  flush(): string {
    if (this.buffer.length === 0) return "";
    const restored = this.replacer.restore(this.buffer);
    this.buffer = "";
    return restored;
  }
}
