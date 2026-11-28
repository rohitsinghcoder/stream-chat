import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Film,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Share2,
  Sun,
  Wifi,
  X,
} from "lucide-react";
import type { VideoItem } from "../../shared/types";
import {
  fetchRoomSnapshot,
  fetchVideos,
  getHostToken,
  getSavedDisplayName,
  saveDisplayName,
} from "../lib/api";
import { useTheme } from "../context/ThemeContext";
import { useRoomSync } from "../hooks/useRoomSync";
import { SyncedPlayer } from "../components/SyncedPlayer";
import { RoomSidebar } from "../components/RoomSidebar";

interface RoomPageProps {
  userDisplayName: string;
  getClerkToken?: () => Promise<string | null>;
}

export function RoomPage({ userDisplayName, getClerkToken }: RoomPageProps) {
  const { code: rawCode } = useParams();
  const code = (rawCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const { isLight, toggleTheme } = useTheme();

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
  const [sidebarOpen, setSidebarOpen] = useState(
    () => !(typeof window !== "undefined" && window.innerWidth > window.innerHeight && window.innerHeight <= 540)
  );
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedMode, setCopiedMode] = useState<"link" | "code" | null>(null);
  const [currentMediaTime, setCurrentMediaTime] = useState(0);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [libraryVideos, setLibraryVideos] = useState<VideoItem[]>([]);

  const shareRef = useRef<HTMLDivElement | null>(null);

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
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [shareOpen]);

  useEffect(() => {
    if (userDisplayName && !joinedName) {
      setJoinedName(userDisplayName);
      setNameDraft(userDisplayName);
      setHasEntered(true);
    }
  }, [userDisplayName, joinedName]);

  useEffect(() => {
    if (!getClerkToken) return;
    void getClerkToken()
      .then((t) => setClerkToken(t))
      .catch(() => setClerkToken(null));
  }, [getClerkToken]);

  useEffect(() => {
    let active = true;
    setCheckingRoom(true);
    setNotFoundError("");

    fetchRoomSnapshot(code)
      .then((snap) => {
        if (!active) return;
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
    void fetchVideos()
      .then(setLibraryVideos)
      .catch(() => {});
  }, [switcherOpen, libraryVideos.length]);

  const hostToken = getHostToken(code);

  const sync = useRoomSync({
    code,
    displayName: joinedName,
    hostToken,
    clerkToken,
    enabled: !checkingRoom && !notFoundError && hasEntered && Boolean(joinedName),
  });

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
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-cinema)] px-4">
        <div className="flex items-center gap-3 text-sm text-[var(--text-secondary)]">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-amber)] animate-pulse" />
          <span>Connecting to screening room {code}…</span>
        </div>
      </div>
    );
  }

  if (notFoundError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-cinema)] px-4 text-center">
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
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[var(--bg-cinema)] px-4">
        {previewPoster && !isLight && (
          <div className="pointer-events-none absolute inset-0">
            <img
              src={previewPoster}
              alt=""
              className="h-full w-full object-cover opacity-20 blur-sm scale-105"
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
            className="botanical-canopy-mask pointer-events-none fixed right-0 top-0 h-[460px] w-[420px] object-cover opacity-35 select-none"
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
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-cinema)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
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

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[var(--bg-cinema)] text-[var(--text-primary)]">
      {/* Slim Theater Top Bar */}
      <header className="flex h-13 w-full shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            to="/"
            aria-label="Back to library"
            title="Back to Screening Library"
            className="world-control flex h-8 w-8 shrink-0 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="flex min-w-0 items-center gap-2">
            <h1 className="font-display-world truncate text-sm font-bold text-[var(--text-primary)] sm:text-base">
              {activeTitle}
            </h1>
            {sync.role === "host" && (
              <span
                className={`inline-flex shrink-0 items-center gap-1 bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent-amber)] ${
                  isLight ? "rounded-full" : "rounded"
                }`}
              >
                <Crown className="h-3 w-3" />
                Host
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Theme toggle inside room */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isLight ? "Switch to dark cinema mode" : "Switch to botanical light mode"}
            title={isLight ? "Switch to Dark Cinema" : "Switch to Botanical Light"}
            className="world-control flex h-8 w-8 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] cursor-pointer"
          >
            {isLight ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>

          {/* Live Edge RTT Badge */}
          <div
            className="world-control font-mono-tabular hidden md:inline-flex h-8 items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs"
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

          {/* 1-Click Invite & Share Popover */}
          <div ref={shareRef} className="relative">
            <button
              type="button"
              onClick={() => setShareOpen((o) => !o)}
              aria-expanded={shareOpen}
              className="world-control inline-flex h-8 items-center gap-1.5 whitespace-nowrap border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-xs font-semibold text-[var(--accent-amber)] transition-colors hover:bg-[var(--accent-amber)] hover:text-[var(--accent-ink)] cursor-pointer sm:px-3"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Invite</span>
              <span className="font-mono-tabular hidden sm:inline opacity-90">{code}</span>
            </button>

            {shareOpen && (
              <div
                role="dialog"
                aria-label="Invite friends to screening room"
                className="world-card absolute right-0 top-full z-50 mt-2 w-72 border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-2xl"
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
                </div>
              </div>
            )}
          </div>

          {/* Host Video Switcher */}
          {sync.role === "host" && (
            <button
              type="button"
              onClick={() => setSwitcherOpen(true)}
              title="Switch video for everyone in the room"
              aria-label="Switch video"
              className="world-control inline-flex h-8 items-center gap-1.5 whitespace-nowrap border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer sm:px-3"
            >
              <Film className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Switch Video</span>
            </button>
          )}

          {/* Toggle Chat Panel */}
          <button
            type="button"
            onClick={() => setSidebarOpen((o) => !o)}
            title={sidebarOpen ? "Hide room chat" : "Show room chat"}
            aria-label={sidebarOpen ? "Hide room chat" : "Show room chat"}
            className="world-control flex h-8 w-8 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {sidebarOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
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
            computeExpectedTime={sync.computeExpectedTime}
            onHostPlay={sync.hostPlay}
            onHostPause={sync.hostPause}
            onHostSeek={sync.hostSeek}
            onHostRate={sync.hostRate}
            onHostPolicy={sync.hostSetPolicy}
            onTelemetry={sync.sendTelemetry}
            onMediaTimeUpdate={setCurrentMediaTime}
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
            currentMediaTime={currentMediaTime}
            onSendChat={sync.sendChat}
            onSendTyping={sync.sendTyping}
            onHandoffHost={sync.hostHandoff}
          />
        )}
      </div>

      {/* Host Mid-Screening Video Switcher */}
      {switcherOpen && sync.role === "host" && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <div className="animate-drawer-in flex h-full w-full max-w-sm flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
              <h2 className="font-display-world text-base font-bold">Switch Screening Video</h2>
              <button
                type="button"
                onClick={() => setSwitcherOpen(false)}
                aria-label="Close switcher"
                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto">
              {libraryVideos.map((v) => {
                const isCurrent = sync.roomState?.videoId === v.id;
                return (
                  <button
                    key={v.id}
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
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-elevated)] cursor-pointer ${
                      isCurrent ? "bg-[var(--accent-soft)]" : ""
                    }`}
                  >
                    <div className="h-11 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-cinema)]">
                      {v.poster_url && (
                        <img src={v.poster_url} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                        {v.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        {v.category}
                      </p>
                    </div>
                    {isCurrent && (
                      <span className="text-[10px] font-bold uppercase text-[var(--accent-amber)]">
                        Now
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
