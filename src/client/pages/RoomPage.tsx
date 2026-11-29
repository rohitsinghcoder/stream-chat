import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Film,
  Globe,
  Headphones,
  ListPlus,
  Lock,
  Mic,
  MicOff,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  PhoneOff,
  Play,
  Share2,
  SkipForward,
  Sun,
  Trash2,
  Video,
  VideoOff,
  Wifi,
  X,
} from "lucide-react";
import type { VideoItem } from "../../shared/types";
import {
  fetchRoomSnapshot,
  fetchVideos,
  getHostToken,
  getSavedDisplayName,
  rememberRecentRoom,
  saveDisplayName,
} from "../lib/api";
import { useTheme } from "../context/ThemeContext";
import { useRoomSync } from "../hooks/useRoomSync";
import { useVoiceChannels } from "../hooks/useVoiceChannels";
import { SyncedPlayer } from "../components/SyncedPlayer";
import { RoomSidebar, type SidebarTab } from "../components/RoomSidebar";
import { ThemeDropdown } from "../components/ThemeDropdown";
import { RemoteAudioRack } from "../components/voice/RemoteAudioRack";
import { VoiceChannelsPanel } from "../components/voice/VoiceChannelsPanel";
import { VoiceDock, type CallStageMode } from "../components/voice/VoiceDock";
import { VoiceCallStage } from "../components/voice/VoiceCallStage";

interface RoomPageProps {
  userDisplayName: string;
  getClerkToken?: () => Promise<string | null>;
}

const DIM_ROOM_KEY = "streamchat_room_dim";

export function RoomPage({ userDisplayName, getClerkToken }: RoomPageProps) {
  const { code: rawCode } = useParams();
  const code = (rawCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const { theme, isLight } = useTheme();
  const isSlipBox = theme === "slipbox";

  const [checkingRoom, setCheckingRoom] = useState(true);
  const [notFoundError, setNotFoundError] = useState("");
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewPoster, setPreviewPoster] = useState("");
  const [previewHost, setPreviewHost] = useState("");
  const [previewCount, setPreviewCount] = useState(0);

  const initialName = userDisplayName || getSavedDisplayName();
  const [joinedName, setJoinedName] = useState<string>(initialName);
  const [nameDraft, setNameDraft] = useState<string>(initialName);
  const [hasEntered, setHasEntered] = useState<boolean>(
    Boolean(initialName && (getHostToken(code) || userDisplayName))
  );

  const [clerkToken, setClerkToken] = useState<string | null>(null);
  const [clerkReady, setClerkReady] = useState<boolean>(!getClerkToken);
  const [sidebarOpen, setSidebarOpen] = useState(
    () =>
      !(
        typeof window !== "undefined" &&
        window.innerWidth > window.innerHeight &&
        window.innerHeight <= 540
      )
  );
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("chat");
  const [callStageMode, setCallStageMode] = useState<CallStageMode>("strip");
  const [collapsedUnread, setCollapsedUnread] = useState(0);
  const [dimBooth, setDimBooth] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DIM_ROOM_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedMode, setCopiedMode] = useState<"link" | "code" | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [libraryVideos, setLibraryVideos] = useState<VideoItem[]>([]);

  // Ref instead of state so 8x/sec video time ticks NEVER re-render RoomPage or RoomSidebar!
  const mediaTimeRef = useRef<number>(0);
  const getMediaTime = useCallback(() => mediaTimeRef.current, []);
  const prevMsgCountRef = useRef<number>(0);
  const shareRef = useRef<HTMLDivElement | null>(null);

  const effectiveDimmed = dimBooth && theme !== "dark";

  const toggleDimBooth = () => {
    setDimBooth((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(DIM_ROOM_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > window.innerHeight && window.innerHeight <= 540) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("orientationchange", onResize);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("orientationchange", onResize);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    if (!shareOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (shareRef.current && !shareRef.current.contains(e.target as Node)) {
        setShareOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShareOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [shareOpen]);

  useEffect(() => {
    if (!switcherOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSwitcherOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [switcherOpen]);

  useEffect(() => {
    if (userDisplayName && !joinedName) {
      setJoinedName(userDisplayName);
      setNameDraft(userDisplayName);
      setHasEntered(true);
    }
  }, [userDisplayName, joinedName]);

  useEffect(() => {
    if (!getClerkToken) {
      setClerkReady(true);
      return;
    }
    let active = true;
    void getClerkToken()
      .then((t) => {
        if (active) setClerkToken(t);
      })
      .catch(() => {
        if (active) setClerkToken(null);
      })
      .finally(() => {
        if (active) setClerkReady(true);
      });
    return () => {
      active = false;
    };
  }, [getClerkToken]);

  useEffect(() => {
    let active = true;
    setCheckingRoom(true);
    setNotFoundError("");

    fetchRoomSnapshot(code)
      .then((snap) => {
        if (!active) return;
        rememberRecentRoom(code);
        setPreviewTitle(snap.state?.videoTitle || snap.state?.title || code);
        setPreviewPoster(snap.state?.posterUrl || "");
        setPreviewHost(snap.state?.hostName || "Host");
        setPreviewCount(snap.participantCount);
      })
      .catch((err) => {
        if (!active) return;
        setNotFoundError(err instanceof Error ? err.message : "Room not found.");
      })
      .finally(() => {
        if (active) setCheckingRoom(false);
      });

    return () => {
      active = false;
    };
  }, [code]);

  useEffect(() => {
    if (!switcherOpen || libraryVideos.length > 0) return;
    void fetchVideos(clerkToken)
      .then(setLibraryVideos)
      .catch(() => {});
  }, [switcherOpen, libraryVideos.length, clerkToken]);

  const hostToken = getHostToken(code);

  const sync = useRoomSync({
    code,
    displayName: joinedName,
    hostToken,
    clerkToken,
    enabled: !checkingRoom && !notFoundError && hasEntered && Boolean(joinedName) && clerkReady,
  });

  const voice = useVoiceChannels({
    myParticipantId: sync.participantId,
    voiceChannels: sync.voiceChannels,
    voiceMembers: sync.voiceMembers,
    sendVoiceJoin: sync.sendVoiceJoin,
    sendVoiceLeave: sync.sendVoiceLeave,
    sendVoiceMedia: sync.sendVoiceMedia,
    sendRtcSignal: sync.sendRtcSignal,
    setRtcSignalHandler: sync.setRtcSignalHandler,
  });

  const handleJoinVoiceChannel = useCallback(
    (channelId: string, options?: { withVideo?: boolean }) => {
      if (callStageMode === "minimized") {
        setCallStageMode("strip");
      }
      void voice.joinChannel(channelId, options);
    },
    [callStageMode, voice]
  );

  const handleToggleCameraWithStage = useCallback(() => {
    if (!voice.videoEnabled && callStageMode === "minimized") {
      setCallStageMode("strip");
    }
    void voice.toggleCamera();
  }, [callStageMode, voice]);

  const handleToggleScreenWithStage = useCallback(() => {
    if (!voice.screenSharing && callStageMode === "minimized") {
      setCallStageMode("strip");
    }
    void voice.toggleScreenShare();
  }, [callStageMode, voice]);

  // Track unread chat messages while sidebar is collapsed
  useEffect(() => {
    const added = sync.messages.length - prevMsgCountRef.current;
    prevMsgCountRef.current = sync.messages.length;
    if (sidebarOpen) {
      setCollapsedUnread(0);
    } else if (added > 0) {
      const chatAdded = sync.messages.slice(-added).filter((m) => m.role !== "system").length;
      if (chatAdded > 0) setCollapsedUnread((c) => c + chatAdded);
    }
  }, [sync.messages, sidebarOpen]);

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = nameDraft.trim().slice(0, 32);
    if (!clean) return;
    saveDisplayName(clean);
    setJoinedName(clean);
    setHasEntered(true);
  };

  const inviteUrl = `${window.location.origin}/room/${code}`;
  const activeTitle = sync.roomState?.videoTitle || previewTitle;
  const queueCount = sync.roomState?.queue?.length || 0;

  const copyText = async (text: string, mode: "link" | "code") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      // clipboard blocked
    }
  };

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Watch "${activeTitle}" with me on Stream Chat!\nJoin link: ${inviteUrl}\nRoom code: ${code}`
  )}`;

  if (checkingRoom) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-cinema)] px-4">
        <div className="flex items-center gap-3 text-sm text-[var(--text-secondary)]">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--accent-amber)]" />
          <span>Connecting to screening room {code}…</span>
        </div>
      </div>
    );
  }

  if (notFoundError) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-cinema)] px-4 text-center">
        <Film className="mb-3 h-9 w-9 text-[var(--text-muted)]" />
        <h1 className="font-display-world text-xl font-bold text-[var(--text-primary)]">
          Screening Room Not Found
        </h1>
        <p className="mt-1.5 max-w-sm text-sm text-[var(--text-secondary)]">{notFoundError}</p>
        <Link
          to="/"
          className="world-cta mt-5 inline-flex h-10 items-center gap-2 bg-[var(--accent-amber)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-amber-hover)]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Library</span>
        </Link>
      </div>
    );
  }

  // Frictionless Guest Name Entry (Zero signup wall!)
  if (!hasEntered) {
    return (
      <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[var(--bg-cinema)] px-4">
        {previewPoster && !isLight && (
          <div className="pointer-events-none absolute inset-0">
            <img
              src={previewPoster}
              alt=""
              className="h-full w-full scale-105 object-cover opacity-20 blur-sm"
            />
            <div className="absolute inset-0 bg-[#090a0d]/80" />
          </div>
        )}
        {isLight && (
          <img
            src="/art/botanical-olive.jpg"
            alt=""
            aria-hidden="true"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            className="botanical-canopy-mask pointer-events-none fixed top-0 right-0 h-[460px] w-[420px] object-cover opacity-35 select-none"
          />
        )}

        <div className="world-card relative w-full max-w-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 sm:p-7">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Library</span>
          </Link>

          <h1 className="font-display-world mt-4 text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Join {previewTitle}
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Hosted by <strong className="text-[var(--text-primary)]">{previewHost}</strong> · Room{" "}
            <span className="font-mono-tabular text-[var(--accent-amber)]">{code}</span>
            {previewCount > 0 ? ` · ${previewCount} watching` : ""}
          </p>

          <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="guest-name-input"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Display Name
              </label>
              <input
                id="guest-name-input"
                type="text"
                autoFocus
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Enter your name for chat"
                maxLength={32}
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={!nameDraft.trim()}
              className={`world-cta h-10 w-full text-sm font-bold transition-colors ${
                nameDraft.trim()
                  ? "bg-[var(--accent-amber)] text-[var(--accent-ink)] hover:bg-[var(--accent-amber-hover)] cursor-pointer"
                  : "border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-muted)] cursor-not-allowed"
              }`}
            >
              Enter Screening Room
            </button>
          </form>
        </div>
      </div>
    );
  }

  const totalVoiceCount = sync.voiceMembers.length;
  const connectedPeerCount = Math.max(0, voice.activeChannelMembers.length - 1);
  const activeVideoCount = voice.activeChannelMembers.filter(
    (m) => m.videoEnabled || m.screenSharing
  ).length;

  const channelsPanelElement = (
    <VoiceChannelsPanel
      channels={sync.voiceChannels}
      members={sync.voiceMembers}
      activeChannelId={voice.activeChannelId}
      joiningChannelId={voice.joiningChannelId}
      myParticipantId={sync.participantId}
      myRole={sync.role}
      speakingParticipantIds={voice.speakingParticipantIds}
      listenOnly={voice.listenOnly}
      voiceNotice={voice.voiceNotice}
      peerVolumes={voice.peerVolumes}
      locallyMutedPeers={voice.locallyMutedPeers}
      onJoinChannel={handleJoinVoiceChannel}
      onCreateChannel={sync.createVoiceChannel}
      onDeleteChannel={sync.deleteVoiceChannel}
      onSetPeerVolume={voice.setPeerVolume}
      onToggleLocalPeerMute={voice.toggleLocalPeerMute}
      onRetryMic={() => void voice.retryEnableMic()}
      onDismissNotice={voice.clearVoiceNotice}
    />
  );

  const voiceDockElement = voice.activeChannel ? (
    <VoiceDock
      activeChannel={voice.activeChannel}
      connectedPeerCount={connectedPeerCount}
      activeVideoCount={activeVideoCount}
      muted={voice.muted}
      deafened={voice.deafened}
      videoEnabled={voice.videoEnabled}
      screenSharing={voice.screenSharing}
      listenOnly={voice.listenOnly}
      isDuckingActive={voice.isDuckingActive}
      duckingLevel={voice.duckingLevel}
      pushToTalkEnabled={voice.pushToTalkEnabled}
      pttPressed={voice.pttPressed}
      stageMode={callStageMode}
      iceProvider={voice.iceProvider}
      audioInputs={voice.audioInputs}
      videoInputs={voice.videoInputs}
      selectedAudioInputId={voice.selectedAudioInputId}
      selectedVideoInputId={voice.selectedVideoInputId}
      onToggleMute={voice.toggleMute}
      onToggleDeafen={voice.toggleDeafen}
      onToggleCamera={handleToggleCameraWithStage}
      onToggleScreenShare={handleToggleScreenWithStage}
      onLeave={() => voice.leaveChannel(true)}
      onStageModeChange={setCallStageMode}
      onDuckingChange={voice.setDuckingLevel}
      onPushToTalkChange={voice.setPushToTalkEnabled}
      onPttActiveChange={voice.setPttActive}
      onSelectAudioInput={(id) => void voice.switchAudioInput(id)}
      onSelectVideoInput={(id) => void voice.switchVideoInput(id)}
    />
  ) : null;

  const voiceCallStageElement = voice.activeChannel ? (
    <VoiceCallStage
      activeChannel={voice.activeChannel}
      members={voice.activeChannelMembers}
      myParticipantId={sync.participantId}
      speakingParticipantIds={voice.speakingParticipantIds}
      localVideoStream={voice.localVideoStream}
      remoteStreams={voice.remoteStreams}
      streamsVersion={voice.streamsVersion}
      peerHealthMap={voice.peerHealthMap}
      locallyMutedPeers={voice.locallyMutedPeers}
      stageMode={callStageMode}
      muted={voice.muted}
      videoEnabled={voice.videoEnabled}
      screenSharing={voice.screenSharing}
      onStageModeChange={setCallStageMode}
      onToggleLocalPeerMute={voice.toggleLocalPeerMute}
      onToggleMute={voice.toggleMute}
      onToggleCamera={handleToggleCameraWithStage}
      onToggleScreenShare={handleToggleScreenWithStage}
      onLeave={() => voice.leaveChannel(true)}
    />
  ) : null;

  const fullscreenChatElement = (
    <RoomSidebar
      compact
      messages={sync.messages}
      participants={sync.participants}
      typingUsers={sync.typingUsers}
      myParticipantId={sync.participantId}
      myRole={sync.role}
      getMediaTime={getMediaTime}
      voiceDockSlot={voiceDockElement}
      onSendChat={sync.sendChat}
      onSendTyping={sync.sendTyping}
      onHandoffHost={sync.hostHandoff}
      onSeekToTimestamp={sync.role === "host" ? sync.hostSeek : undefined}
    />
  );

  return (
    <div
      data-theme={effectiveDimmed ? "dark" : undefined}
      className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--bg-cinema)] text-[var(--text-primary)]"
    >
      {/* Persistent WebRTC Audio Output Rack (survives tab switches, collapse & fullscreen) */}
      <RemoteAudioRack
        activeChannelMembers={voice.activeChannelMembers}
        myParticipantId={sync.participantId}
        remoteStreams={voice.remoteStreams}
        deafened={voice.deafened}
        peerVolumes={voice.peerVolumes}
        locallyMutedPeers={voice.locallyMutedPeers}
        streamsVersion={voice.streamsVersion}
      />
      {/* Slim Theater Top Bar */}
      <header className="flex h-13 w-full shrink-0 items-center justify-between gap-2 border-b border-[var(--header-border)] bg-[var(--bg-header)] px-3 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden sm:gap-2.5">
          <Link
            to="/"
            aria-label="Back to library"
            title="Back to Screening Library"
            className="world-control flex h-8 w-8 shrink-0 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <h1 className="font-display-world truncate text-sm font-bold text-[var(--text-on-canvas)] sm:text-base">
              {activeTitle}
            </h1>
            {sync.role === "host" && (
              <span
                className={`hidden shrink-0 items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide sm:inline-flex ${
                  isSlipBox && !effectiveDimmed
                    ? "rounded-[2px] bg-[#e6be60] text-[#171715]"
                    : `bg-[var(--accent-soft)] text-[var(--accent-amber)] ${
                        isLight && !effectiveDimmed ? "rounded-full" : "rounded"
                      }`
                }`}
              >
                <Crown className="h-3 w-3" />
                Host
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Auto-dim Cinema Booth Toggle (for non-dark themes at night) */}
          {theme !== "dark" && (
            <button
              type="button"
              onClick={toggleDimBooth}
              aria-label={effectiveDimmed ? "Restore theme lights" : "Dim theater lights"}
              title={effectiveDimmed ? "Restore theme colors in room" : "Dim room to Dark Cinema"}
              className={`world-control flex h-8 w-8 items-center justify-center border transition-colors cursor-pointer ${
                effectiveDimmed
                  ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-amber)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              }`}
            >
              {effectiveDimmed ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          )}

          {/* 5-Theme Switcher Dropdown inside room */}
          <ThemeDropdown compact />

          {/* Live Edge RTT Badge */}
          <div
            className="world-control font-mono-tabular hidden h-8 items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs md:inline-flex"
            title="Live round-trip time to edge sync room"
          >
            <Wifi
              className={`h-3.5 w-3.5 ${
                sync.connectionState === "connected"
                  ? "text-[var(--sync-green)]"
                  : "text-[var(--sync-warn)]"
              }`}
            />
            <span className="text-[var(--text-secondary)]">
              {sync.connectionState === "connected"
                ? sync.rttMs > 0
                  ? `${sync.rttMs}ms`
                  : "Live"
                : "Reconnecting…"}
            </span>
          </div>

          {/* Discord-Style Voice & Video Channel Quick Control */}
          {voice.activeChannel ? (
            <div className="world-control inline-flex h-8 items-center gap-1 border border-[var(--sync-green)]/45 bg-[var(--sync-green)]/12 px-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(true);
                  setSidebarTab("channels");
                }}
                title={`Connected to ${voice.activeChannel.name} — view channels`}
                className="inline-flex items-center gap-1.5 px-1.5 font-semibold text-[var(--sync-green-text)] hover:opacity-85 cursor-pointer"
              >
                <span className="h-2 w-2 rounded-full bg-[var(--sync-green)]" />
                <span className="hidden max-w-[96px] truncate sm:inline">
                  {voice.activeChannel.name}
                </span>
              </button>
              <button
                type="button"
                onClick={voice.toggleMute}
                aria-label={voice.muted ? "Unmute mic" : "Mute mic"}
                title={voice.muted ? "Unmute mic" : "Mute mic"}
                className={`flex h-6 w-6 items-center justify-center rounded transition-colors cursor-pointer ${
                  voice.muted || voice.listenOnly
                    ? "bg-[var(--sync-error)]/20 text-[var(--sync-error-text)]"
                    : "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                {voice.muted || voice.listenOnly ? (
                  <MicOff className="h-3.5 w-3.5" />
                ) : (
                  <Mic className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={handleToggleCameraWithStage}
                aria-label={voice.videoEnabled ? "Turn camera off" : "Turn camera on"}
                title={voice.videoEnabled ? "Turn camera off" : "Turn camera on"}
                className={`hidden h-6 w-6 items-center justify-center rounded transition-colors cursor-pointer sm:flex ${
                  voice.videoEnabled
                    ? "bg-[var(--sync-green)]/25 text-[var(--sync-green-text)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                {voice.videoEnabled ? (
                  <Video className="h-3.5 w-3.5" />
                ) : (
                  <VideoOff className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => voice.leaveChannel(true)}
                aria-label="Leave voice channel"
                title="Disconnect from voice channel"
                className="flex h-6 w-6 items-center justify-center rounded text-[var(--sync-error-text)] transition-colors hover:bg-[var(--sync-error)] hover:text-white cursor-pointer"
              >
                <PhoneOff className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(true);
                setSidebarTab("channels");
              }}
              title="Open Discord-style Voice & Video Channels"
              aria-label="Open voice and video channels"
              className="world-control inline-flex h-8 items-center gap-1.5 whitespace-nowrap border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--sync-green)]/60 hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Headphones
                className={`h-3.5 w-3.5 ${
                  totalVoiceCount > 0 ? "text-[var(--sync-green)]" : ""
                }`}
              />
              <span className="hidden sm:inline">Voice</span>
              {totalVoiceCount > 0 && (
                <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full bg-[var(--sync-green)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--sync-green-text)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--sync-green)]" />
                  {totalVoiceCount}
                </span>
              )}
            </button>
          )}

          {/* 1-Click Invite, Share & Privacy Popover */}
          <div ref={shareRef} className="relative">
            <button
              type="button"
              onClick={() => setShareOpen((o) => !o)}
              aria-expanded={shareOpen}
              className={`world-control inline-flex h-8 items-center gap-1.5 whitespace-nowrap border px-2.5 text-xs font-semibold transition-colors cursor-pointer sm:px-3 ${
                isSlipBox && !effectiveDimmed
                  ? "border-transparent bg-[#faf6ee] text-[#171715] hover:bg-[#e6be60]"
                  : "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-amber)] hover:bg-[var(--accent-amber)] hover:text-[var(--accent-ink)]"
              }`}
            >
              <Share2 className="h-3.5 w-3.5" />
              <span className={voice.activeChannel ? "hidden sm:inline" : ""}>Invite</span>
              <span className="font-mono-tabular hidden opacity-90 sm:inline">{code}</span>
            </button>

            {shareOpen && (
              <div
                role="dialog"
                aria-label="Invite friends to screening room"
                className="world-card absolute top-full right-0 z-50 mt-2 w-72 border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <p className="font-display-world text-sm font-bold text-[var(--text-primary)]">
                    Invite Friends
                  </p>
                  <button
                    type="button"
                    onClick={() => setShareOpen(false)}
                    aria-label="Close invite menu"
                    className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Friends join in one click with just a display name—no signup needed.
                </p>

                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => void copyText(inviteUrl, "link")}
                    className="world-cta flex h-9 w-full items-center justify-between bg-[var(--accent-amber)] px-3.5 text-xs font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-amber-hover)] cursor-pointer"
                  >
                    <span>{copiedMode === "link" ? "Invite Link Copied" : "Copy Invite Link"}</span>
                    {copiedMode === "link" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText(code, "code")}
                      className="world-control flex h-8 items-center justify-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-amber)] cursor-pointer"
                    >
                      {copiedMode === "code" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--sync-green)]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          <span className="font-mono-tabular">{code}</span>
                        </>
                      )}
                    </button>

                    <a
                      href={whatsappShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="world-control flex h-8 items-center justify-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--sync-green-text)] hover:border-[var(--sync-green)]"
                    >
                      <span>WhatsApp</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  {/* Host Privacy Toggle */}
                  {sync.role === "host" && sync.roomState && (
                    <div className="mt-2 border-t border-[var(--border-subtle)] pt-2.5">
                      <button
                        type="button"
                        onClick={() => sync.hostSetVisibility(!sync.roomState?.isPublic)}
                        className="flex w-full items-center justify-between rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-left text-[11px] transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                          {sync.roomState.isPublic ? (
                            <Globe className="h-3.5 w-3.5 text-[var(--sync-green)]" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
                          )}
                          <span>
                            {sync.roomState.isPublic ? "Public Lobby" : "Private (Invite-Only)"}
                          </span>
                        </span>
                        <span className="text-[10px] text-[var(--text-secondary)]">Switch</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Host Video Switcher & Up Next Queue */}
          {sync.role === "host" && (
            <button
              type="button"
              onClick={() => setSwitcherOpen(true)}
              title="Switch video or manage Up Next queue"
              aria-label="Switch video and queue"
              className="world-control inline-flex h-8 items-center gap-1.5 whitespace-nowrap border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer sm:px-3"
            >
              <Film className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Queue &amp; Videos</span>
              {queueCount > 0 && (
                <span className="font-mono-tabular rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-amber)]">
                  {queueCount}
                </span>
              )}
            </button>
          )}

          {/* Toggle Chat Panel with Unread Badge */}
          <button
            type="button"
            onClick={() => setSidebarOpen((o) => !o)}
            title={sidebarOpen ? "Hide room chat" : "Show room chat"}
            aria-label={sidebarOpen ? "Hide room chat" : "Show room chat"}
            className="world-control relative flex h-8 w-8 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {sidebarOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
            {!sidebarOpen && collapsedUnread > 0 && (
              <span className="font-mono-tabular absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-amber)] px-1 text-[9px] font-bold text-[var(--accent-ink)]">
                {collapsedUnread > 9 ? "9+" : collapsedUnread}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Theater Stage + Chat Sidebar */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex-row">
        {sync.roomState ? (
          <SyncedPlayer
            roomState={sync.roomState}
            role={sync.role}
            rttMs={sync.rttMs}
            lastActionNotice={sync.lastActionNotice}
            reactions={sync.reactions}
            unreadChatCount={collapsedUnread}
            fullscreenChatSlot={fullscreenChatElement}
            voiceStripSlot={callStageMode === "strip" ? voiceCallStageElement : null}
            voiceOverlaySlot={callStageMode !== "strip" ? voiceCallStageElement : null}
            duckingActive={voice.isDuckingActive}
            duckingLevel={voice.duckingLevel}
            mediaTimeRef={mediaTimeRef}
            computeExpectedTime={sync.computeExpectedTime}
            onHostPlay={sync.hostPlay}
            onHostPause={sync.hostPause}
            onHostSeek={sync.hostSeek}
            onHostHeartbeat={sync.hostHeartbeat}
            onHostRate={sync.hostRate}
            onHostPolicy={sync.hostSetPolicy}
            onHostQueueNext={sync.hostQueueNext}
            onHostShareFileMeta={sync.hostShareFileMeta}
            onSendReaction={sync.sendReaction}
            onTelemetry={sync.sendTelemetry}
          />
        ) : (
          <div className="flex min-w-0 flex-1 items-center justify-center bg-black text-sm text-[#a3acb9]">
            {sync.errorMsg || "Synchronizing room state…"}
          </div>
        )}

        {sidebarOpen && (
          <RoomSidebar
            messages={sync.messages}
            participants={sync.participants}
            typingUsers={sync.typingUsers}
            myParticipantId={sync.participantId}
            myRole={sync.role}
            getMediaTime={getMediaTime}
            activeTab={sidebarTab}
            onTabChange={setSidebarTab}
            activeVoiceCount={totalVoiceCount}
            isInVoice={Boolean(voice.activeChannel)}
            channelsSlot={channelsPanelElement}
            voiceDockSlot={voiceDockElement}
            onSendChat={sync.sendChat}
            onSendTyping={sync.sendTyping}
            onHandoffHost={sync.hostHandoff}
            onSeekToTimestamp={sync.role === "host" ? sync.hostSeek : undefined}
          />
        )}
      </div>

      {/* Host Mid-Screening Video Switcher & Up Next Queue Drawer */}
      {switcherOpen && sync.role === "host" && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60"
          onClick={() => setSwitcherOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Switch video and manage Up Next queue"
            onClick={(e) => e.stopPropagation()}
            className="animate-drawer-in flex h-full w-full max-w-sm flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
              <h2 className="font-display-world text-base font-bold">Videos &amp; Up Next Queue</h2>
              <button
                type="button"
                onClick={() => setSwitcherOpen(false)}
                aria-label="Close switcher"
                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {/* Up Next Queue Section */}
              {sync.roomState && sync.roomState.queue.length > 0 && (
                <div className="border-b border-[var(--border-strong)] bg-[var(--bg-bar)]/70 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-amber)]">
                      Up Next ({sync.roomState.queue.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => sync.hostQueueNext()}
                      className="inline-flex items-center gap-1 rounded bg-[var(--accent-amber)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-amber-hover)] cursor-pointer"
                    >
                      <SkipForward className="h-3 w-3" />
                      <span>Play Next</span>
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {sync.roomState.queue.map((q, idx) => (
                      <div
                        key={q.id}
                        className="flex items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                          {idx + 1}.
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]">
                          {q.videoTitle}
                        </span>
                        <button
                          type="button"
                          onClick={() => sync.hostQueueRemove(q.id)}
                          aria-label={`Remove ${q.videoTitle} from queue`}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--sync-error-text)] cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Library Picker */}
              <div className="divide-y divide-[var(--border-subtle)]">
                {libraryVideos.map((v) => {
                  const isCurrent = sync.roomState?.videoId === v.id;
                  return (
                    <div
                      key={v.id}
                      className={`flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--bg-elevated)] ${
                        isCurrent ? "bg-[var(--accent-soft)]" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          sync.hostSwitchMedia({
                            videoId: v.id,
                            videoTitle: v.title,
                            videoUrl: v.media_url,
                            posterUrl: v.poster_url,
                            sourceType: v.source_type,
                          });
                          setSwitcherOpen(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                      >
                        <div className="relative h-11 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-cinema)]">
                          {v.poster_url && (
                            <img src={v.poster_url} alt="" className="h-full w-full object-cover" />
                          )}
                          <span className="absolute right-1 bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-black/75 text-white">
                            <Play className="h-2.5 w-2.5 fill-current" />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {v.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            {v.category}
                            {isCurrent ? " · Playing" : ""}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          sync.hostQueueAdd({
                            videoId: v.id,
                            videoTitle: v.title,
                            videoUrl: v.media_url,
                            posterUrl: v.poster_url,
                            sourceType: v.source_type,
                            durationSec: v.duration_sec,
                          })
                        }
                        title={`Add "${v.title}" to Up Next queue`}
                        aria-label={`Queue ${v.title}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] cursor-pointer"
                      >
                        <ListPlus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
