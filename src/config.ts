/**
 * Twilio SMS plugin configuration types.
 */
export interface TwilioSmsConfig {
  enabled?: boolean;
  accountSid: string;
  authToken: string;
  phoneNumber: string;
  webhookPort?: number;
  webhookPath?: string;
  publicUrl?: string;
  dmPolicy?: "pairing" | "allowlist" | "open" | "disabled";
  allowFrom?: string[];
  textChunkLimit?: number;
  statusCallbackPath?: string;
}

export function resolveConfig(pluginConfig: Record<string, unknown> | undefined): TwilioSmsConfig {
  const cfg = pluginConfig ?? {};
  return {
    enabled: cfg.enabled !== false,
    accountSid: String(cfg.accountSid ?? ""),
    authToken: String(cfg.authToken ?? ""),
    phoneNumber: String(cfg.phoneNumber ?? ""),
    webhookPort: typeof cfg.webhookPort === "number" ? cfg.webhookPort : 3336,
    webhookPath: String(cfg.webhookPath ?? "/sms/inbound"),
    publicUrl: typeof cfg.publicUrl === "string" ? cfg.publicUrl : undefined,
    dmPolicy: (cfg.dmPolicy as TwilioSmsConfig["dmPolicy"]) ?? "allowlist",
    allowFrom: Array.isArray(cfg.allowFrom) ? cfg.allowFrom.map(String) : [],
    textChunkLimit: typeof cfg.textChunkLimit === "number" ? cfg.textChunkLimit : 1600,
    statusCallbackPath: String(cfg.statusCallbackPath ?? "/sms/status"),
  };
}

/** Normalize a phone number to E.164 format (best effort). */
export function normalizeE164(phone: string): string {
  const stripped = phone.replace(/[^+\d]/g, "");
  if (stripped.startsWith("+")) return stripped;
  if (stripped.length === 10) return `+1${stripped}`;
  return `+${stripped}`;
}
