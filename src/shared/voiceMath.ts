export type DuckingLevel = "off" | "gentle" | "standard" | "strong";

export const VOICE_MESH_SOFT_VIDEO_CAP = 6;
export const MAX_CUSTOM_VOICE_CHANNELS = 6;

const DUCKING_MULTIPLIERS: Record<DuckingLevel, number> = {
  off: 1,
  gentle: 0.6,
  standard: 0.35,
  strong: 0.2,
};

/**
 * Deterministic W3C Perfect Negotiation peer role assignment.
 * Exactly one side of any peer pair is polite (yields on offer glare).
 */
export function isPolitePeer(myParticipantId: string, remoteParticipantId: string): boolean {
  return myParticipantId.localeCompare(remoteParticipantId) < 0;
}

/**
 * Computes target media element volume when Smart Audio Ducking is enabled.
 * Never lowers volume to absolute zero unless baseVolume is already zero,
 * preserving ambient film score during friend commentary.
 */
export function computeDuckedVolume(
  baseVolume: number,
  anyoneSpeaking: boolean,
  level: DuckingLevel
): number {
  const clampedBase = Number.isFinite(baseVolume) ? Math.min(1, Math.max(0, baseVolume)) : 0;
  if (!anyoneSpeaking || level === "off" || clampedBase === 0) {
    return clampedBase;
  }
  const factor = DUCKING_MULTIPLIERS[level] ?? 0.35;
  return Number(Math.max(0.02, clampedBase * factor).toFixed(4));
}

/**
 * Sanitizes Discord-style voice/video channel names.
 */
export function sanitizeVoiceChannelName(raw: string): string {
  return (raw || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 32);
}
