import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BufferingPolicy,
  ChatMessage,
  ClientWsMessage,
  ParticipantInfo,
  ParticipantRole,
  RoomPlaybackState,
  ServerWsMessage,
  SyncStatus,
  VideoSourceType,
} from "../../shared/types";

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
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [rttMs, setRttMs] = useState<number>(0);
  const [lastActionNotice, setLastActionNotice] = useState<string>("");

  const wsRef = useRef<WebSocket | null>(null);
  const clockOffsetRef = useRef<number>(0);
  const bestRttRef = useRef<number>(Number.POSITIVE_INFINITY);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const send = useCallback((msg: ClientWsMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  /** Computes the authoritative server Unix timestamp right now */
  const getServerNow = useCallback(() => {
    return Date.now() + clockOffsetRef.current;
  }, []);

  /** Computes where the video should be at this exact millisecond */
  const computeExpectedTime = useCallback(
    (state: RoomPlaybackState | null): number => {
      if (!state) return 0;
      if (!state.isPlaying || state.pausedForBuffer) {
        return state.anchorTime;
      }
      const elapsedSec = Math.max(0, (getServerNow() - state.anchorServerTs) / 1000);
      return state.anchorTime + elapsedSec * state.playbackRate;
    },
    [getServerNow]
  );

  useEffect(() => {
    if (!enabled || !code || !displayName) return;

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
    };

    const connect = () => {
      if (cancelled) return;
      setConnectionState(attempt === 0 ? "connecting" : "reconnecting");
      setErrorMsg("");

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params = new URLSearchParams({
        name: displayName,
        hostToken: hostToken || "",
      });
      if (clerkToken) params.set("clerkToken", clerkToken);

      const wsUrl = `${proto}//${window.location.host}/ws/room/${encodeURIComponent(
        code.toUpperCase()
      )}?${params.toString()}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        bestRttRef.current = Number.POSITIVE_INFINITY;
        setConnectionState("connected");

        // Burst of 5 quick NTP-style clock pings to lock minimum RTT offset
        for (let i = 0; i < 5; i++) {
          window.setTimeout(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "ping", clientTs: Date.now() }));
            }
          }, i * 160);
        }

        // Ongoing clock-drift keepalive every 12 seconds
        pingIntervalRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping", clientTs: Date.now() }));
          }
        }, 12000);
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
          const now = Date.now();
          const rtt = Math.max(1, now - msg.clientTs);
          const estimatedOffset = msg.serverTs + rtt / 2 - now;

          // Keep the lowest-RTT sample during initial burst, then smooth EWMA
          if (rtt <= bestRttRef.current) {
            bestRttRef.current = rtt;
            clockOffsetRef.current = estimatedOffset;
          } else {
            clockOffsetRef.current = clockOffsetRef.current * 0.8 + estimatedOffset * 0.2;
          }
          setRttMs(Math.round(rtt));
          return;
        }

        if (msg.type === "welcome") {
          setParticipantId(msg.participantId);
          setRole(msg.role);
          setRoomState(msg.state);
          setParticipants(msg.participants);
          setMessages(msg.messages);
          clockOffsetRef.current = msg.serverTs - Date.now();
          return;
        }

        if (msg.type === "sync") {
          setRoomState(msg.state);
          if (msg.actorName && msg.action) {
            setLastActionNotice(`${msg.actorName} · ${msg.action}`);
            if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
            noticeTimerRef.current = window.setTimeout(() => setLastActionNotice(""), 2400);
          }
          return;
        }

        if (msg.type === "participants") {
          setParticipants(msg.participants);
          return;
        }

        if (msg.type === "role") {
          setRole(msg.role);
          return;
        }

        if (msg.type === "chat") {
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev.slice(-149), msg.message];
          });
          return;
        }

        if (msg.type === "typing") {
          setTypingUsers((prev) => {
            const next = { ...prev };
            if (msg.isTyping) {
              next[msg.participantId] = msg.name;
            } else {
              delete next[msg.participantId];
            }
            return next;
          });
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
          setErrorMsg("Connection interrupted—reconnecting to room server...");
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      clearTimers();
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [code, displayName, hostToken, clerkToken, enabled]);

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

  return {
    connectionState,
    errorMsg,
    participantId,
    role,
    roomState,
    participants,
    messages,
    typingUsers,
    rttMs,
    lastActionNotice,
    computeExpectedTime,
    hostPlay,
    hostPause,
    hostSeek,
    hostRate,
    hostSwitchMedia,
    hostSetPolicy,
    hostHandoff,
    sendTelemetry,
    sendChat,
    sendTyping,
  };
}
