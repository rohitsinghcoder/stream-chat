import { describe, expect, it } from "vitest";
import {
  generateSecureHexToken,
  sha256Hex,
  timingSafeEqualStrings,
} from "../src/worker/security";

describe("Worker Web Crypto security helpers", () => {
  it("generates unique cryptographically random hex tokens", () => {
    const a = generateSecureHexToken(24);
    const b = generateSecureHexToken(24);
    expect(a).toHaveLength(48);
    expect(b).toHaveLength(48);
    expect(a).not.toBe(b);
  });

  it("produces deterministic SHA-256 hex hashes", async () => {
    const h1 = await sha256Hex("stream-chat-secret");
    const h2 = await sha256Hex("stream-chat-secret");
    const h3 = await sha256Hex("different-secret");
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("performs constant-time equality checks safely for equal, unequal, and empty strings", async () => {
    expect(await timingSafeEqualStrings("abc123", "abc123")).toBe(true);
    expect(await timingSafeEqualStrings("abc123", "abc124")).toBe(false);
    expect(await timingSafeEqualStrings("short", "much-longer-token")).toBe(false);
    expect(await timingSafeEqualStrings("", "")).toBe(false);
  });
});
