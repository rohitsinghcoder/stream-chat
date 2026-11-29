import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BufferingPolicy,
  ChatMessage,
  ClientWsMessage,
  LocalFileFingerprint,
  ParticipantInfo,
  ParticipantRole,
  ReactionEmoji,
  RoomPlaybackState,
  RoomReaction,
  RtcSignalPayload,
  ServerWsMessage,
  SyncStatus,
  VideoSourceType,
  VoiceChannelInfo,
  VoiceChannelKind,
  VoiceMemberState,
} from "../../shared/types";

export type IncomingRtcSignalHandler = (payload: {
  fromParticipantId: string;
  channelId: string;
  signal: RtcSignalPayload;
}) => void;
import { MonotonicClockEstimator, computeExpectedMediaTime } from "../../shared/syncMath";
import { clearHostToken, rememberRecentRoom, saveHostToken } from "../lib/api";

export type ConnectionState = "idle" | "connecting" | "connected" | "reconnecting" | "error";

interface UseRoomSyncOptions {
  code: string;
  displayName: string;
  hostToken: string;
  clerkToken?: string | null;
  enabled: boolean;
}

export function useRoomSync({
  code,
  displayName,
  hostToken,
  clerkToken,
  enabled,
}: UseRoomSyncOptions) {
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [participantId, setParticipantId] = useState<string>("");
  const [role, setRole] = useState<ParticipantRole>("viewer");
  const [roomState, setRoomState] = useState<RoomPlaybackState | null>(null);
  const [participants, setParticipants] = useState<ParticipantInfo[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [voiceChannels, setVoiceChannels] = useState<VoiceChannelInfo[]>([]);
  const [voiceMembers, setVoiceMembers] = useState<VoiceMemberState[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [reactions, setReactions] = useState<RoomReaction[]>([]);
  const [rttMs, setRttMs] = useState<number>(0);
  const [lastActionNotice, setLastActionNotice] = useState<string>("");

  const wsRef = useRef<WebSocket | null>(null);
  const rtcSignalHandlerRef = useRef<IncomingRtcSignalHandler | null>(null);
  const setRtcSignalHandler = useCallback((handler: IncomingRtcSignalHandler | null) => {
    rtcSignalHandlerRef.current = handler;
  }, []);
  const clockRef = useRef<MonotonicClockEstimator>(new MonotonicClockEstimator());
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const burstTimersRef = useRef<number[]>([]);
  const noticeTimerRef = useRef<number | null>(null);
  const typingExpiryRef = useRef<Map<string, number>>(new Map());
  const reactionTimersRef = useRef<Set<number>>(new Set());

  // Keep latest tokens in refs so async Clerk token resolution or hostToken rotation
  // never causes a redundant WebSocket disconnect/reconnect cycle.
  const hostTokenRef = useRef(hostToken);
  hostTokenRef.current = hostToken;
  const clerkTokenRef = useRef(clerkToken);
  clerkTokenRef.current = clerkToken;

  const showNotice = useCallback((text: string) => {
    setLastActionNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setLastActionNotice(""), 2400);
  }, []);

  const send = useCallback((msg: ClientWsMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  /** Computes the authoritative server Unix timestamp right now using monotonic performance.now() */
  const getServerNow = useCallback(() => {
    return clockRef.current.getServerNow(performance.now());
  }, []);

  /** Computes where the video should be at this exact millisecond */
  const computeExpectedTime = useCallback(
    (state: RoomPlaybackState | null): number => {
      return computeExpectedMediaTime(state, getServerNow());
    },
    [getServerNow]
  );

  useEffect(() => {
    if (!enabled || !code || !displayName) return;

    rememberRecentRoom(code);

    let cancelled = false;
    let attempt = 0;

    const clearTimers = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (pingIntervalRef.current !== null) {
        window.clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
      for (const id of burstTimersRef.current) {
        window.clearTimeout(id);
      }
      burstTimersRef.current = [];
    };

    const connect = () => {
      if (cancelled) return;
      setConnectionState(attempt === 0 ? "connecting" : "reconnecting");
      setErrorMsg("");

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      // Zero tokens in query string — authentication happens in first WebSocket frame!
      const wsUrl = `${proto}//${window.location.host}/ws/room/${encodeURIComponent(
        code.toUpperCase()
      )}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        clockRef.current.reset();
        setConnectionState("connected");

        // 1. Authenticated join handshake frame
        ws.send(
          JSON.stringify({
            type: "join",
            name: displayName,
            hostToken: hostTokenRef.current || undefined,
            clerkToken: clerkTokenRef.current || undefined,
          } satisfies ClientWsMessage)
        );

        // 2. Burst of 4 monotonic NTP-style pings to lock minimum-RTT offset
        for (let i = 0; i < 4; i++) {
          const tid = window.setTimeout(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "ping", clientTs: performance.now() }));
            }
          }, i * 150);
          burstTimersRef.current.push(tid);
        }

        // 3. Steady-state clock recalibration every 20s (lower DO wakeups than 12s)
        pingIntervalRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping", clientTs: performance.now() }));
          }
        }, 20_000);
      };

      ws.onmessage = (ev) => {
        if (typeof ev.data !== "string") return;
        let msg: ServerWsMessage;
        try {
          msg = JSON.parse(ev.data) as ServerWsMessage;
        } catch {
          return;
        }

        if (msg.type === "pong") {
          const { rttMs: measuredRtt } = clockRef.current.recordPong(
            msg.clientTs,
            msg.serverTs,
            performance.now()
          );
          setRttMs(measuredRtt);
          return;
        }

        if (msg.type === "welcome") {
          setParticipantId(msg.participantId);
          setRole(msg.role);
          setRoomState(msg.state);
          setParticipants(msg.participants);
          setMessages(msg.messages);
          setVoiceChannels(msg.voiceChannels || []);
          setVoiceMembers(msg.voiceMembers || []);
          clockRef.current.seedFromServerTs(msg.serverTs, performance.now());
          return;
        }

        if (msg.type === "voice:state") {
          setVoiceChannels(msg.channels);
          setVoiceMembers(msg.members);
          return;
        }

        if (msg.type === "rtc:signal") {
          rtcSignalHandlerRef.current?.({
            fromParticipantId: msg.fromParticipantId,
            channelId: msg.channelId,
            signal: msg.signal,
          });
          return;
        }

        if (msg.type === "sync") {
          setRoomState(msg.state);
          if (msg.actorName && msg.action) {
            showNotice(`${msg.actorName} · ${msg.action}`);
          }
          return;
        }

        if (msg.type === "participants") {
          setParticipants(msg.participants);
          return;
        }

        if (msg.type === "role") {
          setRole(msg.role);
          if (msg.role === "host" && msg.hostToken) {
            hostTokenRef.current = msg.hostToken;
            saveHostToken(code, msg.hostToken);
          } else if (msg.role === "viewer") {
            hostTokenRef.current = "";
            clearHostToken(code);
          }
          return;
        }

        if (msg.type === "chat") {
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev.slice(-149), msg.message];
          });
          return;
        }

        if (msg.type === "presence") {
          showNotice(
            msg.event === "join"
              ? `${msg.name} joined${msg.role === "host" ? " as Host" : ""}`
              : `${msg.name} left the room`
          );
          return;
        }

        if (msg.type === "reaction") {
          setReactions((prev) => [...prev.slice(-14), msg.reaction]);
          const tid = window.setTimeout(() => {
            reactionTimersRef.current.delete(tid);
            setReactions((prev) => prev.filter((r) => r.id !== msg.reaction.id));
          }, 2600);
          reactionTimersRef.current.add(tid);
          return;
        }

        if (msg.type === "typing") {
          const existingTimer = typingExpiryRef.current.get(msg.participantId);
          if (existingTimer) {
            window.clearTimeout(existingTimer);
            typingExpiryRef.current.delete(msg.participantId);
          }

          setTypingUsers((prev) => {
            const next = { ...prev };
            if (msg.isTyping) {
              next[msg.participantId] = msg.name;
            } else {
              delete next[msg.participantId];
            }
            return next;
          });

          // Auto-expire typing indicator after 4s in case a stop packet is lost
          if (msg.isTyping) {
            const expTimer = window.setTimeout(() => {
              typingExpiryRef.current.delete(msg.participantId);
              setTypingUsers((prev) => {
                if (!(msg.participantId in prev)) return prev;
                const next = { ...prev };
                delete next[msg.participantId];
                return next;
              });
            }, 4000);
            typingExpiryRef.current.set(msg.participantId, expTimer);
          }
          return;
        }

        if (msg.type === "error") {
          setErrorMsg(msg.message);
        }
      };

      ws.onclose = () => {
        clearTimers();
        if (cancelled) return;
        attempt += 1;
        const delay = Math.min(8000, 600 * Math.pow(1.6, attempt - 1));
        setConnectionState("reconnecting");
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        if (!cancelled) {
          setErrorMsg("Connection interrupted—reconnecting to room server…");
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      clearTimers();
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      for (const tid of typingExpiryRef.current.values()) {
        window.clearTimeout(tid);
      }
      typingExpiryRef.current.clear();
      for (const tid of reactionTimersRef.current) {
        window.clearTimeout(tid);
      }
      reactionTimersRef.current.clear();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [code, displayName, enabled, showNotice]);

  const hostPlay = useCallback(
    (mediaTime: number) => send({ type: "host:play", mediaTime }),
    [send]
  );
  const hostPause = useCallback(
    (mediaTime: number) => send({ type: "host:pause", mediaTime }),
    [send]
  );
  const hostSeek = useCallback(
    (mediaTime: number) => send({ type: "host:seek", mediaTime }),
    [send]
  );
  const hostHeartbeat = useCallback(
    (mediaTime: number) => send({ type: "host:heartbeat", mediaTime }),
    [send]
  );
  const hostRate = useCallback(
    (playbackRate: number, mediaTime: number) =>
      send({ type: "host:rate", playbackRate, mediaTime }),
    [send]
  );
  const hostSwitchMedia = useCallback(
    (payload: {
      videoId: string;
      videoTitle: string;
      videoUrl: string;
      posterUrl: string;
      sourceType: VideoSourceType;
    }) => send({ type: "host:media", ...payload }),
    [send]
  );
  const hostSetPolicy = useCallback(
    (bufferingPolicy: BufferingPolicy) => send({ type: "host:policy", bufferingPolicy }),
    [send]
  );
  const hostSetVisibility = useCallback(
    (isPublic: boolean) => send({ type: "host:visibility", isPublic }),
    [send]
  );
  const hostQueueAdd = useCallback(
    (payload: {
      videoId: string;
      videoTitle: string;
      videoUrl: string;
      posterUrl: string;
      sourceType: VideoSourceType;
      durationSec?: number;
    }) => send({ type: "host:queue:add", ...payload }),
    [send]
  );
  const hostQueueRemove = useCallback(
    (queueItemId: string) => send({ type: "host:queue:remove", queueItemId }),
    [send]
  );
  const hostQueueNext = useCallback(() => send({ type: "host:queue:next" }), [send]);
  const hostShareFileMeta = useCallback(
    (meta: LocalFileFingerprint) => send({ type: "host:file-meta", meta }),
    [send]
  );
  const hostHandoff = useCallback(
    (targetParticipantId: string) => send({ type: "host:handoff", targetParticipantId }),
    [send]
  );
  const sendTelemetry = useCallback(
    (payload: { rttMs: number; driftMs: number; syncStatus: SyncStatus; buffering: boolean }) =>
      send({ type: "viewer:telemetry", ...payload }),
    [send]
  );
  const sendChat = useCallback(
    (text: string, mediaTime: number) => send({ type: "chat:send", text, mediaTime }),
    [send]
  );
  const sendTyping = useCallback(
    (isTyping: boolean) => send({ type: "chat:typing", isTyping }),
    [send]
  );
  const sendReaction = useCallback(
    (emoji: ReactionEmoji) => send({ type: "reaction:send", emoji }),
    [send]
  );
  const createVoiceChannel = useCallback(
    (name: string, kind: VoiceChannelKind) => send({ type: "voice:channel:create", name, kind }),
    [send]
  );
  const deleteVoiceChannel = useCallback(
    (channelId: string) => send({ type: "voice:channel:delete", channelId }),
    [send]
  );
  const sendVoiceJoin = useCallback(
    (payload: {
      channelId: string;
      muted: boolean;
      deafened: boolean;
      videoEnabled: boolean;
      screenSharing: boolean;
      listenOnly: boolean;
    }) => send({ type: "voice:join", ...payload }),
    [send]
  );
  const sendVoiceLeave = useCallback(() => send({ type: "voice:leave" }), [send]);
  const sendVoiceMedia = useCallback(
    (payload: {
      muted: boolean;
      deafened: boolean;
      videoEnabled: boolean;
      screenSharing: boolean;
      speaking: boolean;
      listenOnly: boolean;
    }) => send({ type: "voice:media", ...payload }),
    [send]
  );
  const sendRtcSignal = useCallback(
    (targetParticipantId: string, channelId: string, signal: RtcSignalPayload) =>
      send({ type: "rtc:signal", targetParticipantId, channelId, signal }),
    [send]
  );

  return {
    connectionState,
    errorMsg,
    participantId,
    role,
    roomState,
    participants,
    messages,
    voiceChannels,
    voiceMembers,
    typingUsers,
    reactions,
    rttMs,
    lastActionNotice,
    computeExpectedTime,
    hostPlay,
    hostPause,
    hostSeek,
    hostHeartbeat,
    hostRate,
    hostSwitchMedia,
    hostSetPolicy,
    hostSetVisibility,
    hostQueueAdd,
    hostQueueRemove,
    hostQueueNext,
    hostShareFileMeta,
    hostHandoff,
    sendTelemetry,
    sendChat,
    sendTyping,
    sendReaction,
    createVoiceChannel,
    deleteVoiceChannel,
    sendVoiceJoin,
    sendVoiceLeave,
    sendVoiceMedia,
    sendRtcSignal,
    setRtcSignalHandler,
  };
}
