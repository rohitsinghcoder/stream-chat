import { DurableObject } from "cloudflare:workers";
import { verifyToken } from "@clerk/backend";
import type {
  BufferingPolicy,
  ChatMessage,
  LocalFileFingerprint,
  ParticipantInfo,
  ParticipantRole,
  QueueVideoItem,
  RoomPlaybackState,
  RoomReaction,
  ServerWsMessage,
  VideoSourceType,
  VoiceChannelInfo,
  VoiceChannelKind,
  VoiceMemberState,
} from "../shared/types";
import { parseClientWsMessage, parseLocalFileMeta } from "../shared/validation";
import { MAX_CUSTOM_VOICE_CHANNELS } from "../shared/voiceMath";
import { generateSecureHexToken, timingSafeEqualStrings, type WorkerEnv } from "./security";

export interface RoomInitInput {
  code: string;
  title: string;
  hostId: string;
  hostName: string;
  hostToken: string;
  videoId: string;
  videoTitle: string;
  videoUrl: string;
  posterUrl: string;
  sourceType: VideoSourceType;
  isPublic?: boolean;
}

type RoomStateRow = {
  [key: string]: SqlStorageValue;
  code: string;
  title: string;
  host_id: string;
  host_name: string;
  host_token: string;
  video_id: string;
  video_title: string;
  video_url: string;
  poster_url: string;
  source_type: string;
  is_playing: number;
  anchor_time: number;
  anchor_server_ts: number;
  playback_rate: number;
  buffering_policy: string;
  paused_for_buffer: number;
  buffering_user: string;
  is_public: number;
  queue_json: string;
  local_file_meta: string;
  updated_at: number;
};

type MessageRow = {
  [key: string]: SqlStorageValue;
  id: string;
  user_id: string;
  user_name: string;
  role: string;
  text: string;
  media_time: number;
  created_at: number;
};

type VoiceChannelRow = {
  [key: string]: SqlStorageValue;
  id: string;
  name: string;
  kind: string;
  is_default: number;
  created_by: string;
  created_by_id: string;
  created_at: number;
};

interface SocketVoiceState {
  channelId: string;
  muted: boolean;
  deafened: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  speaking: boolean;
  listenOnly: boolean;
  joinedAt: number;
}

type SocketAttachment =
  | { joined: false }
  | { joined: true; participant: ParticipantInfo; voice?: SocketVoiceState | null };

interface SocketRateState {
  chatWindowStart: number;
  chatCount: number;
  reactionWindowStart: number;
  reactionCount: number;
  lastTypingTs: number;
  lastTelemetryTs: number;
  voiceChannelCreateWindowStart: number;
  voiceChannelCreateCount: number;
  lastVoiceMediaTs: number;
  rtcSignalWindowStart: number;
  rtcSignalCount: number;
}

const IDLE_EXPIRE_MS = 12 * 60 * 60 * 1000; // 12 hours empty -> retire room in D1
const MAX_STORED_MESSAGES = 150;
const MAX_QUEUE_ITEMS = 25;

export class RoomDurableObject extends DurableObject<WorkerEnv> {
  private cachedRow: RoomStateRow | null = null;
  private rateState = new WeakMap<WebSocket, SocketRateState>();
  private lastParticipantsBroadcastAt = 0;

  constructor(ctx: DurableObjectState, env: WorkerEnv) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.initSchema();
    });
  }

  private initSchema() {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        code TEXT NOT NULL,
        title TEXT NOT NULL,
        host_id TEXT NOT NULL,
        host_name TEXT NOT NULL,
        host_token TEXT NOT NULL,
        video_id TEXT NOT NULL,
        video_title TEXT NOT NULL,
        video_url TEXT NOT NULL,
        poster_url TEXT NOT NULL DEFAULT '',
        source_type TEXT NOT NULL DEFAULT 'url',
        is_playing INTEGER NOT NULL DEFAULT 0,
        anchor_time REAL NOT NULL DEFAULT 0,
        anchor_server_ts INTEGER NOT NULL DEFAULT 0,
        playback_rate REAL NOT NULL DEFAULT 1.0,
        buffering_policy TEXT NOT NULL DEFAULT 'catchup',
        paused_for_buffer INTEGER NOT NULL DEFAULT 0,
        buffering_user TEXT NOT NULL DEFAULT '',
        is_public INTEGER NOT NULL DEFAULT 0,
        queue_json TEXT NOT NULL DEFAULT '[]',
        local_file_meta TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        media_time REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at DESC);

      CREATE TABLE IF NOT EXISTS voice_channels (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'voice',
        is_default INTEGER NOT NULL DEFAULT 0,
        created_by TEXT NOT NULL DEFAULT 'System',
        created_by_id TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      );
    `);

    // Seed default Discord-style voice & video channels once per room
    this.ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO voice_channels (id, name, kind, is_default, created_by, created_by_id, created_at)
       VALUES
         ('lounge', 'Main Lounge', 'voice', 1, 'System', '', 1),
         ('video-lounge', 'Video Lounge', 'video', 1, 'System', '', 2)`
    );

    // Forward-migrate pre-existing room DO SQLite tables safely
    const cols = this.ctx.storage.sql
      .exec<{ name: string }>("PRAGMA table_info(room_state)")
      .toArray()
      .map((c) => c.name);
    if (!cols.includes("is_public")) {
      this.ctx.storage.sql.exec(
        "ALTER TABLE room_state ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0"
      );
    }
    if (!cols.includes("queue_json")) {
      this.ctx.storage.sql.exec(
        "ALTER TABLE room_state ADD COLUMN queue_json TEXT NOT NULL DEFAULT '[]'"
      );
    }
    if (!cols.includes("local_file_meta")) {
      this.ctx.storage.sql.exec(
        "ALTER TABLE room_state ADD COLUMN local_file_meta TEXT NOT NULL DEFAULT ''"
      );
    }
  }

  /** RPC: Initialize or re-seed room state when created from API */
  async initRoom(input: RoomInitInput): Promise<RoomPlaybackState> {
    const now = Date.now();
    const isPublic = input.isPublic ? 1 : 0;
    this.ctx.storage.sql.exec(
      `INSERT INTO room_state (
        id, code, title, host_id, host_name, host_token,
        video_id, video_title, video_url, poster_url, source_type,
        is_playing, anchor_time, anchor_server_ts, playback_rate,
        buffering_policy, paused_for_buffer, buffering_user,
        is_public, queue_json, local_file_meta, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 1.0, 'catchup', 0, '', ?, '[]', '', ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        host_id = excluded.host_id,
        host_name = excluded.host_name,
        host_token = excluded.host_token,
        video_id = excluded.video_id,
        video_title = excluded.video_title,
        video_url = excluded.video_url,
        poster_url = excluded.poster_url,
        source_type = excluded.source_type,
        is_public = excluded.is_public,
        updated_at = excluded.updated_at`,
      input.code,
      input.title,
      input.hostId,
      input.hostName,
      input.hostToken,
      input.videoId,
      input.videoTitle,
      input.videoUrl,
      input.posterUrl,
      input.sourceType,
      now,
      isPublic,
      now
    );

    this.invalidateCache();
    const state = this.readRoomState()!;
    this.appendSystemMessage(`${input.hostName} opened the screening room`, 0);
    await this.ctx.storage.setAlarm(now + IDLE_EXPIRE_MS);
    return state;
  }

  /** RPC: Get current room snapshot for HTTP inspection */
  async getSnapshot(): Promise<{
    exists: boolean;
    state?: RoomPlaybackState;
    participantCount: number;
  }> {
    const state = this.readRoomState();
    const participantCount = this.getParticipants().length;
    if (!state) return { exists: false, participantCount: 0 };
    return { exists: true, state, participantCount };
  }

  async alarm(): Promise<void> {
    const participants = this.getParticipants();
    if (participants.length > 0) return;

    const row = this.readRoomStateRow();
    if (!row) return;

    try {
      await this.env.DB.prepare(
        "UPDATE rooms SET is_active = 0, participant_count = 0, is_playing = 0 WHERE code = ?"
      )
        .bind(row.code)
        .run();
    } catch (err) {
      console.error(
        JSON.stringify({
          message: "alarm_retire_room_failed",
          code: row.code,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const row = this.readRoomStateRow();
    if (!row) {
      return new Response("Screening room not found", { status: 404 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    const pending: SocketAttachment = { joined: false };
    server.serializeAttachment(pending);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string") return;

    const msg = parseClientWsMessage(raw);
    if (!msg) return;

    // 1. Sub-millisecond NTP-style clock sync ping/pong (zero DB read)
    if (msg.type === "ping") {
      this.sendTo(ws, {
        type: "pong",
        clientTs: msg.clientTs,
        serverTs: Date.now(),
      });
      return;
    }

    const attachment = ws.deserializeAttachment() as SocketAttachment | null;

    // 2. First-frame authenticated join handshake (keeps hostToken & clerkToken out of URLs/logs)
    if (msg.type === "join") {
      if (attachment?.joined) return;
      await this.handleJoin(ws, msg.name, msg.hostToken || "", msg.clerkToken || "");
      return;
    }

    if (!attachment || !attachment.joined) {
      this.sendTo(ws, { type: "error", message: "Handshake required before sending messages." });
      return;
    }

    const participant = attachment.participant;
    const row = this.readRoomStateRow();
    if (!row) return;
    const now = Date.now();

    // 3. Host-only playback, queue & visibility controls (strictly server-enforced)
    if (msg.type.startsWith("host:")) {
      if (participant.role !== "host") {
        this.sendTo(ws, {
          type: "error",
          message: "Only the room host can control playback.",
        });
        return;
      }

      if (msg.type === "host:play") {
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET is_playing = 1, anchor_time = ?, anchor_server_ts = ?,
               paused_for_buffer = 0, buffering_user = '', updated_at = ?
           WHERE id = 1`,
          msg.mediaTime,
          now,
          now
        );
        this.invalidateCache();
        this.broadcastSync(participant.name, "play");
        this.scheduleD1Sync({ isPlaying: true });
        return;
      }

      if (msg.type === "host:pause") {
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET is_playing = 0, anchor_time = ?, anchor_server_ts = ?,
               paused_for_buffer = 0, buffering_user = '', updated_at = ?
           WHERE id = 1`,
          msg.mediaTime,
          now,
          now
        );
        this.invalidateCache();
        this.broadcastSync(participant.name, "pause");
        this.scheduleD1Sync({ isPlaying: false });
        return;
      }

      if (msg.type === "host:seek") {
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET anchor_time = ?, anchor_server_ts = ?,
               paused_for_buffer = 0, buffering_user = '', updated_at = ?
           WHERE id = 1`,
          msg.mediaTime,
          now,
          now
        );
        this.invalidateCache();
        this.broadcastSync(participant.name, "seek");
        return;
      }

      // Silent host clock re-anchor when the host's own player stalled or drifted
      if (msg.type === "host:heartbeat") {
        const state = this.rowToState(row);
        if (!state.isPlaying || state.pausedForBuffer) return;
        const serverExpected = this.computeLiveMediaTime(state);
        if (Math.abs(msg.mediaTime - serverExpected) > 0.25) {
          this.ctx.storage.sql.exec(
            `UPDATE room_state
             SET anchor_time = ?, anchor_server_ts = ?, updated_at = ?
             WHERE id = 1`,
            msg.mediaTime,
            now,
            now
          );
          this.invalidateCache();
          this.broadcastSync();
        }
        return;
      }

      if (msg.type === "host:rate") {
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET playback_rate = ?, anchor_time = ?, anchor_server_ts = ?, updated_at = ?
           WHERE id = 1`,
          msg.playbackRate,
          msg.mediaTime,
          now,
          now
        );
        this.invalidateCache();
        this.broadcastSync(participant.name, `speed ${msg.playbackRate}x`);
        const sys = this.appendSystemMessage(
          `${participant.name} set playback speed to ${msg.playbackRate}x`,
          msg.mediaTime
        );
        this.broadcast({ type: "chat", message: sys });
        return;
      }

      if (msg.type === "host:media") {
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET video_id = ?, video_title = ?, video_url = ?, poster_url = ?, source_type = ?,
               is_playing = 0, anchor_time = 0, anchor_server_ts = ?, playback_rate = 1.0,
               paused_for_buffer = 0, buffering_user = '', local_file_meta = '', updated_at = ?
           WHERE id = 1`,
          msg.videoId,
          msg.videoTitle,
          msg.videoUrl,
          msg.posterUrl || "",
          msg.sourceType,
          now,
          now
        );
        this.invalidateCache();
        this.broadcastSync(participant.name, `switched to ${msg.videoTitle}`);
        const sys = this.appendSystemMessage(
          `${participant.name} loaded "${msg.videoTitle}"`,
          0
        );
        this.broadcast({ type: "chat", message: sys });
        this.scheduleD1Sync({ videoId: msg.videoId, isPlaying: false });
        return;
      }

      if (msg.type === "host:policy") {
        const policy: BufferingPolicy = msg.bufferingPolicy === "strict" ? "strict" : "catchup";
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET buffering_policy = ?, paused_for_buffer = 0, buffering_user = '', updated_at = ?
           WHERE id = 1`,
          policy,
          now
        );
        this.invalidateCache();
        this.broadcastSync(participant.name, `policy:${policy}`);
        const sys = this.appendSystemMessage(
          `Buffering mode changed to ${policy === "strict" ? "Wait for Everyone" : "Auto Catch-Up"}`,
          this.computeLiveMediaTime(this.rowToState(row))
        );
        this.broadcast({ type: "chat", message: sys });
        return;
      }

      if (msg.type === "host:visibility") {
        const nextPub = msg.isPublic ? 1 : 0;
        this.ctx.storage.sql.exec(
          `UPDATE room_state SET is_public = ?, updated_at = ? WHERE id = 1`,
          nextPub,
          now
        );
        this.invalidateCache();
        this.broadcastSync(
          participant.name,
          msg.isPublic ? "listed room in lobby" : "set room to private"
        );
        this.scheduleD1Sync({ isPublic: msg.isPublic });
        return;
      }

      if (msg.type === "host:queue:add") {
        const queue = this.parseQueue(row.queue_json);
        if (queue.length >= MAX_QUEUE_ITEMS) {
          this.sendTo(ws, { type: "error", message: `Queue is full (max ${MAX_QUEUE_ITEMS} titles).` });
          return;
        }
        const entry: QueueVideoItem = {
          id: crypto.randomUUID().slice(0, 10),
          videoId: msg.videoId,
          videoTitle: msg.videoTitle,
          videoUrl: msg.videoUrl,
          posterUrl: msg.posterUrl,
          sourceType: msg.sourceType,
          durationSec: msg.durationSec,
          addedBy: participant.name,
        };
        queue.push(entry);
        this.ctx.storage.sql.exec(
          `UPDATE room_state SET queue_json = ?, updated_at = ? WHERE id = 1`,
          JSON.stringify(queue),
          now
        );
        this.invalidateCache();
        this.broadcastSync(participant.name, `queued "${msg.videoTitle}"`);
        return;
      }

      if (msg.type === "host:queue:remove") {
        const queue = this.parseQueue(row.queue_json).filter((q) => q.id !== msg.queueItemId);
        this.ctx.storage.sql.exec(
          `UPDATE room_state SET queue_json = ?, updated_at = ? WHERE id = 1`,
          JSON.stringify(queue),
          now
        );
        this.invalidateCache();
        this.broadcastSync();
        return;
      }

      if (msg.type === "host:queue:next") {
        const queue = this.parseQueue(row.queue_json);
        const nextItem = queue.shift();
        if (!nextItem) return;
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET video_id = ?, video_title = ?, video_url = ?, poster_url = ?, source_type = ?,
               is_playing = 1, anchor_time = 0, anchor_server_ts = ?, playback_rate = 1.0,
               paused_for_buffer = 0, buffering_user = '', local_file_meta = '',
               queue_json = ?, updated_at = ?
           WHERE id = 1`,
          nextItem.videoId,
          nextItem.videoTitle,
          nextItem.videoUrl,
          nextItem.posterUrl || "",
          nextItem.sourceType,
          now,
          JSON.stringify(queue),
          now
        );
        this.invalidateCache();
        this.broadcastSync(participant.name, `up next: ${nextItem.videoTitle}`);
        const sys = this.appendSystemMessage(`Up Next started: "${nextItem.videoTitle}"`, 0);
        this.broadcast({ type: "chat", message: sys });
        this.scheduleD1Sync({ videoId: nextItem.videoId, isPlaying: true });
        return;
      }

      if (msg.type === "host:file-meta") {
        this.ctx.storage.sql.exec(
          `UPDATE room_state SET local_file_meta = ?, updated_at = ? WHERE id = 1`,
          JSON.stringify(msg.meta),
          now
        );
        this.invalidateCache();
        this.broadcastSync();
        return;
      }

      if (msg.type === "host:handoff") {
        const sockets = this.ctx.getWebSockets();
        let targetWs: WebSocket | null = null;
        let targetMeta: ParticipantInfo | null = null;
        let targetVoice: SocketVoiceState | null = null;

        for (const s of sockets) {
          const att = s.deserializeAttachment() as SocketAttachment | null;
          if (att?.joined && att.participant.participantId === msg.targetParticipantId) {
            targetWs = s;
            targetMeta = att.participant;
            targetVoice = att.voice ?? null;
            break;
          }
        }
        if (!targetWs || !targetMeta || targetWs === ws) return;

        // Rotate host_token so the previous host cannot silently reclaim host on reload
        const nextHostToken = generateSecureHexToken(24);
        const demoted: ParticipantInfo = { ...participant, role: "viewer" };
        const promoted: ParticipantInfo = { ...targetMeta, role: "host" };
        ws.serializeAttachment({
          joined: true,
          participant: demoted,
          voice: attachment.voice ?? null,
        } satisfies SocketAttachment);
        targetWs.serializeAttachment({
          joined: true,
          participant: promoted,
          voice: targetVoice,
        } satisfies SocketAttachment);

        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET host_id = ?, host_name = ?, host_token = ?, updated_at = ?
           WHERE id = 1`,
          promoted.userId,
          promoted.name,
          nextHostToken,
          now
        );
        this.invalidateCache();

        this.sendTo(ws, { type: "role", role: "viewer" });
        this.sendTo(targetWs, { type: "role", role: "host", hostToken: nextHostToken });
        this.broadcastParticipants(true);
        if (attachment.voice || targetVoice) {
          this.broadcastVoiceState();
        }
        this.broadcastSync(promoted.name, "host handoff");

        const sys = this.appendSystemMessage(
          `${participant.name} passed Host controls to ${promoted.name}`,
          this.computeLiveMediaTime(this.rowToState(row))
        );
        this.broadcast({ type: "chat", message: sys });
        this.scheduleD1Sync({ hostId: promoted.userId, hostName: promoted.name });
        return;
      }
      return;
    }

    // 4. Viewer telemetry & strict-mode auto-pause coordination (throttled + diff-gated)
    if (msg.type === "viewer:telemetry") {
      const bucket = this.getRateState(ws, now);
      const statusChanged =
        msg.syncStatus !== participant.syncStatus || msg.buffering !== participant.buffering;

      // Always allow immediate status/buffering transitions; throttle steady-state updates
      if (!statusChanged && now - bucket.lastTelemetryTs < 2000) {
        return;
      }
      bucket.lastTelemetryTs = now;

      const meaningfulChange =
        statusChanged ||
        Math.abs(msg.rttMs - participant.rttMs) >= 12 ||
        Math.abs(msg.driftMs - participant.driftMs) >= 20;

      const updated: ParticipantInfo = {
        ...participant,
        rttMs: msg.rttMs,
        driftMs: msg.driftMs,
        syncStatus: msg.syncStatus,
        buffering: msg.buffering,
      };
      ws.serializeAttachment({
        joined: true,
        participant: updated,
        voice: attachment.voice ?? null,
      } satisfies SocketAttachment);

      const state = this.rowToState(row);
      if (state.bufferingPolicy === "strict") {
        if (updated.buffering && state.isPlaying && !state.pausedForBuffer) {
          const freezeTime = this.computeLiveMediaTime(state);
          this.ctx.storage.sql.exec(
            `UPDATE room_state
             SET anchor_time = ?, anchor_server_ts = ?, paused_for_buffer = 1, buffering_user = ?, updated_at = ?
             WHERE id = 1`,
            freezeTime,
            now,
            updated.name,
            now
          );
          this.invalidateCache();
          this.broadcastSync(updated.name, "buffering");
        } else if (!updated.buffering && state.pausedForBuffer) {
          this.maybeResumeFromStrictBuffer(updated.name, now);
        }
      }

      if (meaningfulChange) {
        this.broadcastParticipants(statusChanged);
      }
      return;
    }

    // 5. Real-time room chat (rate-limited: max 6 messages / 5s per socket)
    if (msg.type === "chat:send") {
      const bucket = this.getRateState(ws, now);
      if (now - bucket.chatWindowStart > 5000) {
        bucket.chatWindowStart = now;
        bucket.chatCount = 0;
      }
      bucket.chatCount += 1;
      if (bucket.chatCount > 6) {
        this.sendTo(ws, { type: "error", message: "Slow down—too many messages in a few seconds." });
        return;
      }

      const chatMsg: ChatMessage = {
        id: crypto.randomUUID(),
        userId: participant.userId,
        userName: participant.name,
        role: participant.role,
        text: msg.text,
        mediaTime: msg.mediaTime,
        createdAt: now,
      };

      this.ctx.storage.sql.exec(
        `INSERT INTO messages (id, user_id, user_name, role, text, media_time, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        chatMsg.id,
        chatMsg.userId,
        chatMsg.userName,
        chatMsg.role,
        chatMsg.text,
        chatMsg.mediaTime,
        chatMsg.createdAt
      );
      this.pruneOldMessages();
      this.broadcast({ type: "chat", message: chatMsg });
      return;
    }

    // 6. Ephemeral cinema emoji reactions (zero SQLite writes, max 8 / 4s per socket)
    if (msg.type === "reaction:send") {
      const bucket = this.getRateState(ws, now);
      if (now - bucket.reactionWindowStart > 4000) {
        bucket.reactionWindowStart = now;
        bucket.reactionCount = 0;
      }
      bucket.reactionCount += 1;
      if (bucket.reactionCount > 8) return;

      const reaction: RoomReaction = {
        id: crypto.randomUUID().slice(0, 10),
        emoji: msg.emoji,
        userName: participant.name,
        participantId: participant.participantId,
        createdAt: now,
      };
      this.broadcast({ type: "reaction", reaction });
      return;
    }

    // 7. Typing indicator (throttled server-side to avoid keystroke floods)
    if (msg.type === "chat:typing") {
      const bucket = this.getRateState(ws, now);
      if (msg.isTyping && now - bucket.lastTypingTs < 1200) {
        return;
      }
      bucket.lastTypingTs = msg.isTyping ? now : 0;

      this.broadcastExcept(ws, {
        type: "typing",
        participantId: participant.participantId,
        name: participant.name,
        isTyping: msg.isTyping,
      });
      return;
    }

    // 8. Discord-style Voice & Video Channels + WebRTC Signaling Relay
    if (msg.type === "voice:channel:create") {
      const bucket = this.getRateState(ws, now);
      if (now - bucket.voiceChannelCreateWindowStart > 30_000) {
        bucket.voiceChannelCreateWindowStart = now;
        bucket.voiceChannelCreateCount = 0;
      }
      bucket.voiceChannelCreateCount += 1;
      if (bucket.voiceChannelCreateCount > 4) {
        this.sendTo(ws, { type: "error", message: "Slow down—too many channels created." });
        return;
      }

      const existing = this.readVoiceChannels();
      const customCount = existing.filter((c) => !c.isDefault).length;
      if (customCount >= MAX_CUSTOM_VOICE_CHANNELS) {
        this.sendTo(ws, {
          type: "error",
          message: `Channel limit reached (max ${MAX_CUSTOM_VOICE_CHANNELS} custom channels).`,
        });
        return;
      }

      const channelId = `ch_${crypto.randomUUID().slice(0, 8)}`;
      this.ctx.storage.sql.exec(
        `INSERT INTO voice_channels (id, name, kind, is_default, created_by, created_by_id, created_at)
         VALUES (?, ?, ?, 0, ?, ?, ?)`,
        channelId,
        msg.name,
        msg.kind,
        participant.name,
        participant.userId,
        now
      );

      this.broadcastVoiceState();
      const sys = this.appendSystemMessage(
        `${participant.name} created ${msg.kind === "video" ? "video" : "voice"} channel "${msg.name}"`,
        this.computeLiveMediaTime(this.rowToState(row))
      );
      this.broadcast({ type: "chat", message: sys });
      return;
    }

    if (msg.type === "voice:channel:delete") {
      const rows = this.ctx.storage.sql
        .exec<VoiceChannelRow>("SELECT * FROM voice_channels WHERE id = ?", msg.channelId)
        .toArray();
      const targetChannel = rows[0];
      if (!targetChannel) return;

      if (targetChannel.is_default === 1) {
        this.sendTo(ws, { type: "error", message: "Default room channels cannot be deleted." });
        return;
      }

      const canDelete =
        participant.role === "host" ||
        (Boolean(targetChannel.created_by_id) &&
          targetChannel.created_by_id === participant.userId);
      if (!canDelete) {
        this.sendTo(ws, {
          type: "error",
          message: "Only the room host or channel creator can delete this channel.",
        });
        return;
      }

      this.ctx.storage.sql.exec("DELETE FROM voice_channels WHERE id = ?", msg.channelId);

      // Cleanly remove anyone currently connected to the deleted channel
      for (const s of this.ctx.getWebSockets()) {
        const att = s.deserializeAttachment() as SocketAttachment | null;
        if (att?.joined && att.voice?.channelId === msg.channelId) {
          s.serializeAttachment({
            joined: true,
            participant: att.participant,
            voice: null,
          } satisfies SocketAttachment);
        }
      }

      this.broadcastVoiceState();
      return;
    }

    if (msg.type === "voice:join") {
      const exists = this.ctx.storage.sql
        .exec<{ id: string }>("SELECT id FROM voice_channels WHERE id = ?", msg.channelId)
        .toArray();
      if (exists.length === 0) {
        this.sendTo(ws, { type: "error", message: "Voice channel no longer exists." });
        return;
      }

      const nextVoice: SocketVoiceState = {
        channelId: msg.channelId,
        muted: msg.muted || msg.deafened || msg.listenOnly,
        deafened: msg.deafened,
        videoEnabled: msg.videoEnabled,
        screenSharing: msg.screenSharing,
        speaking: false,
        listenOnly: msg.listenOnly,
        joinedAt:
          attachment.voice?.channelId === msg.channelId ? attachment.voice.joinedAt : now,
      };

      ws.serializeAttachment({
        joined: true,
        participant,
        voice: nextVoice,
      } satisfies SocketAttachment);

      this.broadcastVoiceState();
      return;
    }

    if (msg.type === "voice:leave") {
      if (!attachment.voice) return;
      ws.serializeAttachment({
        joined: true,
        participant,
        voice: null,
      } satisfies SocketAttachment);
      this.broadcastVoiceState();
      return;
    }

    if (msg.type === "voice:media") {
      const current = attachment.voice;
      if (!current) return;

      const bucket = this.getRateState(ws, now);
      const nextMuted = msg.muted || msg.deafened || msg.listenOnly;
      const nextSpeaking = nextMuted ? false : msg.speaking;

      const structuralChange =
        current.muted !== nextMuted ||
        current.deafened !== msg.deafened ||
        current.videoEnabled !== msg.videoEnabled ||
        current.screenSharing !== msg.screenSharing ||
        current.listenOnly !== msg.listenOnly;

      if (!structuralChange && current.speaking === nextSpeaking) {
        return;
      }
      if (!structuralChange && now - bucket.lastVoiceMediaTs < 80) {
        return;
      }
      bucket.lastVoiceMediaTs = now;

      ws.serializeAttachment({
        joined: true,
        participant,
        voice: {
          ...current,
          muted: nextMuted,
          deafened: msg.deafened,
          videoEnabled: msg.videoEnabled,
          screenSharing: msg.screenSharing,
          speaking: nextSpeaking,
          listenOnly: msg.listenOnly,
        },
      } satisfies SocketAttachment);

      this.broadcastVoiceState();
      return;
    }

    if (msg.type === "rtc:signal") {
      const current = attachment.voice;
      if (!current || current.channelId !== msg.channelId) {
        return;
      }
      if (msg.targetParticipantId === participant.participantId) {
        return;
      }

      const bucket = this.getRateState(ws, now);
      if (now - bucket.rtcSignalWindowStart > 5000) {
        bucket.rtcSignalWindowStart = now;
        bucket.rtcSignalCount = 0;
      }
      bucket.rtcSignalCount += 1;
      if (bucket.rtcSignalCount > 300) {
        return;
      }

      const target = this.findSocketByParticipantId(msg.targetParticipantId);
      if (!target || target.attachment.voice?.channelId !== msg.channelId) {
        return;
      }

      this.sendTo(target.ws, {
        type: "rtc:signal",
        fromParticipantId: participant.participantId,
        channelId: msg.channelId,
        signal: msg.signal,
      });
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  private async handleJoin(
    ws: WebSocket,
    name: string,
    hostToken: string,
    clerkToken: string
  ): Promise<void> {
    const row = this.readRoomStateRow();
    if (!row) {
      this.sendTo(ws, { type: "error", message: "Screening room not found." });
      try {
        ws.close(1008, "Room not found");
      } catch {
        // ignore
      }
      return;
    }

    let userId = `guest_${crypto.randomUUID().slice(0, 8)}`;
    let isVerifiedUser = false;
    if (clerkToken && this.env.CLERK_SECRET_KEY) {
      try {
        const payload = await verifyToken(clerkToken, { secretKey: this.env.CLERK_SECRET_KEY });
        if (payload?.sub) {
          userId = payload.sub;
          isVerifiedUser = true;
        }
      } catch {
        // invalid/expired token falls back to guest
      }
    }

    const tokenMatches =
      hostToken.length > 0 && (await timingSafeEqualStrings(hostToken, row.host_token));
    const isHost = tokenMatches || (isVerifiedUser && userId === row.host_id);
    const role: ParticipantRole = isHost ? "host" : "viewer";
    const participantId = crypto.randomUUID().slice(0, 12);

    const participant: ParticipantInfo = {
      participantId,
      userId,
      name,
      role,
      rttMs: 0,
      driftMs: 0,
      syncStatus: "synced",
      buffering: false,
      joinedAt: Date.now(),
    };

    ws.serializeAttachment({ joined: true, participant, voice: null } satisfies SocketAttachment);

    const state = this.rowToState(row);
    const messages = this.readRecentMessages();
    const participants = this.getParticipants();
    const voiceChannels = this.readVoiceChannels();
    const voiceMembers = this.getVoiceMembers();

    this.sendTo(ws, {
      type: "welcome",
      participantId,
      role,
      state,
      participants,
      messages,
      voiceChannels,
      voiceMembers,
      serverTs: Date.now(),
    });

    this.broadcastParticipants(true);
    this.broadcastExcept(ws, {
      type: "presence",
      event: "join",
      name,
      role,
    });

    this.ctx.waitUntil(this.ctx.storage.deleteAlarm().catch(() => {}));
    this.scheduleD1Sync({ participantCount: participants.length });
  }

  private handleDisconnect(ws: WebSocket) {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    try {
      ws.serializeAttachment({ joined: false } satisfies SocketAttachment);
    } catch {
      // socket already torn down
    }
    try {
      ws.close();
    } catch {
      // already closed
    }

    if (!attachment || !attachment.joined) return;
    const meta = attachment.participant;

    const remaining = this.getParticipants().filter(
      (p) => p.participantId !== meta.participantId
    );

    // Clear stale typing indicator for departed user
    this.broadcast({
      type: "typing",
      participantId: meta.participantId,
      name: meta.name,
      isTyping: false,
    });

    this.broadcast({ type: "participants", participants: remaining });
    if (attachment.voice) {
      const remainingVoice = this.getVoiceMembers().filter(
        (m) => m.participantId !== meta.participantId
      );
      this.broadcast({
        type: "voice:state",
        channels: this.readVoiceChannels(),
        members: remainingVoice,
      });
    }
    this.broadcast({
      type: "presence",
      event: "leave",
      name: meta.name,
      role: meta.role,
    });

    // Strict buffering deadlock fix: if departing user was holding the buffer lock, resume now!
    const row = this.readRoomStateRow();
    if (row && row.paused_for_buffer === 1) {
      this.maybeResumeFromStrictBuffer(meta.name, Date.now(), remaining);
    }

    this.scheduleD1Sync({ participantCount: remaining.length });
    if (remaining.length === 0) {
      this.ctx.waitUntil(
        this.ctx.storage.setAlarm(Date.now() + IDLE_EXPIRE_MS).catch(() => {})
      );
    }
  }

  private maybeResumeFromStrictBuffer(
    actorName: string,
    now: number,
    explicitParticipants?: ParticipantInfo[]
  ) {
    const list = explicitParticipants || this.getParticipants();
    const anyoneStillBuffering = list.some((p) => p.buffering);
    if (!anyoneStillBuffering) {
      this.ctx.storage.sql.exec(
        `UPDATE room_state
         SET anchor_server_ts = ?, paused_for_buffer = 0, buffering_user = '', updated_at = ?
         WHERE id = 1`,
        now,
        now
      );
      this.invalidateCache();
      this.broadcastSync(actorName, "resumed");
    }
  }

  private scheduleD1Sync(patch: {
    participantCount?: number;
    isPlaying?: boolean;
    videoId?: string;
    isPublic?: boolean;
    hostId?: string;
    hostName?: string;
  }) {
    const row = this.readRoomStateRow();
    if (!row || !this.env?.DB) return;

    const code = row.code;
    const participantCount =
      patch.participantCount !== undefined
        ? patch.participantCount
        : this.getParticipants().length;
    const isPlaying =
      patch.isPlaying !== undefined ? (patch.isPlaying ? 1 : 0) : row.is_playing;
    const videoId = patch.videoId !== undefined ? patch.videoId : row.video_id;
    const isPublic =
      patch.isPublic !== undefined ? (patch.isPublic ? 1 : 0) : row.is_public;
    const hostId = patch.hostId !== undefined ? patch.hostId : row.host_id;
    const hostName = patch.hostName !== undefined ? patch.hostName : row.host_name;
    const now = Date.now();

    this.ctx.waitUntil(
      this.env.DB.prepare(
        `UPDATE rooms
         SET participant_count = ?, is_playing = ?, video_id = ?, is_public = ?,
             host_id = ?, host_name = ?, is_active = 1, last_active_at = ?
         WHERE code = ?`
      )
        .bind(participantCount, isPlaying, videoId, isPublic, hostId, hostName, now, code)
        .run()
        .catch((err) => {
          console.error(
            JSON.stringify({
              message: "d1_room_sync_failed",
              code,
              error: err instanceof Error ? err.message : String(err),
            })
          );
        })
    );
  }

  private invalidateCache() {
    this.cachedRow = null;
  }

  private readRoomStateRow(): RoomStateRow | null {
    if (this.cachedRow) return this.cachedRow;
    const rows = this.ctx.storage.sql
      .exec<RoomStateRow>("SELECT * FROM room_state WHERE id = 1")
      .toArray();
    this.cachedRow = rows[0] || null;
    return this.cachedRow;
  }

  private readRoomState(): RoomPlaybackState | null {
    const row = this.readRoomStateRow();
    return row ? this.rowToState(row) : null;
  }

  private parseQueue(raw: string): QueueVideoItem[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as QueueVideoItem[]) : [];
    } catch {
      return [];
    }
  }

  private parseLocalMeta(raw: string): LocalFileFingerprint | null {
    if (!raw) return null;
    try {
      return parseLocalFileMeta(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  private rowToState(row: RoomStateRow): RoomPlaybackState {
    return {
      code: row.code,
      title: row.title,
      hostId: row.host_id,
      hostName: row.host_name,
      videoId: row.video_id,
      videoTitle: row.video_title,
      videoUrl: row.video_url,
      posterUrl: row.poster_url,
      sourceType: (row.source_type as VideoSourceType) || "url",
      isPlaying: row.is_playing === 1,
      anchorTime: row.anchor_time,
      anchorServerTs: row.anchor_server_ts,
      playbackRate: row.playback_rate,
      bufferingPolicy: row.buffering_policy === "strict" ? "strict" : "catchup",
      pausedForBuffer: row.paused_for_buffer === 1,
      bufferingUser: row.buffering_user || "",
      isPublic: row.is_public === 1,
      queue: this.parseQueue(row.queue_json),
      localFileMeta: this.parseLocalMeta(row.local_file_meta),
    };
  }

  private computeLiveMediaTime(state: RoomPlaybackState): number {
    if (!state.isPlaying || state.pausedForBuffer) {
      return state.anchorTime;
    }
    const elapsedSec = Math.max(0, (Date.now() - state.anchorServerTs) / 1000);
    return state.anchorTime + elapsedSec * state.playbackRate;
  }

  /** Returns the MOST RECENT 120 messages in chronological order */
  private readRecentMessages(): ChatMessage[] {
    const rows = this.ctx.storage.sql
      .exec<MessageRow>(
        `SELECT * FROM (
           SELECT * FROM messages ORDER BY created_at DESC LIMIT 120
         ) ORDER BY created_at ASC`
      )
      .toArray();
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.user_name,
      role: (r.role as ChatMessage["role"]) || "viewer",
      text: r.text,
      mediaTime: r.media_time,
      createdAt: r.created_at,
    }));
  }

  private pruneOldMessages() {
    const cutoff = this.ctx.storage.sql
      .exec<{ created_at: number }>(
        `SELECT created_at FROM messages ORDER BY created_at DESC LIMIT 1 OFFSET ?`,
        MAX_STORED_MESSAGES
      )
      .toArray();
    if (cutoff.length > 0) {
      this.ctx.storage.sql.exec(
        "DELETE FROM messages WHERE created_at <= ?",
        cutoff[0].created_at
      );
    }
  }

  private appendSystemMessage(text: string, mediaTime: number): ChatMessage {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      userId: "system",
      userName: "System",
      role: "system",
      text,
      mediaTime,
      createdAt: Date.now(),
    };
    this.ctx.storage.sql.exec(
      `INSERT INTO messages (id, user_id, user_name, role, text, media_time, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      msg.id,
      msg.userId,
      msg.userName,
      msg.role,
      msg.text,
      msg.mediaTime,
      msg.createdAt
    );
    this.pruneOldMessages();
    return msg;
  }

  private getParticipants(): ParticipantInfo[] {
    const list: ParticipantInfo[] = [];
    for (const s of this.ctx.getWebSockets()) {
      const att = s.deserializeAttachment() as SocketAttachment | null;
      if (att?.joined) list.push(att.participant);
    }
    return list.sort((a, b) => {
      if (a.role !== b.role) return a.role === "host" ? -1 : 1;
      return a.joinedAt - b.joinedAt;
    });
  }

  private readVoiceChannels(): VoiceChannelInfo[] {
    const rows = this.ctx.storage.sql
      .exec<VoiceChannelRow>(
        `SELECT id, name, kind, is_default, created_by, created_by_id, created_at
         FROM voice_channels
         ORDER BY is_default DESC, created_at ASC`
      )
      .toArray();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: (r.kind === "video" ? "video" : "voice") as VoiceChannelKind,
      isDefault: r.is_default === 1,
      createdBy: r.created_by,
      createdAt: r.created_at,
    }));
  }

  private getVoiceMembers(): VoiceMemberState[] {
    const members: VoiceMemberState[] = [];
    for (const s of this.ctx.getWebSockets()) {
      const att = s.deserializeAttachment() as SocketAttachment | null;
      if (att?.joined && att.voice) {
        members.push({
          participantId: att.participant.participantId,
          userId: att.participant.userId,
          name: att.participant.name,
          role: att.participant.role,
          channelId: att.voice.channelId,
          muted: att.voice.muted,
          deafened: att.voice.deafened,
          videoEnabled: att.voice.videoEnabled,
          screenSharing: att.voice.screenSharing,
          speaking: att.voice.speaking,
          listenOnly: att.voice.listenOnly,
          joinedAt: att.voice.joinedAt,
        });
      }
    }
    return members.sort((a, b) => a.joinedAt - b.joinedAt);
  }

  private findSocketByParticipantId(
    participantId: string
  ): { ws: WebSocket; attachment: Extract<SocketAttachment, { joined: true }> } | null {
    for (const s of this.ctx.getWebSockets()) {
      const att = s.deserializeAttachment() as SocketAttachment | null;
      if (att?.joined && att.participant.participantId === participantId) {
        return { ws: s, attachment: att };
      }
    }
    return null;
  }

  private broadcastVoiceState() {
    this.broadcast({
      type: "voice:state",
      channels: this.readVoiceChannels(),
      members: this.getVoiceMembers(),
    });
  }

  private getRateState(ws: WebSocket, now: number): SocketRateState {
    let bucket = this.rateState.get(ws);
    if (!bucket) {
      bucket = {
        chatWindowStart: now,
        chatCount: 0,
        reactionWindowStart: now,
        reactionCount: 0,
        lastTypingTs: 0,
        lastTelemetryTs: 0,
        voiceChannelCreateWindowStart: now,
        voiceChannelCreateCount: 0,
        lastVoiceMediaTs: 0,
        rtcSignalWindowStart: now,
        rtcSignalCount: 0,
      };
      this.rateState.set(ws, bucket);
    }
    return bucket;
  }

  private broadcastParticipants(force = false) {
    const now = Date.now();
    if (!force && now - this.lastParticipantsBroadcastAt < 1500) {
      return;
    }
    this.lastParticipantsBroadcastAt = now;
    this.broadcast({ type: "participants", participants: this.getParticipants() });
  }

  private broadcastSync(actorName?: string, action?: string) {
    const state = this.readRoomState();
    if (!state) return;
    this.broadcast({
      type: "sync",
      state,
      serverTs: Date.now(),
      actorName,
      action,
    });
  }

  private sendTo(ws: WebSocket, payload: ServerWsMessage) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore closed socket
    }
  }

  private broadcast(payload: ServerWsMessage) {
    const encoded = JSON.stringify(payload);
    for (const s of this.ctx.getWebSockets()) {
      const att = s.deserializeAttachment() as SocketAttachment | null;
      if (!att?.joined) continue;
      try {
        s.send(encoded);
      } catch {
        // ignore closed socket
      }
    }
  }

  private broadcastExcept(sender: WebSocket, payload: ServerWsMessage) {
    const encoded = JSON.stringify(payload);
    for (const s of this.ctx.getWebSockets()) {
      if (s === sender) continue;
      const att = s.deserializeAttachment() as SocketAttachment | null;
      if (!att?.joined) continue;
      try {
        s.send(encoded);
      } catch {
        // ignore closed socket
      }
    }
  }
}
