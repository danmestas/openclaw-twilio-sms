/**
 * Mock for openclaw/plugin-sdk — provides stubs used in tests.
 */
export function emptyPluginConfigSchema() {
  return {};
}

export function createReplyPrefixOptions(_opts: any) {
  return {};
}

export function resolveAckReaction(_opts: any) {
  return null;
}

export const PAIRING_APPROVED_MESSAGE = "✅ You've been approved!";

export function formatPairingApproveHint(channel: string) {
  return `openclaw pairing approve ${channel} <CODE>`;
}
