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

## Troubleshooting

- **No inbound messages**: Check that your Twilio webhook URL points to the correct public URL + path
- **Signature validation fails**: Ensure `publicUrl` matches exactly what Twilio sends to (including https)
- **Messages not sending**: Verify `accountSid`, `authToken`, and `phoneNumber` are correct
- **Access denied**: Check `dmPolicy` and `allowFrom` settings; use `openclaw pairing list twilio-sms` for pairing requests

## License

MIT
