import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  RtcSignalPayload,
  VoiceChannelInfo,
  VoiceMemberState,
} from "../../shared/types";
import { isPolitePeer, type DuckingLevel } from "../../shared/voiceMath";
import { fetchRtcIceServers } from "../lib/api";
import type { IncomingRtcSignalHandler } from "./useRoomSync";

export type PeerConnectionHealth = "connecting" | "connected" | "reconnecting" | "failed";

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
}

interface PeerEntry {
  peerId: string;
  channelId: string;
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  signalQueue: Promise<void>;
  remoteStream: MediaStream;
  audioSender: RTCRtpSender | null;
  videoSender: RTCRtpSender | null;
  iceRestartTimer: number | null;
  politeOfferTimer: number | null;
  vadSource: MediaStreamAudioSourceNode | null;
  vadAnalyser: AnalyserNode | null;
  vadData: Uint8Array<ArrayBuffer> | null;
  lastSpokeAt: number;
}

interface UseVoiceChannelsOptions {
  myParticipantId: string;
  voiceChannels: VoiceChannelInfo[];
  voiceMembers: VoiceMemberState[];
  sendVoiceJoin: (payload: {
    channelId: string;
    muted: boolean;
    deafened: boolean;
    videoEnabled: boolean;
    screenSharing: boolean;
    listenOnly: boolean;
  }) => void;
  sendVoiceLeave: () => void;
  sendVoiceMedia: (payload: {
    muted: boolean;
    deafened: boolean;
    videoEnabled: boolean;
    screenSharing: boolean;
    speaking: boolean;
    listenOnly: boolean;
  }) => void;
  sendRtcSignal: (targetParticipantId: string, channelId: string, signal: RtcSignalPayload) => void;
  setRtcSignalHandler: (handler: IncomingRtcSignalHandler | null) => void;
}

const DUCKING_STORAGE_KEY = "streamchat_voice_ducking";
const PTT_STORAGE_KEY = "streamchat_voice_ptt";
const VOICE_SPEAK_RMS_THRESHOLD = 0.022;
const LOCAL_SPEAK_HANG_MS = 380;
const DUCKING_ATTACK_MS = 140;
const DUCKING_RELEASE_MS = 950;

function readStoredDucking(): DuckingLevel {
  try {
    const raw = localStorage.getItem(DUCKING_STORAGE_KEY);
    if (raw === "off" || raw === "gentle" || raw === "standard" || raw === "strong") {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return "standard";
}

function readStoredPtt(): boolean {
  try {
    return localStorage.getItem(PTT_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function computeRms(analyser: AnalyserNode, buf: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buf);
  let sumSq = 0;
  for (let i = 0; i < buf.length; i++) {
    const norm = (buf[i] - 128) / 128;
    sumSq += norm * norm;
  }
  return Math.sqrt(sumSq / buf.length);
}

function targetVideoMaxBitrate(peerCount: number): number {
  if (peerCount <= 1) return 1_200_000;
  if (peerCount <= 3) return 650_000;
  return 350_000;
}

async function applyVideoBitrateCap(sender: RTCRtpSender | null, maxBitrate: number) {
  if (!sender || typeof sender.getParameters !== "function") return;
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0].maxBitrate = maxBitrate;
    params.encodings[0].maxFramerate = maxBitrate <= 350_000 ? 20 : 30;
    await sender.setParameters(params);
  } catch {
    // Some browsers disallow setParameters before negotiation completes
  }
}

export function useVoiceChannels({
  myParticipantId,
  voiceChannels,
  voiceMembers,
  sendVoiceJoin,
  sendVoiceLeave,
  sendVoiceMedia,
  sendRtcSignal,
  setRtcSignalHandler,
}: UseVoiceChannelsOptions) {
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [joiningChannelId, setJoiningChannelId] = useState<string | null>(null);
  const [muted, setMuted] = useState<boolean>(false);
  const [deafened, setDeafened] = useState<boolean>(false);
  const [videoEnabled, setVideoEnabled] = useState<boolean>(false);
  const [screenSharing, setScreenSharing] = useState<boolean>(false);
  const [listenOnly, setListenOnly] = useState<boolean>(false);
  const [localSpeaking, setLocalSpeaking] = useState<boolean>(false);
  const [voiceNotice, setVoiceNotice] = useState<string>("");
  const [iceProvider, setIceProvider] = useState<"cloudflare-turn" | "stun">("stun");
  const [duckingLevel, setDuckingLevelState] = useState<DuckingLevel>(readStoredDucking);
  const [isDuckingActive, setIsDuckingActive] = useState<boolean>(false);
  const [pushToTalkEnabled, setPushToTalkState] = useState<boolean>(readStoredPtt);
  const [pttPressed, setPttPressed] = useState<boolean>(false);
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});
  const [locallyMutedPeers, setLocallyMutedPeers] = useState<Record<string, boolean>>({});
  const [peerHealthMap, setPeerHealthMap] = useState<Record<string, PeerConnectionHealth>>({});
  const [remoteDetectedSpeaking, setRemoteDetectedSpeaking] = useState<Record<string, boolean>>({});
  const [audioInputs, setAudioInputs] = useState<MediaDeviceOption[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceOption[]>([]);
  const [selectedAudioInputId, setSelectedAudioInputId] = useState<string>("");
  const [selectedVideoInputId, setSelectedVideoInputId] = useState<string>("");
  const [streamsVersion, setStreamsVersion] = useState<number>(0);

  // Keep WebRTC objects, MediaStreams, and AudioContext strictly in refs (never React state)
  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const localAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const localCameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const localScreenTrackRef = useRef<MediaStreamTrack | null>(null);
  const localAudioStreamRef = useRef<MediaStream | null>(null);
  const localVideoPreviewStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const localVadSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const localVadAnalyserRef = useRef<AnalyserNode | null>(null);
  const localVadDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const iceCacheRef = useRef<{
    fetchedAt: number;
    iceServers: RTCIceServer[];
    provider: "cloudflare-turn" | "stun";
  } | null>(null);

  // Refs mirroring latest React state for callbacks without stale closures
  const myParticipantIdRef = useRef(myParticipantId);
  myParticipantIdRef.current = myParticipantId;
  const activeChannelIdRef = useRef(activeChannelId);
  activeChannelIdRef.current = activeChannelId;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;
  const videoEnabledRef = useRef(videoEnabled);
  videoEnabledRef.current = videoEnabled;
  const screenSharingRef = useRef(screenSharing);
  screenSharingRef.current = screenSharing;
  const listenOnlyRef = useRef(listenOnly);
  listenOnlyRef.current = listenOnly;
  const localSpeakingRef = useRef(localSpeaking);
  localSpeakingRef.current = localSpeaking;
  const pushToTalkRef = useRef(pushToTalkEnabled);
  pushToTalkRef.current = pushToTalkEnabled;
  const pttPressedRef = useRef(pttPressed);
  pttPressedRef.current = pttPressed;
  const voiceMembersRef = useRef(voiceMembers);
  voiceMembersRef.current = voiceMembers;
  const noticeTimerRef = useRef<number | null>(null);
  const pttReleaseTimerRef = useRef<number | null>(null);
  const lastLocalSpokeAtRef = useRef<number>(0);
  const duckingSpeechStartRef = useRef<number>(0);
  const duckingLastSpeechRef = useRef<number>(0);
  const prevParticipantIdRef = useRef<string>(myParticipantId);
  const joinSeqRef = useRef<number>(0);
  const unmountedRef = useRef<boolean>(false);

  const showVoiceNotice = useCallback((msg: string, durationMs = 4500) => {
    setVoiceNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    if (durationMs > 0) {
      noticeTimerRef.current = window.setTimeout(() => setVoiceNotice(""), durationMs);
    }
  }, []);

  const setDuckingLevel = useCallback((level: DuckingLevel) => {
    setDuckingLevelState(level);
    try {
      localStorage.setItem(DUCKING_STORAGE_KEY, level);
    } catch {
      // ignore
    }
  }, []);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === "suspended") {
      void audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const attachLocalVad = useCallback(
    (track: MediaStreamTrack | null) => {
      try {
        localVadSourceRef.current?.disconnect();
      } catch {
        // ignore
      }
      localVadSourceRef.current = null;
      localVadAnalyserRef.current = null;
      localVadDataRef.current = null;

      if (!track) return;
      const ctx = ensureAudioContext();
      if (!ctx) return;

      try {
        const stream = new MediaStream([track]);
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;
        source.connect(analyser);
        localVadSourceRef.current = source;
        localVadAnalyserRef.current = analyser;
        localVadDataRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      } catch {
        // Ignore Web Audio failures in restricted environments
      }
    },
    [ensureAudioContext]
  );

  const attachRemoteVad = useCallback(
    (entry: PeerEntry) => {
      if (entry.vadAnalyser || entry.remoteStream.getAudioTracks().length === 0) return;
      const ctx = ensureAudioContext();
      if (!ctx) return;
      try {
        const source = ctx.createMediaStreamSource(entry.remoteStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;
        // Intentionally NOT connected to ctx.destination: <audio> handles playback so browser AEC3 works
        source.connect(analyser);
        entry.vadSource = source;
        entry.vadAnalyser = analyser;
        entry.vadData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      } catch {
        // ignore
      }
    },
    [ensureAudioContext]
  );

  const refreshMediaDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics: MediaDeviceOption[] = [];
      const cams: MediaDeviceOption[] = [];
      for (const d of devices) {
        if (d.kind === "audioinput" && d.deviceId) {
          mics.push({
            deviceId: d.deviceId,
            label: d.label || `Microphone ${mics.length + 1}`,
          });
        } else if (d.kind === "videoinput" && d.deviceId) {
          cams.push({
            deviceId: d.deviceId,
            label: d.label || `Camera ${cams.length + 1}`,
          });
        }
      }
      setAudioInputs(mics);
      setVideoInputs(cams);
    } catch {
      // ignore enumeration errors
    }
  }, []);

  const syncLocalPreviewStream = useCallback(() => {
    const activeVideo = localScreenTrackRef.current || localCameraTrackRef.current;
    if (activeVideo) {
      localVideoPreviewStreamRef.current = new MediaStream([activeVideo]);
    } else {
      localVideoPreviewStreamRef.current = null;
    }
    setStreamsVersion((v) => v + 1);
  }, []);

  const broadcastMediaFlags = useCallback(
    (overrides?: {
      muted?: boolean;
      deafened?: boolean;
      videoEnabled?: boolean;
      screenSharing?: boolean;
      speaking?: boolean;
      listenOnly?: boolean;
    }) => {
      if (!activeChannelIdRef.current) return;
      const nextListenOnly = overrides?.listenOnly ?? listenOnlyRef.current;
      const nextDeafened = overrides?.deafened ?? deafenedRef.current;
      const nextMuted =
        (overrides?.muted ?? mutedRef.current) || nextDeafened || nextListenOnly;
      const nextVideo = overrides?.videoEnabled ?? videoEnabledRef.current;
      const nextScreen = overrides?.screenSharing ?? screenSharingRef.current;
      const nextSpeaking = nextMuted ? false : (overrides?.speaking ?? localSpeakingRef.current);

      sendVoiceMedia({
        muted: nextMuted,
        deafened: nextDeafened,
        videoEnabled: nextVideo,
        screenSharing: nextScreen,
        speaking: nextSpeaking,
        listenOnly: nextListenOnly,
      });
    },
    [sendVoiceMedia]
  );

  const getCachedIceServers = useCallback(async (): Promise<RTCIceServer[]> => {
    const cached = iceCacheRef.current;
    const ttlMs = cached?.provider === "cloudflare-turn" ? 20 * 60 * 1000 : 60 * 1000;
    if (cached && Date.now() - cached.fetchedAt < ttlMs) {
      return cached.iceServers;
    }
    const resp = await fetchRtcIceServers();
    iceCacheRef.current = {
      fetchedAt: Date.now(),
      iceServers: resp.iceServers,
      provider: resp.provider,
    };
    setIceProvider(resp.provider);
    return resp.iceServers;
  }, []);

  const removePeer = useCallback((peerId: string) => {
    const entry = peersRef.current.get(peerId);
    if (!entry) return;
    if (entry.iceRestartTimer) window.clearTimeout(entry.iceRestartTimer);
    if (entry.politeOfferTimer) window.clearTimeout(entry.politeOfferTimer);
    try {
      entry.vadSource?.disconnect();
    } catch {
      // ignore
    }
    try {
      entry.pc.onnegotiationneeded = null;
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.oniceconnectionstatechange = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.close();
    } catch {
      // ignore
    }
    peersRef.current.delete(peerId);
    setPeerHealthMap((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
    setRemoteDetectedSpeaking((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
    setStreamsVersion((v) => v + 1);
  }, []);

  const closeAllPeers = useCallback(() => {
    for (const peerId of Array.from(peersRef.current.keys())) {
      removePeer(peerId);
    }
  }, [removePeer]);

  const stopAllLocalTracks = useCallback(() => {
    attachLocalVad(null);
    if (localAudioTrackRef.current) {
      localAudioTrackRef.current.stop();
      localAudioTrackRef.current = null;
    }
    if (localCameraTrackRef.current) {
      localCameraTrackRef.current.stop();
      localCameraTrackRef.current = null;
    }
    if (localScreenTrackRef.current) {
      localScreenTrackRef.current.onended = null;
      localScreenTrackRef.current.stop();
      localScreenTrackRef.current = null;
    }
    localAudioStreamRef.current = null;
    localVideoPreviewStreamRef.current = null;
    setStreamsVersion((v) => v + 1);
  }, [attachLocalVad]);

  const getActiveOutgoingVideoTrack = useCallback((): MediaStreamTrack | null => {
    return localScreenTrackRef.current || localCameraTrackRef.current || null;
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string, channelId: string): PeerEntry | null => {
      const existing = peersRef.current.get(peerId);
      if (existing && existing.channelId === channelId) return existing;
      if (existing) removePeer(peerId);

      const myId = myParticipantIdRef.current;
      if (!myId || peerId === myId) return null;

      const iceServers = iceCacheRef.current?.iceServers || [
        { urls: ["stun:stun.cloudflare.com:3478"] },
        { urls: ["stun:stun.l.google.com:19302"] },
      ];

      const pc = new RTCPeerConnection({
        iceServers,
        iceCandidatePoolSize: 4,
        bundlePolicy: "max-bundle",
      });
      const entry: PeerEntry = {
        peerId,
        channelId,
        pc,
        polite: isPolitePeer(myId, peerId),
        makingOffer: false,
        ignoreOffer: false,
        isSettingRemoteAnswerPending: false,
        pendingCandidates: [],
        signalQueue: Promise.resolve(),
        remoteStream: new MediaStream(),
        audioSender: null,
        videoSender: null,
        iceRestartTimer: null,
        politeOfferTimer: null,
        vadSource: null,
        vadAnalyser: null,
        vadData: null,
        lastSpokeAt: 0,
      };
      peersRef.current.set(peerId, entry);
      setPeerHealthMap((prev) => ({ ...prev, [peerId]: "connecting" }));

      const sendOfferNow = async (iceRestart = false) => {
        if (pc.signalingState !== "stable" || entry.makingOffer) return;
        try {
          entry.makingOffer = true;
          const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
          const nextState = pc.signalingState as RTCSignalingState;
          if (nextState !== "stable") return;
          await pc.setLocalDescription(offer);
          if (pc.localDescription) {
            sendRtcSignal(peerId, channelId, {
              kind: "description",
              description: {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp,
              },
            });
          }
        } catch (err) {
          console.warn("[StreamChat RTC] offer failed", err);
        } finally {
          entry.makingOffer = false;
        }
      };

      // Attach current local audio & video tracks cleanly
      const audioTrack = localAudioTrackRef.current;
      if (audioTrack) {
        if (!localAudioStreamRef.current) {
          localAudioStreamRef.current = new MediaStream([audioTrack]);
        }
        entry.audioSender = pc.addTrack(audioTrack, localAudioStreamRef.current);
      }

      const activeVideoTrack = getActiveOutgoingVideoTrack();
      if (activeVideoTrack) {
        const videoStream = new MediaStream([activeVideoTrack]);
        entry.videoSender = pc.addTrack(activeVideoTrack, videoStream);
        void applyVideoBitrateCap(
          entry.videoSender,
          targetVideoMaxBitrate(peersRef.current.size)
        );
      }

      // W3C Perfect Negotiation: polite peer briefly yields on initial offer to avoid glare
      pc.onnegotiationneeded = () => {
        if (pc.signalingState === "closed") return;
        if (entry.polite && !pc.remoteDescription && pc.signalingState === "stable") {
          if (entry.politeOfferTimer) window.clearTimeout(entry.politeOfferTimer);
          entry.politeOfferTimer = window.setTimeout(() => {
            entry.politeOfferTimer = null;
            if (pc.signalingState === "stable" && !pc.remoteDescription) {
              void sendOfferNow(false);
            }
          }, 300);
          return;
        }
        void sendOfferNow(false);
      };

      // Trickle ICE candidate delivery
      pc.onicecandidate = ({ candidate }) => {
        if (!candidate || pc.signalingState === "closed") return;
        const json = candidate.toJSON();
        if (!json.candidate) return;
        sendRtcSignal(peerId, channelId, {
          kind: "candidate",
          candidate: {
            candidate: json.candidate,
            sdpMid: json.sdpMid ?? null,
            sdpMLineIndex: json.sdpMLineIndex ?? null,
            usernameFragment: json.usernameFragment ?? null,
          },
        });
      };

      // Incoming remote audio/video tracks
      pc.ontrack = (event) => {
        const track = event.track;
        if (!entry.remoteStream.getTracks().some((t) => t.id === track.id)) {
          entry.remoteStream.addTrack(track);
        }
        if (track.kind === "audio") {
          attachRemoteVad(entry);
        }
        track.onended = () => {
          try {
            entry.remoteStream.removeTrack(track);
          } catch {
            // ignore
          }
          setStreamsVersion((v) => v + 1);
        };
        track.onunmute = () => {
          setStreamsVersion((v) => v + 1);
        };
        setStreamsVersion((v) => v + 1);
      };

      const armIceRestartWatchdog = (delayMs: number) => {
        if (entry.iceRestartTimer) window.clearTimeout(entry.iceRestartTimer);
        // Polite peer waits slightly longer so impolite initiates first without glare,
        // while still recovering cleanly if the polite peer switched networks (e.g. Wi-Fi -> 5G).
        const effectiveDelay = entry.polite ? delayMs + 2500 : delayMs;
        entry.iceRestartTimer = window.setTimeout(() => {
          entry.iceRestartTimer = null;
          if (pc.signalingState === "closed") return;
          const st = pc.iceConnectionState;
          if (st === "connected" || st === "completed") return;
          void sendOfferNow(true);
        }, effectiveDelay);
      };

      const updateHealth = () => {
        const state = pc.iceConnectionState;
        const connState = pc.connectionState;
        if (entry.iceRestartTimer) {
          window.clearTimeout(entry.iceRestartTimer);
          entry.iceRestartTimer = null;
        }

        if (state === "connected" || state === "completed" || connState === "connected") {
          setPeerHealthMap((prev) => ({ ...prev, [peerId]: "connected" }));
          return;
        }

        if (state === "failed" || connState === "failed") {
          setPeerHealthMap((prev) => ({ ...prev, [peerId]: "failed" }));
          armIceRestartWatchdog(entry.polite ? 1200 : 200);
          return;
        }

        if (state === "disconnected") {
          setPeerHealthMap((prev) => ({ ...prev, [peerId]: "reconnecting" }));
          armIceRestartWatchdog(3500);
          return;
        }

        setPeerHealthMap((prev) => ({ ...prev, [peerId]: "connecting" }));
        armIceRestartWatchdog(7500);
      };

      pc.oniceconnectionstatechange = updateHealth;
      pc.onconnectionstatechange = updateHealth;
      armIceRestartWatchdog(7500);

      setStreamsVersion((v) => v + 1);
      return entry;
    },
    [attachRemoteVad, getActiveOutgoingVideoTrack, removePeer, sendRtcSignal]
  );

  // Register zero-render incoming WebRTC signaling handler (strictly serialized per peer)
  useEffect(() => {
    const handler: IncomingRtcSignalHandler = ({
      fromParticipantId,
      channelId,
      signal,
    }) => {
      if (!activeChannelIdRef.current || activeChannelIdRef.current !== channelId) {
        return;
      }

      const entry =
        peersRef.current.get(fromParticipantId) ||
        createPeerConnection(fromParticipantId, channelId);
      if (!entry || entry.pc.signalingState === "closed") return;

      entry.signalQueue = entry.signalQueue.then(async () => {
        const pc = entry.pc;
        if (pc.signalingState === "closed" || activeChannelIdRef.current !== channelId) {
          return;
        }

        try {
          if (signal.kind === "description") {
            if (entry.politeOfferTimer) {
              window.clearTimeout(entry.politeOfferTimer);
              entry.politeOfferTimer = null;
            }

            const description = signal.description;
            const readyForOffer =
              !entry.makingOffer &&
              (pc.signalingState === "stable" || entry.isSettingRemoteAnswerPending);
            const offerCollision = description.type === "offer" && !readyForOffer;

            entry.ignoreOffer = !entry.polite && offerCollision;
            if (entry.ignoreOffer) return;

            if (offerCollision && entry.polite && pc.signalingState !== "stable") {
              await pc.setLocalDescription({ type: "rollback" });
            }

            entry.isSettingRemoteAnswerPending = description.type === "answer";
            await pc.setRemoteDescription(description);
            entry.isSettingRemoteAnswerPending = false;

            while (entry.pendingCandidates.length > 0) {
              const queued = entry.pendingCandidates.shift()!;
              await pc.addIceCandidate(queued).catch(() => {});
            }

            if (description.type === "offer") {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (pc.localDescription) {
                sendRtcSignal(fromParticipantId, channelId, {
                  kind: "description",
                  description: {
                    type: pc.localDescription.type,
                    sdp: pc.localDescription.sdp,
                  },
                });
              }
            }
          } else if (signal.kind === "candidate") {
            if (!pc.remoteDescription) {
              if (entry.pendingCandidates.length < 64) {
                entry.pendingCandidates.push(signal.candidate);
              }
              return;
            }
            try {
              await pc.addIceCandidate(signal.candidate);
            } catch (err) {
              if (!entry.ignoreOffer) {
                console.warn("[StreamChat RTC] addIceCandidate failed", err);
              }
            }
          }
        } catch (err) {
          entry.isSettingRemoteAnswerPending = false;
          console.warn("[StreamChat RTC] signaling error", err);
        }
      });
    };

    setRtcSignalHandler(handler);
    return () => setRtcSignalHandler(null);
  }, [createPeerConnection, sendRtcSignal, setRtcSignalHandler]);

  const leaveChannel = useCallback(
    (notifyServer = true) => {
      joinSeqRef.current += 1;
      const wasActive = Boolean(activeChannelIdRef.current);
      activeChannelIdRef.current = null;
      setActiveChannelId(null);
      setJoiningChannelId(null);
      setMuted(false);
      setDeafened(false);
      setVideoEnabled(false);
      setScreenSharing(false);
      setListenOnly(false);
      setLocalSpeaking(false);
      setPttPressed(false);
      setIsDuckingActive(false);
      closeAllPeers();
      stopAllLocalTracks();
      if (notifyServer && wasActive) {
        sendVoiceLeave();
      }
    },
    [closeAllPeers, sendVoiceLeave, stopAllLocalTracks]
  );

  // Clean up automatically if our active custom channel is deleted by host
  useEffect(() => {
    if (!activeChannelId || voiceChannels.length === 0) return;
    if (!voiceChannels.some((c) => c.id === activeChannelId)) {
      leaveChannel(false);
      showVoiceNotice("You were disconnected because the channel was removed.");
    }
  }, [activeChannelId, voiceChannels, leaveChannel, showVoiceNotice]);

  // Seamlessly re-announce voice channel membership after a WebSocket reconnect
  useEffect(() => {
    const prevId = prevParticipantIdRef.current;
    prevParticipantIdRef.current = myParticipantId;
    if (!myParticipantId || !activeChannelIdRef.current) return;
    if (prevId && prevId !== myParticipantId) {
      closeAllPeers();
      sendVoiceJoin({
        channelId: activeChannelIdRef.current,
        muted: mutedRef.current || deafenedRef.current || listenOnlyRef.current,
        deafened: deafenedRef.current,
        videoEnabled: videoEnabledRef.current,
        screenSharing: screenSharingRef.current,
        listenOnly: listenOnlyRef.current,
      });
    }
  }, [myParticipantId, closeAllPeers, sendVoiceJoin]);

  // Reconcile active WebRTC peer connections whenever channel membership changes
  useEffect(() => {
    if (!activeChannelId || !myParticipantId) {
      if (peersRef.current.size > 0) closeAllPeers();
      return;
    }

    const activePeerIds = new Set(
      voiceMembers
        .filter((m) => m.channelId === activeChannelId && m.participantId !== myParticipantId)
        .map((m) => m.participantId)
    );

    // Tear down peers who left this channel
    for (const existingId of Array.from(peersRef.current.keys())) {
      if (!activePeerIds.has(existingId)) {
        removePeer(existingId);
      }
    }

    // Create connections for newly arrived peers
    for (const peerId of activePeerIds) {
      if (!peersRef.current.has(peerId)) {
        createPeerConnection(peerId, activeChannelId);
      }
    }

    // Rebalance adaptive mesh video bitrate across active peers
    const cap = targetVideoMaxBitrate(peersRef.current.size);
    for (const entry of peersRef.current.values()) {
      if (entry.videoSender) {
        void applyVideoBitrateCap(entry.videoSender, cap);
      }
    }
  }, [activeChannelId, myParticipantId, voiceMembers, closeAllPeers, createPeerConnection, removePeer]);

  const replaceOrAddVideoTrackForAllPeers = useCallback(
    async (track: MediaStreamTrack | null) => {
      const cap = targetVideoMaxBitrate(peersRef.current.size);
      const stream = track ? new MediaStream([track]) : null;
      for (const entry of peersRef.current.values()) {
        if (entry.pc.signalingState === "closed") continue;
        try {
          if (entry.videoSender) {
            await entry.videoSender.replaceTrack(track);
            if (track) void applyVideoBitrateCap(entry.videoSender, cap);
          } else if (track && stream) {
            entry.videoSender = entry.pc.addTrack(track, stream);
            void applyVideoBitrateCap(entry.videoSender, cap);
          }
        } catch {
          // ignore individual peer negotiation race
        }
      }
    },
    []
  );

  const toggleCamera = useCallback(async () => {
    if (!activeChannelIdRef.current) return;

    // Turn camera OFF
    if (videoEnabledRef.current) {
      if (localCameraTrackRef.current) {
        localCameraTrackRef.current.stop();
        localCameraTrackRef.current = null;
      }
      setVideoEnabled(false);
      videoEnabledRef.current = false;

      // If screen sharing is still active, keep sending screen; otherwise send null
      const fallbackTrack = localScreenTrackRef.current || null;
      await replaceOrAddVideoTrackForAllPeers(fallbackTrack);
      syncLocalPreviewStream();
      broadcastMediaFlags({ videoEnabled: false });
      return;
    }

    // Turn camera ON
    if (!navigator.mediaDevices?.getUserMedia) {
      showVoiceNotice("Camera access requires HTTPS or localhost.");
      return;
    }

    try {
      const acquireCamera = async (): Promise<MediaStream> => {
        const preferredVideo: MediaTrackConstraints = selectedVideoInputId
          ? { deviceId: { ideal: selectedVideoInputId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } }
          : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } };
        try {
          return await navigator.mediaDevices.getUserMedia({ video: preferredVideo, audio: false });
        } catch {
          return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
      };
      const attemptAtStart = joinSeqRef.current;
      const stream = await acquireCamera();
      const camTrack = stream.getVideoTracks()[0];
      if (!camTrack) return;

      // Guard against leaving/unmounting while camera prompt was open
      if (
        unmountedRef.current ||
        !activeChannelIdRef.current ||
        joinSeqRef.current !== attemptAtStart
      ) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localCameraTrackRef.current = camTrack;
      setVideoEnabled(true);
      videoEnabledRef.current = true;
      void refreshMediaDevices();

      // If not currently screen sharing, push camera track to all peers
      if (!localScreenTrackRef.current) {
        await replaceOrAddVideoTrackForAllPeers(camTrack);
      }
      syncLocalPreviewStream();
      broadcastMediaFlags({ videoEnabled: true });
    } catch {
      showVoiceNotice("Camera permission denied or no camera detected.");
    }
  }, [
    broadcastMediaFlags,
    refreshMediaDevices,
    replaceOrAddVideoTrackForAllPeers,
    selectedVideoInputId,
    showVoiceNotice,
    syncLocalPreviewStream,
  ]);

  const stopScreenShare = useCallback(async () => {
    if (!localScreenTrackRef.current) return;
    localScreenTrackRef.current.onended = null;
    localScreenTrackRef.current.stop();
    localScreenTrackRef.current = null;
    setScreenSharing(false);
    screenSharingRef.current = false;

    await replaceOrAddVideoTrackForAllPeers(localCameraTrackRef.current || null);
    syncLocalPreviewStream();
    broadcastMediaFlags({ screenSharing: false });
  }, [broadcastMediaFlags, replaceOrAddVideoTrackForAllPeers, syncLocalPreviewStream]);

  const toggleScreenShare = useCallback(async () => {
    if (!activeChannelIdRef.current) return;
    if (screenSharingRef.current) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showVoiceNotice("Screen sharing is not supported in this browser.");
      return;
    }
    try {
      const attemptAtStart = joinSeqRef.current;
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 24, max: 30 },
          width: { ideal: 1920, max: 1920 },
          height: { ideal: 1080, max: 1080 },
        },
        audio: false,
      });
      const screenTrack = stream.getVideoTracks()[0];
      if (!screenTrack) return;

      if (
        unmountedRef.current ||
        !activeChannelIdRef.current ||
        joinSeqRef.current !== attemptAtStart
      ) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localScreenTrackRef.current = screenTrack;
      screenTrack.onended = () => {
        void stopScreenShare();
      };
      setScreenSharing(true);
      screenSharingRef.current = true;

      await replaceOrAddVideoTrackForAllPeers(screenTrack);
      syncLocalPreviewStream();
      broadcastMediaFlags({ screenSharing: true });
    } catch {
      // User dismissed screen picker
    }
  }, [
    broadcastMediaFlags,
    replaceOrAddVideoTrackForAllPeers,
    showVoiceNotice,
    stopScreenShare,
    syncLocalPreviewStream,
  ]);

  const joinChannel = useCallback(
    async (channelId: string, options?: { withVideo?: boolean }) => {
      if (!myParticipantIdRef.current) return;

      // Already connected to this exact channel
      if (activeChannelIdRef.current === channelId) {
        if (options?.withVideo && !videoEnabledRef.current) {
          await toggleCamera();
        }
        return;
      }

      const myJoinSeq = ++joinSeqRef.current;
      setJoiningChannelId(channelId);
      ensureAudioContext();

      try {
        await getCachedIceServers();
        if (unmountedRef.current || joinSeqRef.current !== myJoinSeq) return;

        // Switching from another channel: reuse live mic/camera tracks seamlessly!
        if (activeChannelIdRef.current) {
          closeAllPeers();
          activeChannelIdRef.current = channelId;
          setActiveChannelId(channelId);
          sendVoiceJoin({
            channelId,
            muted: mutedRef.current || deafenedRef.current || listenOnlyRef.current,
            deafened: deafenedRef.current,
            videoEnabled: videoEnabledRef.current,
            screenSharing: screenSharingRef.current,
            listenOnly: listenOnlyRef.current,
          });
          if (options?.withVideo && !videoEnabledRef.current) {
            await toggleCamera();
          }
          return;
        }

        // Fresh join: acquire mic (and optionally camera), with graceful mobile-safe fallback
        let nextListenOnly = false;
        let nextVideoEnabled = false;
        const startMuted = pushToTalkRef.current;

        if (!navigator.mediaDevices?.getUserMedia) {
          nextListenOnly = true;
          showVoiceNotice("Joined in Listen-Only mode (microphone requires HTTPS or localhost).");
        } else {
          const audioConstraints: MediaTrackConstraints = {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            ...(selectedAudioInputId ? { deviceId: { ideal: selectedAudioInputId } } : {}),
          };
          const videoConstraints: MediaTrackConstraints | false = options?.withVideo
            ? selectedVideoInputId
              ? { deviceId: { ideal: selectedVideoInputId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } }
              : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } }
            : false;

          let stream: MediaStream | null = null;
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: audioConstraints,
              video: videoConstraints,
            });
          } catch {
            if (options?.withVideo) {
              // Retry with unconstrained camera (avoids OverconstrainedError on portrait mobile cameras)
              try {
                stream = await navigator.mediaDevices.getUserMedia({
                  audio: audioConstraints,
                  video: true,
                });
              } catch {
                // Fall back to voice-only before listen-only
                try {
                  stream = await navigator.mediaDevices.getUserMedia({
                    audio: audioConstraints,
                    video: false,
                  });
                  showVoiceNotice("Camera unavailable — joined with voice only.");
                } catch {
                  stream = null;
                }
              }
            }
          }

          // Abort cleanly if user cancelled/left/unmounted while permission dialog was open
          if (unmountedRef.current || joinSeqRef.current !== myJoinSeq) {
            stream?.getTracks().forEach((t) => t.stop());
            return;
          }

          if (stream) {
            const audioTrack = stream.getAudioTracks()[0] || null;
            const camTrack = stream.getVideoTracks()[0] || null;
            if (audioTrack) {
              audioTrack.enabled = !startMuted;
              localAudioTrackRef.current = audioTrack;
              localAudioStreamRef.current = new MediaStream([audioTrack]);
              attachLocalVad(audioTrack);
            } else {
              nextListenOnly = true;
            }
            if (camTrack) {
              localCameraTrackRef.current = camTrack;
              nextVideoEnabled = true;
            }
            void refreshMediaDevices();
          } else {
            nextListenOnly = true;
            showVoiceNotice(
              "No microphone detected or permission denied — joined in Listen-Only mode."
            );
          }
        }

        const effectiveMuted = nextListenOnly || startMuted;
        setListenOnly(nextListenOnly);
        listenOnlyRef.current = nextListenOnly;
        setMuted(effectiveMuted);
        mutedRef.current = effectiveMuted;
        setDeafened(false);
        deafenedRef.current = false;
        setVideoEnabled(nextVideoEnabled);
        videoEnabledRef.current = nextVideoEnabled;
        setScreenSharing(false);
        screenSharingRef.current = false;
        setLocalSpeaking(false);
        localSpeakingRef.current = false;

        activeChannelIdRef.current = channelId;
        setActiveChannelId(channelId);
        syncLocalPreviewStream();

        sendVoiceJoin({
          channelId,
          muted: effectiveMuted,
          deafened: false,
          videoEnabled: nextVideoEnabled,
          screenSharing: false,
          listenOnly: nextListenOnly,
        });
      } finally {
        setJoiningChannelId(null);
      }
    },
    [
      attachLocalVad,
      closeAllPeers,
      ensureAudioContext,
      getCachedIceServers,
      refreshMediaDevices,
      selectedAudioInputId,
      selectedVideoInputId,
      sendVoiceJoin,
      showVoiceNotice,
      syncLocalPreviewStream,
      toggleCamera,
    ]
  );

  const retryEnableMic = useCallback(async () => {
    if (!activeChannelIdRef.current || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const attemptAtStart = joinSeqRef.current;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(selectedAudioInputId ? { deviceId: { ideal: selectedAudioInputId } } : {}),
        },
        video: false,
      });
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) return;

      if (
        unmountedRef.current ||
        !activeChannelIdRef.current ||
        joinSeqRef.current !== attemptAtStart
      ) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const startMuted = pushToTalkRef.current;
      audioTrack.enabled = !startMuted;
      localAudioTrackRef.current = audioTrack;
      localAudioStreamRef.current = new MediaStream([audioTrack]);
      attachLocalVad(audioTrack);
      setListenOnly(false);
      listenOnlyRef.current = false;
      setMuted(startMuted);
      mutedRef.current = startMuted;
      void refreshMediaDevices();

      for (const entry of peersRef.current.values()) {
        if (entry.pc.signalingState === "closed") continue;
        if (entry.audioSender) {
          await entry.audioSender.replaceTrack(audioTrack).catch(() => {});
        } else {
          entry.audioSender = entry.pc.addTrack(audioTrack, localAudioStreamRef.current);
        }
      }

      broadcastMediaFlags({ listenOnly: false, muted: startMuted });
      showVoiceNotice("Microphone enabled.");
    } catch {
      showVoiceNotice("Still unable to access microphone. Check browser permissions.");
    }
  }, [
    attachLocalVad,
    broadcastMediaFlags,
    refreshMediaDevices,
    selectedAudioInputId,
    showVoiceNotice,
  ]);

  const toggleMute = useCallback(() => {
    if (!activeChannelIdRef.current) return;
    if (listenOnlyRef.current) {
      void retryEnableMic();
      return;
    }

    const nextMuted = !mutedRef.current;
    setMuted(nextMuted);
    mutedRef.current = nextMuted;

    // Unmuting automatically undeafens (Discord standard behavior)
    let nextDeafened = deafenedRef.current;
    if (!nextMuted && nextDeafened) {
      nextDeafened = false;
      setDeafened(false);
      deafenedRef.current = false;
    }

    if (localAudioTrackRef.current) {
      localAudioTrackRef.current.enabled = !nextMuted;
    }
    if (nextMuted) {
      setLocalSpeaking(false);
      localSpeakingRef.current = false;
    }
    broadcastMediaFlags({ muted: nextMuted, deafened: nextDeafened, speaking: false });
  }, [broadcastMediaFlags, retryEnableMic]);

  const toggleDeafen = useCallback(() => {
    if (!activeChannelIdRef.current) return;
    const nextDeafened = !deafenedRef.current;
    setDeafened(nextDeafened);
    deafenedRef.current = nextDeafened;

    const nextMuted = nextDeafened
      ? true
      : listenOnlyRef.current || pushToTalkRef.current;
    setMuted(nextMuted);
    mutedRef.current = nextMuted;
    if (localAudioTrackRef.current) {
      localAudioTrackRef.current.enabled = !nextMuted;
    }
    if (nextMuted) {
      setLocalSpeaking(false);
      localSpeakingRef.current = false;
    }
    broadcastMediaFlags({ muted: nextMuted, deafened: nextDeafened, speaking: false });
  }, [broadcastMediaFlags]);

  const setPushToTalkEnabled = useCallback(
    (enabled: boolean) => {
      setPushToTalkState(enabled);
      pushToTalkRef.current = enabled;
      try {
        localStorage.setItem(PTT_STORAGE_KEY, enabled ? "1" : "0");
      } catch {
        // ignore
      }
      if (activeChannelIdRef.current && !listenOnlyRef.current && !deafenedRef.current) {
        const nextMuted = enabled;
        setMuted(nextMuted);
        mutedRef.current = nextMuted;
        if (localAudioTrackRef.current) {
          localAudioTrackRef.current.enabled = !nextMuted;
        }
        broadcastMediaFlags({ muted: nextMuted, speaking: false });
      }
    },
    [broadcastMediaFlags]
  );

  const setPttActive = useCallback(
    (active: boolean) => {
      if (
        !activeChannelIdRef.current ||
        !pushToTalkRef.current ||
        listenOnlyRef.current ||
        deafenedRef.current
      ) {
        return;
      }
      if (pttReleaseTimerRef.current) {
        window.clearTimeout(pttReleaseTimerRef.current);
        pttReleaseTimerRef.current = null;
      }
      if (active) {
        if (!pttPressedRef.current) {
          setPttPressed(true);
          pttPressedRef.current = true;
          setMuted(false);
          mutedRef.current = false;
          if (localAudioTrackRef.current) localAudioTrackRef.current.enabled = true;
          broadcastMediaFlags({ muted: false });
        }
      } else {
        pttReleaseTimerRef.current = window.setTimeout(() => {
          setPttPressed(false);
          pttPressedRef.current = false;
          setMuted(true);
          mutedRef.current = true;
          if (localAudioTrackRef.current) localAudioTrackRef.current.enabled = false;
          setLocalSpeaking(false);
          localSpeakingRef.current = false;
          broadcastMediaFlags({ muted: true, speaking: false });
        }, 220);
      }
    },
    [broadcastMediaFlags]
  );

  // Global Push-to-Talk hotkey (Hold `V` to speak — avoids `Space` playback conflict!)
  useEffect(() => {
    if (!activeChannelId || !pushToTalkEnabled) return;
    const isTypingTarget = (el: EventTarget | null) => {
      const node = el as HTMLElement | null;
      const tag = node?.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(node?.isContentEditable)
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "KeyV" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      setPttActive(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "KeyV") return;
      setPttActive(false);
    };
    const onBlur = () => setPttActive(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [activeChannelId, pushToTalkEnabled, setPttActive]);

  const switchAudioInput = useCallback(
    async (deviceId: string) => {
      setSelectedAudioInputId(deviceId);
      if (!activeChannelIdRef.current || listenOnlyRef.current || !navigator.mediaDevices?.getUserMedia) {
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        const newTrack = stream.getAudioTracks()[0];
        if (!newTrack) return;
        newTrack.enabled = !mutedRef.current;

        const oldTrack = localAudioTrackRef.current;
        localAudioTrackRef.current = newTrack;
        localAudioStreamRef.current = new MediaStream([newTrack]);
        attachLocalVad(newTrack);

        for (const entry of peersRef.current.values()) {
          if (entry.pc.signalingState === "closed") continue;
          if (entry.audioSender) {
            await entry.audioSender.replaceTrack(newTrack).catch(() => {});
          } else {
            entry.audioSender = entry.pc.addTrack(newTrack, localAudioStreamRef.current);
          }
        }
        oldTrack?.stop();
      } catch {
        showVoiceNotice("Could not switch microphone device.");
      }
    },
    [attachLocalVad, showVoiceNotice]
  );

  const switchVideoInput = useCallback(
    async (deviceId: string) => {
      setSelectedVideoInputId(deviceId);
      if (!activeChannelIdRef.current || !videoEnabledRef.current || !navigator.mediaDevices?.getUserMedia) {
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } }
            : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } },
          audio: false,
        });
        const newTrack = stream.getVideoTracks()[0];
        if (!newTrack) return;
        const oldTrack = localCameraTrackRef.current;
        localCameraTrackRef.current = newTrack;
        if (!localScreenTrackRef.current) {
          await replaceOrAddVideoTrackForAllPeers(newTrack);
        }
        syncLocalPreviewStream();
        oldTrack?.stop();
      } catch {
        showVoiceNotice("Could not switch camera device.");
      }
    },
    [replaceOrAddVideoTrackForAllPeers, showVoiceNotice, syncLocalPreviewStream]
  );

  const setPeerVolume = useCallback((peerId: string, vol: number) => {
    const clamped = Math.min(1, Math.max(0, Number(vol.toFixed(2))));
    setPeerVolumes((prev) => ({ ...prev, [peerId]: clamped }));
  }, []);

  const toggleLocalPeerMute = useCallback((peerId: string) => {
    setLocallyMutedPeers((prev) => ({ ...prev, [peerId]: !prev[peerId] }));
  }, []);

  // Real-time Web Audio VAD + Smart Audio Ducking hysteresis loop (100ms)
  useEffect(() => {
    if (!activeChannelId) {
      setIsDuckingActive(false);
      setLocalSpeaking(false);
      setRemoteDetectedSpeaking({});
      return;
    }

    const interval = window.setInterval(() => {
      const now = Date.now();

      // 1. Local microphone Voice Activity Detection
      let nextLocalSpeaking = false;
      if (
        !mutedRef.current &&
        !deafenedRef.current &&
        !listenOnlyRef.current &&
        localVadAnalyserRef.current &&
        localVadDataRef.current
      ) {
        const rms = computeRms(localVadAnalyserRef.current, localVadDataRef.current);
        if (rms >= VOICE_SPEAK_RMS_THRESHOLD) {
          lastLocalSpokeAtRef.current = now;
        }
        nextLocalSpeaking = now - lastLocalSpokeAtRef.current < LOCAL_SPEAK_HANG_MS;
      }

      if (nextLocalSpeaking !== localSpeakingRef.current) {
        localSpeakingRef.current = nextLocalSpeaking;
        setLocalSpeaking(nextLocalSpeaking);
        broadcastMediaFlags({ speaking: nextLocalSpeaking });
      }

      // 2. Remote peer Voice Activity Detection
      let anyRemoteSpeakingNow = false;
      const detectedMap: Record<string, boolean> = {};

      for (const [peerId, entry] of peersRef.current.entries()) {
        if (entry.vadAnalyser && entry.vadData) {
          const rms = computeRms(entry.vadAnalyser, entry.vadData);
          if (rms >= VOICE_SPEAK_RMS_THRESHOLD) {
            entry.lastSpokeAt = now;
          }
          const active = now - entry.lastSpokeAt < LOCAL_SPEAK_HANG_MS;
          if (active) {
            detectedMap[peerId] = true;
            anyRemoteSpeakingNow = true;
          }
        }
      }

      // Also honor remote server speaking flags (helpful if AudioContext hasn't attached yet)
      for (const m of voiceMembersRef.current) {
        if (
          m.channelId === activeChannelIdRef.current &&
          m.participantId !== myParticipantIdRef.current &&
          m.speaking &&
          !m.muted
        ) {
          detectedMap[m.participantId] = true;
          anyRemoteSpeakingNow = true;
        }
      }

      setRemoteDetectedSpeaking((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(detectedMap);
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => Boolean(prev[k]) === Boolean(detectedMap[k]))
        ) {
          return prev;
        }
        return detectedMap;
      });

      // 3. Smart Audio Ducking attack/release envelope
      if (deafenedRef.current) {
        duckingSpeechStartRef.current = 0;
        duckingLastSpeechRef.current = 0;
        setIsDuckingActive(false);
        return;
      }

      if (anyRemoteSpeakingNow) {
        if (duckingSpeechStartRef.current === 0) {
          duckingSpeechStartRef.current = now;
        }
        duckingLastSpeechRef.current = now;
        if (now - duckingSpeechStartRef.current >= DUCKING_ATTACK_MS) {
          setIsDuckingActive(true);
        }
      } else {
        duckingSpeechStartRef.current = 0;
        if (
          duckingLastSpeechRef.current > 0 &&
          now - duckingLastSpeechRef.current >= DUCKING_RELEASE_MS
        ) {
          duckingLastSpeechRef.current = 0;
          setIsDuckingActive(false);
        }
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [activeChannelId, broadcastMediaFlags]);

  // Keep mic/camera dropdowns fresh when plugging in Bluetooth/USB devices mid-call
  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const onChange = () => {
      void refreshMediaDevices();
    };
    md.addEventListener("devicechange", onChange);
    return () => md.removeEventListener("devicechange", onChange);
  }, [refreshMediaDevices]);

  // Full cleanup on unmount
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      joinSeqRef.current += 1;
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (pttReleaseTimerRef.current) window.clearTimeout(pttReleaseTimerRef.current);
      for (const peerId of Array.from(peersRef.current.keys())) {
        const entry = peersRef.current.get(peerId);
        if (entry) {
          if (entry.iceRestartTimer) window.clearTimeout(entry.iceRestartTimer);
          if (entry.politeOfferTimer) window.clearTimeout(entry.politeOfferTimer);
          try {
            entry.vadSource?.disconnect();
            entry.pc.close();
          } catch {
            // ignore
          }
        }
      }
      peersRef.current.clear();
      localAudioTrackRef.current?.stop();
      localCameraTrackRef.current?.stop();
      localScreenTrackRef.current?.stop();
      void audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  // Derive stable snapshots for UI rendering
  const activeChannel = useMemo(
    () => voiceChannels.find((c) => c.id === activeChannelId) || null,
    [voiceChannels, activeChannelId]
  );

  const activeChannelMembers = useMemo(
    () =>
      activeChannelId
        ? voiceMembers.filter((m) => m.channelId === activeChannelId)
        : [],
    [voiceMembers, activeChannelId]
  );

  const remoteStreams = useMemo(() => {
    const map: Record<string, MediaStream> = {};
    for (const [peerId, entry] of peersRef.current.entries()) {
      map[peerId] = entry.remoteStream;
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamsVersion]);

  const localVideoStream = useMemo(() => {
    return localVideoPreviewStreamRef.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamsVersion]);

  const speakingParticipantIds = useMemo(() => {
    const set = new Set<string>();
    if (localSpeaking && myParticipantId) set.add(myParticipantId);
    for (const [peerId, active] of Object.entries(remoteDetectedSpeaking)) {
      if (active) set.add(peerId);
    }
    for (const m of voiceMembers) {
      if (m.speaking && !m.muted) set.add(m.participantId);
    }
    return set;
  }, [localSpeaking, myParticipantId, remoteDetectedSpeaking, voiceMembers]);

  return {
    activeChannelId,
    activeChannel,
    joiningChannelId,
    activeChannelMembers,
    muted,
    deafened,
    videoEnabled,
    screenSharing,
    listenOnly,
    localSpeaking,
    speakingParticipantIds,
    voiceNotice,
    clearVoiceNotice: () => setVoiceNotice(""),
    iceProvider,
    duckingLevel,
    setDuckingLevel,
    isDuckingActive,
    pushToTalkEnabled,
    setPushToTalkEnabled,
    pttPressed,
    setPttActive,
    peerVolumes,
    setPeerVolume,
    locallyMutedPeers,
    toggleLocalPeerMute,
    peerHealthMap,
    remoteStreams,
    localVideoStream,
    streamsVersion,
    audioInputs,
    videoInputs,
    selectedAudioInputId,
    selectedVideoInputId,
    joinChannel,
    leaveChannel,
    toggleMute,
    toggleDeafen,
    toggleCamera,
    toggleScreenShare,
    retryEnableMic,
    switchAudioInput,
    switchVideoInput,
    refreshMediaDevices,
  };
}
