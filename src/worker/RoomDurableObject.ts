import { DurableObject } from "cloudflare:workers";
import type {
  BufferingPolicy,
  ChatMessage,
  ClientWsMessage,
  ParticipantInfo,
  ParticipantRole,
  RoomPlaybackState,
  ServerWsMessage,
  VideoSourceType,
} from "../shared/types";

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

export class RoomDurableObject extends DurableObject<Record<string, unknown>> {
  constructor(ctx: DurableObjectState, env: Record<string, unknown>) {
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
    `);
  }

  /** RPC: Initialize or re-seed room state when created from API */
  async initRoom(input: RoomInitInput): Promise<RoomPlaybackState> {
    const now = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT INTO room_state (
        id, code, title, host_id, host_name, host_token,
        video_id, video_title, video_url, poster_url, source_type,
        is_playing, anchor_time, anchor_server_ts, playback_rate,
        buffering_policy, paused_for_buffer, buffering_user, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 1.0, 'catchup', 0, '', ?)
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
      now
    );

    const state = this.readRoomState()!;
    this.appendSystemMessage(`${input.hostName} opened the screening room`, 0);
    return state;
  }

  /** RPC: Get current room snapshot for HTTP inspection */
  async getSnapshot(): Promise<{
    exists: boolean;
    state?: RoomPlaybackState;
    participantCount: number;
  }> {
    const state = this.readRoomState();
    const participantCount = this.ctx.getWebSockets().length;
    if (!state) return { exists: false, participantCount: 0 };
    return { exists: true, state, participantCount };
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const row = this.readRoomStateRow();
    if (!row) {
      return new Response("Screening room not found", { status: 404 });
    }

    const userId = request.headers.get("x-sc-user-id") || `guest_${crypto.randomUUID().slice(0, 8)}`;
    const userName = (request.headers.get("x-sc-user-name") || "Guest").slice(0, 32);
    const hostToken = request.headers.get("x-sc-host-token") || "";
    const isVerifiedUser = request.headers.get("x-sc-verified") === "1";

    const isHost =
      (hostToken.length > 0 && hostToken === row.host_token) ||
      (isVerifiedUser && userId === row.host_id);

    const role: ParticipantRole = isHost ? "host" : "viewer";
    const participantId = crypto.randomUUID().slice(0, 12);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const participant: ParticipantInfo = {
      participantId,
      userId,
      name: userName,
      role,
      rttMs: 0,
      driftMs: 0,
      syncStatus: "synced",
      buffering: false,
      joinedAt: Date.now(),
    };

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(participant);

    const state = this.rowToState(row);
    const messages = this.readRecentMessages();
    const participants = this.getParticipants();

    this.sendTo(server, {
      type: "welcome",
      participantId,
      role,
      state,
      participants,
      messages,
      serverTs: Date.now(),
    });

    // Notify everyone else of updated roster & join notice
    this.broadcast({ type: "participants", participants });
    const joinMsg = this.appendSystemMessage(
      `${userName} joined as ${role === "host" ? "Host" : "Viewer"}`,
      this.computeLiveMediaTime(state)
    );
    this.broadcast({ type: "chat", message: joinMsg });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string") return;
    let msg: ClientWsMessage;
    try {
      msg = JSON.parse(raw) as ClientWsMessage;
    } catch {
      return;
    }

    const participant = ws.deserializeAttachment() as ParticipantInfo | null;
    if (!participant) return;

    // 1. Sub-millisecond NTP-style clock sync ping/pong
    if (msg.type === "ping") {
      this.sendTo(ws, {
        type: "pong",
        clientTs: msg.clientTs,
        serverTs: Date.now(),
      });
      return;
    }

    const row = this.readRoomStateRow();
    if (!row) return;
    const now = Date.now();

    // 2. Host-only playback controls (strictly enforced server-side)
    if (msg.type.startsWith("host:")) {
      if (participant.role !== "host") {
        this.sendTo(ws, {
          type: "error",
          message: "Only the room host can control playback.",
        });
        return;
      }

      if (msg.type === "host:play") {
        const mediaTime = Math.max(0, Number(msg.mediaTime) || 0);
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET is_playing = 1, anchor_time = ?, anchor_server_ts = ?,
               paused_for_buffer = 0, buffering_user = '', updated_at = ?
           WHERE id = 1`,
          mediaTime,
          now,
          now
        );
        this.broadcastSync(participant.name, "play");
        return;
      }

      if (msg.type === "host:pause") {
        const mediaTime = Math.max(0, Number(msg.mediaTime) || 0);
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET is_playing = 0, anchor_time = ?, anchor_server_ts = ?,
               paused_for_buffer = 0, buffering_user = '', updated_at = ?
           WHERE id = 1`,
          mediaTime,
          now,
          now
        );
        this.broadcastSync(participant.name, "pause");
        return;
      }

      if (msg.type === "host:seek") {
        const mediaTime = Math.max(0, Number(msg.mediaTime) || 0);
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET anchor_time = ?, anchor_server_ts = ?,
               paused_for_buffer = 0, buffering_user = '', updated_at = ?
           WHERE id = 1`,
          mediaTime,
          now,
          now
        );
        this.broadcastSync(participant.name, "seek");
        return;
      }

      if (msg.type === "host:rate") {
        const rate = Math.min(2, Math.max(0.5, Number(msg.playbackRate) || 1));
        const mediaTime = Math.max(0, Number(msg.mediaTime) || 0);
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET playback_rate = ?, anchor_time = ?, anchor_server_ts = ?, updated_at = ?
           WHERE id = 1`,
          rate,
          mediaTime,
          now,
          now
        );
        this.broadcastSync(participant.name, `speed ${rate}x`);
        const sys = this.appendSystemMessage(
          `${participant.name} set playback speed to ${rate}x`,
          mediaTime
        );
        this.broadcast({ type: "chat", message: sys });
        return;
      }

      if (msg.type === "host:media") {
        this.ctx.storage.sql.exec(
          `UPDATE room_state
           SET video_id = ?, video_title = ?, video_url = ?, poster_url = ?, source_type = ?,
               is_playing = 0, anchor_time = 0, anchor_server_ts = ?, playback_rate = 1.0,
               paused_for_buffer = 0, buffering_user = '', updated_at = ?
           WHERE id = 1`,
          msg.videoId,
          msg.videoTitle,
          msg.videoUrl,
          msg.posterUrl || "",
          msg.sourceType,
          now,
          now
        );
        this.broadcastSync(participant.name, `switched to ${msg.videoTitle}`);
        const sys = this.appendSystemMessage(
          `${participant.name} loaded "${msg.videoTitle}"`,
          0
        );
        this.broadcast({ type: "chat", message: sys });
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
        this.broadcastSync(participant.name, `policy:${policy}`);
        const sys = this.appendSystemMessage(
          `Buffering mode changed to ${policy === "strict" ? "Wait for Everyone" : "Auto Catch-Up"}`,
          this.computeLiveMediaTime(this.rowToState(row))
        );
        this.broadcast({ type: "chat", message: sys });
        return;
      }

      if (msg.type === "host:handoff") {
        const sockets = this.ctx.getWebSockets();
        let targetWs: WebSocket | null = null;
        let targetMeta: ParticipantInfo | null = null;

        for (const s of sockets) {
          const meta = s.deserializeAttachment() as ParticipantInfo | null;
          if (meta && meta.participantId === msg.targetParticipantId) {
            targetWs = s;
            targetMeta = meta;
            break;
          }
        }
        if (!targetWs || !targetMeta) return;

        // Demote current host, promote target
        const demoted: ParticipantInfo = { ...participant, role: "viewer" };
        const promoted: ParticipantInfo = { ...targetMeta, role: "host" };
        ws.serializeAttachment(demoted);
        targetWs.serializeAttachment(promoted);

        this.ctx.storage.sql.exec(
          `UPDATE room_state SET host_id = ?, host_name = ?, updated_at = ? WHERE id = 1`,
          promoted.userId,
          promoted.name,
          now
        );

        this.sendTo(ws, { type: "role", role: "viewer" });
        this.sendTo(targetWs, { type: "role", role: "host" });
        this.broadcast({ type: "participants", participants: this.getParticipants() });
        this.broadcastSync(promoted.name, "host handoff");

        const sys = this.appendSystemMessage(
          `${participant.name} passed Host controls to ${promoted.name}`,
          this.computeLiveMediaTime(this.rowToState(row))
        );
        this.broadcast({ type: "chat", message: sys });
        return;
      }
      return;
    }

    // 3. Viewer telemetry & strict-mode auto-pause coordination
    if (msg.type === "viewer:telemetry") {
      const updated: ParticipantInfo = {
        ...participant,
        rttMs: Math.max(0, Math.round(Number(msg.rttMs) || 0)),
        driftMs: Math.round(Number(msg.driftMs) || 0),
        syncStatus: msg.syncStatus,
        buffering: Boolean(msg.buffering),
      };
      ws.serializeAttachment(updated);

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
          this.broadcastSync(updated.name, "buffering");
        } else if (!updated.buffering && state.pausedForBuffer) {
          const anyoneStillBuffering = this.getParticipants().some((p) => p.buffering);
          if (!anyoneStillBuffering) {
            this.ctx.storage.sql.exec(
              `UPDATE room_state
               SET anchor_server_ts = ?, paused_for_buffer = 0, buffering_user = '', updated_at = ?
               WHERE id = 1`,
              now,
              now
            );
            this.broadcastSync(updated.name, "resumed");
          }
        }
      }

      this.broadcast({ type: "participants", participants: this.getParticipants() });
      return;
    }

    // 4. Real-time room chat
    if (msg.type === "chat:send") {
      const text = (msg.text || "").trim().slice(0, 600);
      if (!text) return;

      const mediaTime = Math.max(0, Number(msg.mediaTime) || 0);
      const chatMsg: ChatMessage = {
        id: crypto.randomUUID(),
        userId: participant.userId,
        userName: participant.name,
        role: participant.role,
        text,
        mediaTime,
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

      // Keep recent 150 messages per room
      this.ctx.storage.sql.exec(
        `DELETE FROM messages WHERE id NOT IN (
           SELECT id FROM messages ORDER BY created_at DESC LIMIT 150
         )`
      );

      this.broadcast({ type: "chat", message: chatMsg });
      return;
    }

    if (msg.type === "chat:typing") {
      this.broadcastExcept(ws, {
        type: "typing",
        participantId: participant.participantId,
        name: participant.name,
        isTyping: Boolean(msg.isTyping),
      });
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  private handleDisconnect(ws: WebSocket) {
    const meta = ws.deserializeAttachment() as ParticipantInfo | null;
    try {
      ws.close();
    } catch {
      // already closed
    }
    const remaining = this.getParticipants().filter(
      (p) => !meta || p.participantId !== meta.participantId
    );
    this.broadcast({ type: "participants", participants: remaining });

    if (meta) {
      const row = this.readRoomStateRow();
      const mediaTime = row ? this.computeLiveMediaTime(this.rowToState(row)) : 0;
      const leaveMsg = this.appendSystemMessage(`${meta.name} left the room`, mediaTime);
      this.broadcast({ type: "chat", message: leaveMsg });
    }
  }

  private readRoomStateRow(): RoomStateRow | null {
    const rows = this.ctx.storage.sql
      .exec<RoomStateRow>("SELECT * FROM room_state WHERE id = 1")
      .toArray();
    return rows[0] || null;
  }

  private readRoomState(): RoomPlaybackState | null {
    const row = this.readRoomStateRow();
    return row ? this.rowToState(row) : null;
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
    };
  }

  private computeLiveMediaTime(state: RoomPlaybackState): number {
    if (!state.isPlaying || state.pausedForBuffer) {
      return state.anchorTime;
    }
    const elapsedSec = Math.max(0, (Date.now() - state.anchorServerTs) / 1000);
    return state.anchorTime + elapsedSec * state.playbackRate;
  }

  private readRecentMessages(): ChatMessage[] {
    const rows = this.ctx.storage.sql
      .exec<MessageRow>("SELECT * FROM messages ORDER BY created_at ASC LIMIT 120")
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
    return msg;
  }

  private getParticipants(): ParticipantInfo[] {
    const list: ParticipantInfo[] = [];
    for (const s of this.ctx.getWebSockets()) {
      const meta = s.deserializeAttachment() as ParticipantInfo | null;
      if (meta) list.push(meta);
    }
    return list.sort((a, b) => {
      if (a.role !== b.role) return a.role === "host" ? -1 : 1;
      return a.joinedAt - b.joinedAt;
    });
  }

  private broadcastSync(actorName: string, action: string) {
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
      try {
        s.send(encoded);
      } catch {
        // ignore closed socket
      }
    }
  }
}
