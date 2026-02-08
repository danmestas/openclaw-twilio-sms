import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { emptyPluginConfigSchema } from "openclaw/plugin-sdk";
import { twilioSmsPlugin } from "./src/channel.js";
import { createWebhookHandler } from "./src/webhook.js";
import { setTwilioSmsRuntime } from "./src/runtime.js";

const plugin = {
  id: "twilio-sms",
  name: "Twilio SMS",
  description: "Two-way SMS channel via Twilio REST API",
  configSchema: emptyPluginConfigSchema(),
  register(api: OpenClawPluginApi) {
    setTwilioSmsRuntime(api.runtime);
    api.registerChannel({ plugin: twilioSmsPlugin });
    api.registerHttpHandler(createWebhookHandler(api));
  },
};

export default plugin;
