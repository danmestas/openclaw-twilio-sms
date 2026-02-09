# openclaw-twilio-sms

OpenClaw channel plugin for two-way SMS conversations via Twilio.

## Architecture

```
┌─────────────┐    SMS     ┌─────────┐   webhook    ┌──────────────┐
│  Phone/User │ ─────────▶ │ Twilio  │ ───────────▶ │ OpenClaw GW  │
│             │ ◀───────── │  Cloud  │ ◀─────────── │ + plugin     │
└─────────────┘    SMS     └─────────┘  REST API     └──────────────┘
                                                          │
                                                     ┌────▼─────┐
                                                     │  Agent   │
                                                     │ (Claude) │
                                                     └──────────┘
```

## Quick Start

1. **Install the plugin:**
   ```bash
   openclaw plugins install -l ~/openclaw-twilio-sms
   ```

2. **Configure** in `~/.openclaw/openclaw.json`:
   ```json
   {
     "plugins": {
       "entries": {
         "twilio-sms": {
           "enabled": true,
           "config": {
             "accountSid": "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
             "authToken": "your_auth_token",
             "phoneNumber": "+15551234567",
             "webhookPort": 3336,
             "webhookPath": "/sms/inbound",
             "publicUrl": "https://your-domain.ngrok.io",
             "dmPolicy": "allowlist",
             "allowFrom": ["+15559876543"]
           }
         }
       }
     }
   }
   ```

3. **Set Twilio webhook URL** to:
   ```
   https://your-domain.ngrok.io/sms/inbound
   ```

4. **Restart the gateway:**
   ```bash
   openclaw gateway restart
   ```

5. **Send a text** to your Twilio number!

## Configuration Reference

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `accountSid` | string | required | Twilio Account SID |
| `authToken` | string | required | Twilio Auth Token |
| `phoneNumber` | string | required | Your Twilio phone number (E.164) |
| `webhookPort` | number | 3336 | Port for the webhook server |
| `webhookPath` | string | `/sms/inbound` | Path for inbound SMS webhook |
| `publicUrl` | string | — | Public URL for Twilio to reach the webhook |
| `dmPolicy` | string | `allowlist` | Access policy: `pairing`, `allowlist`, `open`, `disabled` |
| `allowFrom` | string[] | `[]` | Allowlisted phone numbers (E.164 format) |
| `textChunkLimit` | number | 1600 | Max characters per SMS segment |
| `statusCallbackPath` | string | `/sms/status` | Path for delivery status callbacks |

## DM Policy

| Value | Behavior |
|-------|----------|
| `pairing` | Unknown senders get a pairing code; approve with `openclaw pairing approve twilio-sms <CODE>` |
| `allowlist` | Only numbers in `allowFrom` can chat |
| `open` | Anyone can text (requires `allowFrom: ["*"]`) |
| `disabled` | Ignore all inbound SMS |

## Twilio Setup

1. Get a Twilio account at [twilio.com](https://www.twilio.com)
2. Buy or use an existing phone number
3. In the Twilio console, set the **Messaging webhook** to your public URL + webhook path
4. Use ngrok or similar for local development: `ngrok http 18789`

## Important: A2P 10DLC Registration (US Numbers)

US carriers **require** A2P 10DLC registration for outbound SMS from 10-digit long code numbers. Without it:

- **Inbound SMS works fine** — you'll receive messages
- **Outbound SMS is blocked** — replies fail silently with Twilio error `30034`

### How to register

1. Go to [Twilio Console → A2P 10DLC](https://console.twilio.com/us1/develop/sms/regulatory-compliance/a2p-10dlc)
2. **Register your brand** (sole proprietor or business)
3. **Create a campaign** — "Low Volume Mixed" works for personal/bot use
4. **Link your phone number** to the approved campaign via a Messaging Service

Registration is usually quick for sole proprietor accounts. Until approved, the plugin will receive SMS but cannot reply.

## Common Pitfalls

### Missing `enabled: true`

The plugin **must** have `"enabled": true` in the config — without it, the plugin won't load even if config and install are correct:

```json
"twilio-sms": {
  "enabled": true,   // ← Don't forget this!
  "config": { ... }
}
```

### Webhook tunneling

- **ngrok** works well for local development — point your Twilio webhook to your ngrok URL + `webhookPath`
- **Tailscale Funnel** `.ts.net` domains are **NOT publicly resolvable** — Twilio can't reach them. Use ngrok instead.
- The plugin mounts its webhook handler on the **OpenClaw gateway port** (default 18789), not a separate port. The `webhookPort` config is for a standalone listener if needed.

### Signature verification

- If using ngrok free tier, set `"skipSignatureVerification": true` — ngrok's interstitial page can break Twilio's signature validation
- For production, keep signature verification enabled and ensure `publicUrl` matches exactly

## Troubleshooting

- **No inbound messages**: Check that your Twilio webhook URL points to the correct public URL + path
- **Signature validation fails**: Ensure `publicUrl` matches exactly what Twilio sends to (including https)
- **Messages not sending (error 30034)**: Your number needs A2P 10DLC registration — see above
- **Messages not sending (other)**: Verify `accountSid`, `authToken`, and `phoneNumber` are correct
- **Plugin not loading**: Ensure `"enabled": true` is set in the plugin entry
- **Access denied**: Check `dmPolicy` and `allowFrom` settings; use `openclaw pairing list twilio-sms` for pairing requests

## License

MIT
