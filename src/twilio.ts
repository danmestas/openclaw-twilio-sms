/**
 * Twilio REST API client for sending SMS and validating signatures.
 */
import crypto from "node:crypto";
import { normalizeE164 } from "./config.js";

export interface SendSmsParams {
  accountSid: string;
  authToken: string;
  from: string;
  to: string;
  body: string;
  statusCallback?: string;
}

export interface SendSmsResult {
  ok: boolean;
  sid?: string;
  error?: string;
}

/**
 * Send an SMS via the Twilio REST API.
 */
export async function sendSms(params: SendSmsParams): Promise<SendSmsResult> {
  const { accountSid, authToken, from, to, body, statusCallback } = params;
  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;

  const formData = new URLSearchParams();
  formData.set("From", from);
  formData.set("To", to);
  formData.set("Body", body);
  if (statusCallback) {
    formData.set("StatusCallback", statusCallback);
  }

  const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
    });

    const json = (await res.json()) as Record<string, unknown>;

    if (res.ok) {
      return { ok: true, sid: String(json.sid ?? "") };
    }
    return {
      ok: false,
      error: String(json.message ?? json.error_message ?? `HTTP ${res.status}`),
    };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

/**
 * Split a long message into chunks at the given limit with continuation markers.
 */
export function splitMessage(text: string, limit: number = 1600): string[] {
  if (text.length <= limit) return [text];

  const chunks: string[] = [];
  const effectiveLimit = limit - 20; // room for " (1/3)" markers
  let remaining = text;
  const totalEstimate = Math.ceil(text.length / effectiveLimit);

  while (remaining.length > 0) {
    if (remaining.length <= limit) {
      chunks.push(remaining);
      break;
    }
    // Find a good split point (newline or space)
    let splitAt = effectiveLimit;
    const newlineIdx = remaining.lastIndexOf("\n", effectiveLimit);
    const spaceIdx = remaining.lastIndexOf(" ", effectiveLimit);
    if (newlineIdx > effectiveLimit * 0.5) {
      splitAt = newlineIdx + 1;
    } else if (spaceIdx > effectiveLimit * 0.5) {
      splitAt = spaceIdx + 1;
    }
    chunks.push(remaining.slice(0, splitAt).trimEnd());
    remaining = remaining.slice(splitAt).trimStart();
  }

  if (chunks.length > 1) {
    return chunks.map((chunk, i) => `${chunk} (${i + 1}/${chunks.length})`);
  }
  return chunks;
}

/**
 * Validate a Twilio webhook request signature.
 * @see https://www.twilio.com/docs/usage/security#validating-requests
 */
export function validateTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string,
): boolean {
  // Build the data string: URL + sorted param key/values
  const sortedKeys = Object.keys(params).sort();
  let data = url;
  for (const key of sortedKeys) {
    data += key + params[key];
  }

  const expected = crypto
    .createHmac("sha1", authToken)
    .update(data, "utf-8")
    .digest("base64");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature, "base64"),
      Buffer.from(expected, "base64"),
    );
  } catch {
    return false;
  }
}

/**
 * Parse Twilio webhook form body into a structured object.
 */
export interface TwilioInboundMessage {
  messageSid: string;
  from: string;
  to: string;
  body: string;
  numMedia: number;
  mediaUrls: string[];
  mediaTypes: string[];
}

export function parseInboundMessage(params: Record<string, string>): TwilioInboundMessage | null {
  const from = params.From?.trim();
  const to = params.To?.trim();
  const body = params.Body ?? "";
  const messageSid = params.MessageSid ?? params.SmsSid ?? "";

  if (!from || !messageSid) return null;

  const numMedia = parseInt(params.NumMedia ?? "0", 10);
  const mediaUrls: string[] = [];
  const mediaTypes: string[] = [];
  for (let i = 0; i < numMedia; i++) {
    const url = params[`MediaUrl${i}`];
    const type = params[`MediaContentType${i}`];
    if (url) mediaUrls.push(url);
    if (type) mediaTypes.push(type);
  }

  return {
    messageSid,
    from: normalizeE164(from),
    to: normalizeE164(to ?? ""),
    body,
    numMedia,
    mediaUrls,
    mediaTypes,
  };
}
