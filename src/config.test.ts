import { describe, it, expect } from "@jest/globals";
import { resolveConfig, normalizeE164 } from "./config";

describe("resolveConfig", () => {
  it("returns defaults for empty input", () => {
    const cfg = resolveConfig(undefined);
    expect(cfg.webhookPort).toBe(3336);
    expect(cfg.webhookPath).toBe("/sms/inbound");
    expect(cfg.textChunkLimit).toBe(1600);
    expect(cfg.dmPolicy).toBe("allowlist");
    expect(cfg.allowFrom).toEqual([]);
    expect(cfg.enabled).toBe(true);
  });

  it("resolves explicit values", () => {
    const cfg = resolveConfig({
      accountSid: "AC123",
      authToken: "tok",
      phoneNumber: "+15551234567",
      webhookPort: 4000,
      webhookPath: "/custom",
      dmPolicy: "open",
      allowFrom: ["+15559999999"],
      textChunkLimit: 500,
    });
    expect(cfg.accountSid).toBe("AC123");
    expect(cfg.authToken).toBe("tok");
    expect(cfg.phoneNumber).toBe("+15551234567");
    expect(cfg.webhookPort).toBe(4000);
    expect(cfg.webhookPath).toBe("/custom");
    expect(cfg.dmPolicy).toBe("open");
    expect(cfg.allowFrom).toEqual(["+15559999999"]);
    expect(cfg.textChunkLimit).toBe(500);
  });

  it("handles enabled=false", () => {
    const cfg = resolveConfig({ enabled: false });
    expect(cfg.enabled).toBe(false);
  });
});

describe("normalizeE164", () => {
  it("returns already-normalized numbers", () => {
    expect(normalizeE164("+15551234567")).toBe("+15551234567");
  });

  it("adds +1 for 10-digit US numbers", () => {
    expect(normalizeE164("5551234567")).toBe("+15551234567");
  });

  it("strips non-numeric characters", () => {
    expect(normalizeE164("(555) 123-4567")).toBe("+15551234567");
  });

  it("adds + for bare international numbers", () => {
    expect(normalizeE164("447911123456")).toBe("+447911123456");
  });
});
