/**
 * Twilio SMS channel plugin definition for OpenClaw.
 */
import type { ChannelPlugin } from "openclaw/plugin-sdk";
import { resolveConfig, normalizeE164, type TwilioSmsConfig } from "./config.js";
import { sendSms, splitMessage } from "./twilio.js";

type ResolvedTwilioAccount = {
  accountId: string;
  name: string;
  enabled: boolean;
  configured: boolean;
  config: TwilioSmsConfig;
};

const meta = {
  id: "twilio-sms",
  label: "Twilio SMS",
  selectionLabel: "Twilio SMS",
  docsPath: "/channels/twilio-sms",
  docsLabel: "twilio-sms",
  blurb: "Two-way SMS via Twilio REST API.",
  aliases: ["sms"],
  order: 80,
};

export const twilioSmsPlugin: ChannelPlugin<ResolvedTwilioAccount> = {
  id: "twilio-sms",
  meta,
  capabilities: {
    chatTypes: ["direct"],
  },
  config: {
    listAccountIds: () => ["default"],
    resolveAccount: (cfg) => {
      const pluginCfg = resolveConfig(
        (cfg as any).plugins?.entries?.["twilio-sms"]?.config,
      );
      return {
        accountId: "default",
        name: "Twilio SMS",
        enabled: pluginCfg.enabled !== false,
        configured: Boolean(pluginCfg.accountSid && pluginCfg.authToken && pluginCfg.phoneNumber),
        config: pluginCfg,
      };
    },
  },
  security: {
    resolveDmPolicy: ({ account }) => ({
      policy: account.config.dmPolicy ?? "allowlist",
      allowFrom: (account.config.allowFrom ?? []).map(normalizeE164),
      policyPath: "plugins.entries.twilio-sms.config.dmPolicy",
      allowFromPath: "plugins.entries.twilio-sms.config",
      approveHint: 'openclaw pairing approve twilio-sms <CODE>',
      normalizeEntry: (raw) => normalizeE164(raw),
    }),
  },
  outbound: {
    deliveryMode: "direct",
    textChunkLimit: 1600,
    resolveTarget: ({ to }) => {
      const trimmed = to?.trim();
      if (!trimmed) {
        return { ok: false, error: new Error("SMS requires a phone number target") };
      }
      return { ok: true, to: normalizeE164(trimmed) };
    },
    sendText: async ({ cfg, to, text }) => {
      const pluginCfg = resolveConfig(
        (cfg as any).plugins?.entries?.["twilio-sms"]?.config,
      );
      const chunks = splitMessage(text, pluginCfg.textChunkLimit ?? 1600);
      let lastSid = "";
      for (const chunk of chunks) {
        const result = await sendSms({
          accountSid: pluginCfg.accountSid,
          authToken: pluginCfg.authToken,
          from: pluginCfg.phoneNumber,
          to,
          body: chunk,
        });
        if (!result.ok) {
          return { channel: "twilio-sms", ok: false, error: result.error };
        }
        lastSid = result.sid ?? "";
      }
      return { channel: "twilio-sms", ok: true, messageId: lastSid };
    },
  },
  pairing: {
    idLabel: "phoneNumber",
    normalizeAllowEntry: (entry) => normalizeE164(entry),
    notifyApproval: async ({ cfg, id }) => {
      const pluginCfg = resolveConfig(
        (cfg as any).plugins?.entries?.["twilio-sms"]?.config,
      );
      await sendSms({
        accountSid: pluginCfg.accountSid,
        authToken: pluginCfg.authToken,
        from: pluginCfg.phoneNumber,
        to: id,
        body: "✅ You've been approved! You can now chat with the assistant via SMS.",
      });
    },
  },
  gateway: {
    startAccount: async (ctx) => {
      ctx.log?.info("[twilio-sms] channel started — waiting for inbound webhooks");
      ctx.setStatus({ accountId: "default" });
      // Webhook handler is registered via registerHttpHandler, nothing else to do
      return new Promise(() => {}); // keep alive
    },
  },
};
