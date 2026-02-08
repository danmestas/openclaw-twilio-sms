import {
  parseInboundMessage,
  splitMessage,
  validateTwilioSignature,
  sendSms,
} from "./twilio";
import crypto from "node:crypto";
import { jest, describe, it, expect, beforeEach } from "@jest/globals";

// Mock global fetch
const mockFetch = jest.fn<any>();
(global as any).fetch = mockFetch;

beforeEach(() => {
  mockFetch.mockReset();
});

describe("parseInboundMessage", () => {
  it("parses a standard inbound SMS", () => {
    const msg = parseInboundMessage({
      MessageSid: "SM123",
      From: "+15551234567",
      To: "+15559876543",
      Body: "Hello world",
      NumMedia: "0",
    });
    expect(msg).toEqual({
      messageSid: "SM123",
      from: "+15551234567",
      to: "+15559876543",
      body: "Hello world",
      numMedia: 0,
      mediaUrls: [],
      mediaTypes: [],
    });
  });

  it("parses MMS with media", () => {
    const msg = parseInboundMessage({
      MessageSid: "MM456",
      From: "+15551234567",
      To: "+15559876543",
      Body: "Check this out",
      NumMedia: "2",
      MediaUrl0: "https://api.twilio.com/media/0",
      MediaContentType0: "image/jpeg",
      MediaUrl1: "https://api.twilio.com/media/1",
      MediaContentType1: "image/png",
    });
    expect(msg).not.toBeNull();
    expect(msg!.numMedia).toBe(2);
    expect(msg!.mediaUrls).toEqual([
      "https://api.twilio.com/media/0",
      "https://api.twilio.com/media/1",
    ]);
    expect(msg!.mediaTypes).toEqual(["image/jpeg", "image/png"]);
  });

  it("returns null for missing From", () => {
    expect(parseInboundMessage({ MessageSid: "SM1", Body: "hi" })).toBeNull();
  });

  it("returns null for missing MessageSid", () => {
    expect(parseInboundMessage({ From: "+1555", Body: "hi" })).toBeNull();
  });

  it("handles SmsSid fallback", () => {
    const msg = parseInboundMessage({
      SmsSid: "SM789",
      From: "+15551234567",
      Body: "test",
      NumMedia: "0",
    });
    expect(msg).not.toBeNull();
    expect(msg!.messageSid).toBe("SM789");
  });

  it("handles empty body", () => {
    const msg = parseInboundMessage({
      MessageSid: "SM1",
      From: "+15551234567",
      NumMedia: "0",
    });
    expect(msg).not.toBeNull();
    expect(msg!.body).toBe("");
  });
});

describe("splitMessage", () => {
  it("returns single message for short text", () => {
    expect(splitMessage("Hello", 1600)).toEqual(["Hello"]);
  });

  it("splits long messages with continuation markers", () => {
    const long = "A".repeat(3000);
    const chunks = splitMessage(long, 1600);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]).toContain("(1/");
    expect(chunks[chunks.length - 1]).toMatch(/\(\d+\/\d+\)$/);
  });

  it("splits at word boundaries", () => {
    const text = "word ".repeat(400); // ~2000 chars
    const chunks = splitMessage(text, 1600);
    expect(chunks.length).toBe(2);
    // Each chunk should have a continuation marker
    expect(chunks[0]).toMatch(/\(1\/2\)$/);
    expect(chunks[1]).toMatch(/\(2\/2\)$/);
  });

  it("handles exact-limit text", () => {
    const text = "A".repeat(1600);
    expect(splitMessage(text, 1600)).toEqual([text]);
  });
});

describe("validateTwilioSignature", () => {
  const authToken = "test_auth_token_12345";

  function computeSignature(url: string, params: Record<string, string>): string {
    const sortedKeys = Object.keys(params).sort();
    let data = url;
    for (const key of sortedKeys) {
      data += key + params[key];
    }
    return crypto.createHmac("sha1", authToken).update(data, "utf-8").digest("base64");
  }

  it("validates a correct signature", () => {
    const url = "https://example.com/sms/inbound";
    const params = { From: "+15551234567", Body: "Hello" };
    const sig = computeSignature(url, params);
    expect(validateTwilioSignature(authToken, url, params, sig)).toBe(true);
  });

  it("rejects an incorrect signature", () => {
    const url = "https://example.com/sms/inbound";
    const params = { From: "+15551234567", Body: "Hello" };
    expect(validateTwilioSignature(authToken, url, params, "badsig==")).toBe(false);
  });

  it("validates with multiple params sorted", () => {
    const url = "https://example.com/sms";
    const params = { Body: "test", From: "+1555", To: "+1666", MessageSid: "SM1" };
    const sig = computeSignature(url, params);
    expect(validateTwilioSignature(authToken, url, params, sig)).toBe(true);
  });
});

describe("sendSms", () => {
  it("sends an SMS successfully", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sid: "SM12345" }),
    });

    const result = await sendSms({
      accountSid: "AC123",
      authToken: "tok",
      from: "+15551111111",
      to: "+15552222222",
      body: "Hello",
    });

    expect(result.ok).toBe(true);
    expect(result.sid).toBe("SM12345");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, opts] = mockFetch.mock.calls[0] as any[];
    expect(url).toContain("AC123/Messages.json");
    expect(opts.method).toBe("POST");
  });

  it("includes statusCallback when provided", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sid: "SM999" }),
    });

    await sendSms({
      accountSid: "AC123",
      authToken: "tok",
      from: "+15551111111",
      to: "+15552222222",
      body: "Hello",
      statusCallback: "https://example.com/status",
    });

    const body = (mockFetch.mock.calls[0] as any[])[1].body;
    expect(body).toContain("StatusCallback");
  });

  it("handles API errors", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ message: "Invalid To number" }),
    });

    const result = await sendSms({
      accountSid: "AC123",
      authToken: "tok",
      from: "+15551111111",
      to: "bad",
      body: "Hello",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("Invalid To number");
  });

  it("handles network errors", async () => {
    mockFetch.mockRejectedValueOnce(new Error("network error"));

    const result = await sendSms({
      accountSid: "AC123",
      authToken: "tok",
      from: "+15551111111",
      to: "+15552222222",
      body: "Hello",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("network error");
  });
});
