/**
 * HTTP webhook handler for inbound Twilio SMS and status callbacks.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import {
  createReplyPrefixOptions,
  resolveAckReaction,
} from "openclaw/plugin-sdk";
import { resolveConfig, normalizeE164, type TwilioSmsConfig } from "./config.js";
import {
  parseInboundMessage,
  sendSms,
  splitMessage,
  validateTwilioSignature,
} from "./twilio.js";
import { getTwilioSmsRuntime } from "./runtime.js";

/** Read URL-encoded body from request. */
function readFormBody(req: IncomingMessage): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    const MAX = 512 * 1024;
    req.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX) {
        req.destroy();
        reject(new Error("payload too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf-8");
      const params: Record<string, string> = {};
      for (const pair of raw.split("&")) {
        const [key, ...rest] = pair.split("=");
        if (key) {
          params[decodeURIComponent(key)] = decodeURIComponent(rest.join("="));
        }
      }
      resolve(params);
    });
    req.on("error", reject);
  });
}

/**
 * Create the webhook HTTP handler for Twilio inbound SMS.
 */
export function createWebhookHandler(api: OpenClawPluginApi) {
  return async function handleTwilioWebhook(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<boolean> {
    const cfg = resolveConfig(api.pluginConfig);
    const url = new URL(req.url ?? "/", "http://localhost");
    const pathname = url.pathname;

    // Match inbound webhook path
    const inboundPath = cfg.webhookPath ?? "/sms/inbound";
    const statusPath = cfg.statusCallbackPath ?? "/sms/status";

    if (pathname !== inboundPath && pathname !== statusPath) {
      return false; // not our route
    }

    if (req.method !== "POST") {
      res.statusCode = 405;
      res.setHeader("Allow", "POST");
      res.end("Method Not Allowed");
      return true;
    }

    // Parse form body
    let params: Record<string, string>;
    try {
      params = await readFormBody(req);
    } catch {
      res.statusCode = 400;
      res.end("Bad Request");
      return true;
    }

    // Status callback handling
    if (pathname === statusPath) {
      const sid = params.MessageSid ?? "";
      const status = params.MessageStatus ?? "";
      api.logger.info(`[twilio-sms] delivery status: ${sid} → ${status}`);
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/xml");
      res.end("<Response></Response>");
      return true;
    }

    // Validate signature if authToken is set
    if (cfg.authToken && cfg.publicUrl) {
      const sig = req.headers["x-twilio-signature"];
      if (typeof sig === "string") {
        const fullUrl = cfg.publicUrl.replace(/\/$/, "") + inboundPath;
        const valid = validateTwilioSignature(cfg.authToken, fullUrl, params, sig);
        if (!valid) {
          api.logger.warn("[twilio-sms] invalid Twilio signature — rejecting");
          res.statusCode = 403;
          res.end("Forbidden");
          return true;
        }
      }
    }

    // Parse inbound message
    const message = parseInboundMessage(params);
    if (!message) {
      api.logger.warn("[twilio-sms] could not parse inbound message");
      res.statusCode = 400;
      res.end("Bad Request");
      return true;
    }

    api.logger.info(`[twilio-sms] inbound from=${message.from} body="${message.body.slice(0, 50)}..."`);

    // Respond with empty TwiML immediately (don't make Twilio wait)
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/xml");
    res.end("<Response></Response>");

    // Process the message asynchronously
    processInbound(api, cfg, message).catch((err) => {
      api.logger.error(`[twilio-sms] inbound processing error: ${String(err)}`);
    });

    return true;
  };
}

/**
 * Process an inbound SMS message — check access, route to agent, dispatch reply.
 */
async function processInbound(
  api: OpenClawPluginApi,
  cfg: TwilioSmsConfig,
  message: ReturnType<typeof parseInboundMessage> & {},
): Promise<void> {
  const runtime = getTwilioSmsRuntime();
  const core = runtime.channel;

  // Access control
  const dmPolicy = cfg.dmPolicy ?? "allowlist";
  if (dmPolicy === "disabled") {
    api.logger.info(`[twilio-sms] DM disabled, dropping from ${message.from}`);
    return;
  }

  const storeAllowFrom = await core.pairing.readAllowFromStore("twilio-sms").catch(() => []);
  const effectiveAllowFrom = [
    ...(cfg.allowFrom ?? []).map(normalizeE164),
    ...storeAllowFrom.map(String),
  ];

  if (dmPolicy !== "open") {
    const fromNorm = normalizeE164(message.from);
    const isAllowed =
      effectiveAllowFrom.includes("*") || effectiveAllowFrom.includes(fromNorm);

    if (!isAllowed) {
      if (dmPolicy === "pairing") {
        const { code, created } = await core.pairing.upsertPairingRequest({
          channel: "twilio-sms",
          id: message.from,
          meta: { name: message.from },
        });
        api.logger.info(`[twilio-sms] pairing request from=${message.from} created=${created}`);
        if (created) {
          const reply = core.pairing.buildPairingReply({
            channel: "twilio-sms",
            idLine: `Your phone number: ${message.from}`,
            code,
          });
          await sendSms({
            accountSid: cfg.accountSid,
            authToken: cfg.authToken,
            from: cfg.phoneNumber,
            to: message.from,
            body: reply,
          });
        }
        return;
      }
      api.logger.info(`[twilio-sms] sender ${message.from} not in allowlist`);
      return;
    }
  }

  // Resolve agent route
  const route = core.routing.resolveAgentRoute({
    cfg: api.config,
    channel: "twilio-sms",
    chatType: "direct",
    peerId: message.from,
    senderId: message.from,
  });

  // Handle media/MMS
  let mediaUrls: string[] = [];
  if (message.mediaUrls.length > 0) {
    for (const url of message.mediaUrls) {
      try {
        const fetched = await core.media.fetchRemoteMedia(url, {
          headers: {
            Authorization: `Basic ${Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString("base64")}`,
          },
          maxBytes: 10 * 1024 * 1024,
        });
        const saved = await core.media.saveMediaBuffer(
          fetched.buffer,
          fetched.contentType,
          "inbound",
          10 * 1024 * 1024,
        );
        mediaUrls.push(saved.path);
      } catch (err) {
        api.logger.warn(`[twilio-sms] media download failed: ${String(err)}`);
      }
    }
  }

  // Build envelope
  const storePath = core.session.resolveStorePath(api.config.session?.store, {
    agentId: route.agentId,
  });
  const envelopeOptions = core.reply.resolveEnvelopeFormatOptions(api.config);
  const previousTimestamp = core.session.readSessionUpdatedAt({
    storePath,
    sessionKey: route.sessionKey,
  });
  const rawBody = message.body || (mediaUrls.length > 0 ? "<media:attachment>" : "");
  const body = core.reply.formatAgentEnvelope({
    channel: "SMS",
    from: message.from,
    timestamp: Date.now(),
    previousTimestamp,
    envelope: envelopeOptions,
    body: rawBody,
  });

  const ctxPayload = {
    Body: body,
    BodyForAgent: body,
    RawBody: rawBody,
    CommandBody: rawBody,
    BodyForCommands: rawBody,
    MediaUrl: mediaUrls[0],
    MediaUrls: mediaUrls.length > 0 ? mediaUrls : undefined,
    From: `twilio-sms:${message.from}`,
    To: `twilio-sms:${cfg.phoneNumber}`,
    SessionKey: route.sessionKey,
    ChatType: "direct" as const,
    ConversationLabel: message.from,
    SenderId: message.from,
    Provider: "twilio-sms",
    Surface: "twilio-sms",
    MessageSid: message.messageSid,
    Timestamp: Date.now(),
    OriginatingChannel: "twilio-sms",
    OriginatingTo: `twilio-sms:${message.from}`,
    WasMentioned: true,
    CommandAuthorized: true,
  };

  // Build status callback URL
  const statusCallback = cfg.publicUrl
    ? `${cfg.publicUrl.replace(/\/$/, "")}${cfg.statusCallbackPath ?? "/sms/status"}`
    : undefined;

  const textLimit = cfg.textChunkLimit ?? 1600;

  const prefixOptions = createReplyPrefixOptions({
    cfg: api.config,
    agentId: route.agentId,
    channel: "twilio-sms",
  });

  await core.reply.dispatchReplyWithBufferedBlockDispatcher({
    ctx: ctxPayload,
    cfg: api.config,
    dispatcherOptions: {
      ...prefixOptions,
      deliver: async (payload) => {
        const text = payload.text ?? "";
        if (!text.trim()) return;
        const chunks = splitMessage(text, textLimit);
        for (const chunk of chunks) {
          const result = await sendSms({
            accountSid: cfg.accountSid,
            authToken: cfg.authToken,
            from: cfg.phoneNumber,
            to: message.from,
            body: chunk,
            statusCallback,
          });
          if (!result.ok) {
            api.logger.error(`[twilio-sms] send failed: ${result.error}`);
          } else {
            api.logger.info(`[twilio-sms] sent sid=${result.sid} to=${message.from}`);
          }
        }
      },
    },
  });
}
