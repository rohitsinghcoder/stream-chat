import type {
  BufferingPolicy,
  ClientWsMessage,
  LocalFileFingerprint,
  ReactionEmoji,
  RtcSignalPayload,
  SyncStatus,
  VideoSourceType,
  VoiceChannelKind,
} from "./types";
import { sanitizeVoiceChannelName } from "./voiceMath";

export const ALLOWED_REACTIONS: readonly ReactionEmoji[] = ["🔥", "😂", "😱", "❤️", "👏", "🍿"];
const REACTION_SET = new Set<string>(ALLOWED_REACTIONS);
const VALID_SOURCE_TYPES = new Set<string>(["sample", "local-upload", "url", "local-sync"]);
const VALID_SYNC_STATUSES = new Set<string>([
  "synced",
  "nudging",
  "seeking",
  "buffering",
  "local-missing",
]);
const VALID_SDP_TYPES = new Set<string>(["offer", "answer", "pranswer", "rollback"]);

// 32 KB cap accommodates full WebRTC SDP offers/answers (audio + video + simulcast/RTX codecs)
export const MAX_WS_PAYLOAD_BYTES = 32 * 1024;
export const MAX_SDP_CHARS = 28 * 1024;
export const MAX_ICE_CANDIDATE_CHARS = 2048;
export const MAX_DATA_POSTER_CHARS = 140_000; // ~100 KB base64 JPEG cap

export function sanitizeRoomCode(raw: string): string {
  return (raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

export function isProtectedVideoId(id: string, isSample: number): boolean {
  return isSample === 1 || id.startsWith("vault-") || id.startsWith("sample-");
}

function isSafeRelativeAssetPath(url: string, allowedPrefixes: string[]): boolean {
  if (!url.startsWith("/") || url.startsWith("//") || url.includes("..") || url.includes("\\")) {
    return false;
  }
  return allowedPrefixes.some((p) => url.startsWith(p));
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isSafeMediaUrl(url: string, sourceType: VideoSourceType): boolean {
  const trimmed = (url || "").trim();
  if (sourceType === "local-sync") {
    return trimmed === "" || trimmed === "local-file://sync";
  }
  if (!trimmed || trimmed.length > 2048) return false;
  if (sourceType === "local-upload") {
    return isSafeRelativeAssetPath(trimmed, ["/local-media/"]) || isSafeHttpUrl(trimmed);
  }
  return isSafeRelativeAssetPath(trimmed, ["/hls/", "/local-media/"]) || isSafeHttpUrl(trimmed);
}

export function isSafePosterUrl(url: string): boolean {
  const trimmed = (url || "").trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("data:image/")) {
    if (trimmed.length > MAX_DATA_POSTER_CHARS) return false;
    return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed);
  }
  if (trimmed.length > 2048) return false;
  return (
    isSafeRelativeAssetPath(trimmed, ["/posters/", "/local-media/", "/art/"]) ||
    isSafeHttpUrl(trimmed)
  );
}

function finiteNonNeg(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function cleanString(v: unknown, maxLen: number): string {
  return typeof v === "string" ? v.trim().slice(0, maxLen) : "";
}

export function parseLocalFileMeta(v: unknown): LocalFileFingerprint | null {
  if (!v || typeof v !== "object") return null;
  const obj = v as Record<string, unknown>;
  const fileName = cleanString(obj.fileName, 200);
  const hash = cleanString(obj.hash, 128).replace(/[^a-fA-F0-9]/g, "");
  const sizeBytes = Math.round(finiteNonNeg(obj.sizeBytes, 0));
  const durationSec = finiteNonNeg(obj.durationSec, 0);
  if (!fileName || !hash) return null;
  return { fileName, sizeBytes, durationSec, hash };
}

function parseRtcSignal(v: unknown): RtcSignalPayload | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const obj = v as Record<string, unknown>;

  if (obj.kind === "description") {
    const desc = obj.description;
    if (!desc || typeof desc !== "object" || Array.isArray(desc)) return null;
    const d = desc as Record<string, unknown>;
    const descType = typeof d.type === "string" ? d.type : "";
    if (!VALID_SDP_TYPES.has(descType)) return null;
    const sdp = typeof d.sdp === "string" ? d.sdp : undefined;
    if (sdp !== undefined && sdp.length > MAX_SDP_CHARS) return null;
    return {
      kind: "description",
      description: {
        type: descType as "offer" | "answer" | "pranswer" | "rollback",
        ...(sdp !== undefined ? { sdp } : {}),
      },
    };
  }

  if (obj.kind === "candidate") {
    const cand = obj.candidate;
    if (!cand || typeof cand !== "object" || Array.isArray(cand)) return null;
    const c = cand as Record<string, unknown>;
    if (typeof c.candidate !== "string" || c.candidate.length > MAX_ICE_CANDIDATE_CHARS) {
      return null;
    }
    const sdpMid =
      c.sdpMid === null || c.sdpMid === undefined
        ? null
        : typeof c.sdpMid === "string"
          ? c.sdpMid.slice(0, 64)
          : null;
    const sdpMLineIndex =
      typeof c.sdpMLineIndex === "number" &&
      Number.isInteger(c.sdpMLineIndex) &&
      c.sdpMLineIndex >= 0 &&
      c.sdpMLineIndex <= 128
        ? c.sdpMLineIndex
        : null;
    const usernameFragment =
      typeof c.usernameFragment === "string" ? c.usernameFragment.slice(0, 128) : null;
    return {
      kind: "candidate",
      candidate: {
        candidate: c.candidate,
        sdpMid,
        sdpMLineIndex,
        usernameFragment,
      },
    };
  }

  return null;
}

export function parseClientWsMessage(raw: string): ClientWsMessage | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_WS_PAYLOAD_BYTES) {
    return null;
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;
  const type = obj.type;
  if (typeof type !== "string") return null;

  switch (type) {
    case "join": {
      const name = cleanString(obj.name, 32) || "Guest";
      const hostToken = cleanString(obj.hostToken, 128) || undefined;
      const clerkToken = cleanString(obj.clerkToken, 4096) || undefined;
      return { type: "join", name, hostToken, clerkToken };
    }
    case "ping": {
      const clientTs = Number(obj.clientTs);
      if (!Number.isFinite(clientTs)) return null;
      return { type: "ping", clientTs };
    }
    case "host:play":
    case "host:pause":
    case "host:seek":
    case "host:heartbeat": {
      return { type, mediaTime: finiteNonNeg(obj.mediaTime, 0) };
    }
    case "host:rate": {
      const rateRaw = Number(obj.playbackRate);
      const playbackRate = Number.isFinite(rateRaw) ? Math.min(2, Math.max(0.5, rateRaw)) : 1;
      return {
        type: "host:rate",
        playbackRate,
        mediaTime: finiteNonNeg(obj.mediaTime, 0),
      };
    }
    case "host:media":
    case "host:queue:add": {
      const sourceType = VALID_SOURCE_TYPES.has(String(obj.sourceType))
        ? (String(obj.sourceType) as VideoSourceType)
        : "url";
      const videoId = cleanString(obj.videoId, 80);
      const videoTitle = cleanString(obj.videoTitle, 140);
      const videoUrl =
        sourceType === "local-sync" ? "local-file://sync" : cleanString(obj.videoUrl, 2048);
      const posterUrl = cleanString(obj.posterUrl, MAX_DATA_POSTER_CHARS);

      if (!videoId || !videoTitle) return null;
      if (!isSafeMediaUrl(videoUrl, sourceType)) return null;
      if (!isSafePosterUrl(posterUrl)) return null;

      if (type === "host:media") {
        return {
          type: "host:media",
          videoId,
          videoTitle,
          videoUrl,
          posterUrl,
          sourceType,
        };
      }
      return {
        type: "host:queue:add",
        videoId,
        videoTitle,
        videoUrl,
        posterUrl,
        sourceType,
        durationSec: finiteNonNeg(obj.durationSec, 0),
      };
    }
    case "host:queue:remove": {
      const queueItemId = cleanString(obj.queueItemId, 64);
      if (!queueItemId) return null;
      return { type: "host:queue:remove", queueItemId };
    }
    case "host:queue:next":
      return { type: "host:queue:next" };
    case "host:policy": {
      const bufferingPolicy: BufferingPolicy =
        obj.bufferingPolicy === "strict" ? "strict" : "catchup";
      return { type: "host:policy", bufferingPolicy };
    }
    case "host:visibility":
      return { type: "host:visibility", isPublic: Boolean(obj.isPublic) };
    case "host:handoff": {
      const targetParticipantId = cleanString(obj.targetParticipantId, 40);
      if (!targetParticipantId) return null;
      return { type: "host:handoff", targetParticipantId };
    }
    case "host:file-meta": {
      const meta = parseLocalFileMeta(obj.meta);
      if (!meta) return null;
      return { type: "host:file-meta", meta };
    }
    case "viewer:telemetry": {
      const syncStatus: SyncStatus = VALID_SYNC_STATUSES.has(String(obj.syncStatus))
        ? (String(obj.syncStatus) as SyncStatus)
        : "synced";
      const driftRaw = Number(obj.driftMs);
      const driftMs = Number.isFinite(driftRaw)
        ? Math.max(-60_000, Math.min(60_000, Math.round(driftRaw)))
        : 0;
      const rttMs = Math.min(30_000, Math.round(finiteNonNeg(obj.rttMs, 0)));
      return {
        type: "viewer:telemetry",
        rttMs,
        driftMs,
        syncStatus,
        buffering: Boolean(obj.buffering),
      };
    }
    case "chat:send": {
      const text = cleanString(obj.text, 600);
      if (!text) return null;
      return { type: "chat:send", text, mediaTime: finiteNonNeg(obj.mediaTime, 0) };
    }
    case "chat:typing":
      return { type: "chat:typing", isTyping: Boolean(obj.isTyping) };
    case "reaction:send": {
      const emoji = String(obj.emoji || "");
      if (!REACTION_SET.has(emoji)) return null;
      return { type: "reaction:send", emoji: emoji as ReactionEmoji };
    }
    case "voice:channel:create": {
      const name = sanitizeVoiceChannelName(typeof obj.name === "string" ? obj.name : "");
      if (!name) return null;
      const kind: VoiceChannelKind = obj.kind === "video" ? "video" : "voice";
      return { type: "voice:channel:create", name, kind };
    }
    case "voice:channel:delete": {
      const channelId = cleanString(obj.channelId, 48).replace(/[^a-zA-Z0-9_-]/g, "");
      if (!channelId) return null;
      return { type: "voice:channel:delete", channelId };
    }
    case "voice:join": {
      const channelId = cleanString(obj.channelId, 48).replace(/[^a-zA-Z0-9_-]/g, "");
      if (!channelId) return null;
      return {
        type: "voice:join",
        channelId,
        muted: Boolean(obj.muted),
        deafened: Boolean(obj.deafened),
        videoEnabled: Boolean(obj.videoEnabled),
        screenSharing: Boolean(obj.screenSharing),
        listenOnly: Boolean(obj.listenOnly),
      };
    }
    case "voice:leave":
      return { type: "voice:leave" };
    case "voice:media":
      return {
        type: "voice:media",
        muted: Boolean(obj.muted),
        deafened: Boolean(obj.deafened),
        videoEnabled: Boolean(obj.videoEnabled),
        screenSharing: Boolean(obj.screenSharing),
        speaking: Boolean(obj.speaking),
        listenOnly: Boolean(obj.listenOnly),
      };
    case "rtc:signal": {
      const targetParticipantId = cleanString(obj.targetParticipantId, 40);
      const channelId = cleanString(obj.channelId, 48).replace(/[^a-zA-Z0-9_-]/g, "");
      const signal = parseRtcSignal(obj.signal);
      if (!targetParticipantId || !channelId || !signal) return null;
      return {
        type: "rtc:signal",
        targetParticipantId,
        channelId,
        signal,
      };
    }
    default:
      return null;
  }
}

function parseTimestampSec(ts: string): number | null {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{3})$/.exec(ts.trim());
  if (!m) return null;
  const hrs = m[1] ? parseInt(m[1], 10) : 0;
  const mins = parseInt(m[2], 10);
  const secs = parseInt(m[3], 10);
  const ms = parseInt(m[4], 10);
  return hrs * 3600 + mins * 60 + secs + ms / 1000;
}

function formatVttTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const totalMs = Math.round(clamped * 1000);
  const hrs = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

/**
 * Converts SubRip (.srt) or WebVTT (.vtt) text into clean WebVTT with optional timing offset.
 */
export function convertSubtitlesToVtt(rawText: string, offsetSec = 0): string {
  const normalized = rawText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const out: string[] = ["WEBVTT", ""];

  const timeLineRe =
    /^((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{3})\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{3})(.*)$/;

  let started = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!started && line.trim().toUpperCase().startsWith("WEBVTT")) {
      started = true;
      continue;
    }

    const match = timeLineRe.exec(line.trim());
    if (match) {
      started = true;
      const start = parseTimestampSec(match[1]);
      const end = parseTimestampSec(match[2]);
      if (start !== null && end !== null) {
        const shiftedStart = Math.max(0, start + offsetSec);
        const shiftedEnd = Math.max(shiftedStart + 0.05, end + offsetSec);
        out.push(`${formatVttTimestamp(shiftedStart)} --> ${formatVttTimestamp(shiftedEnd)}${match[3] || ""}`);
        continue;
      }
    }

    // Skip pure numeric cue index lines right before a timestamp line
    if (/^\d+$/.test(line.trim()) && i + 1 < lines.length && timeLineRe.test(lines[i + 1].trim())) {
      continue;
    }

    if (started) {
      out.push(line);
    }
  }

  return `${out.join("\n").trim()}\n`;
}
