import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowDown, Crown, Headphones, MessageSquare, Send, Users } from "lucide-react";
import type { ChatMessage, ParticipantInfo, ParticipantRole } from "../../shared/types";
import { formatTimecode } from "../lib/format";
import { useTheme } from "../context/ThemeContext";

export type SidebarTab = "chat" | "channels" | "people";

interface RoomSidebarProps {
  messages: ChatMessage[];
  participants: ParticipantInfo[];
  typingUsers: Record<string, string>;
  myParticipantId: string;
  myRole: ParticipantRole;
  getMediaTime: () => number;
  compact?: boolean;
  activeTab?: SidebarTab;
  onTabChange?: (tab: SidebarTab) => void;
  activeVoiceCount?: number;
  isInVoice?: boolean;
  channelsSlot?: ReactNode;
  voiceDockSlot?: ReactNode;
  onSendChat: (text: string, mediaTime: number) => void;
  onSendTyping: (isTyping: boolean) => void;
  onHandoffHost: (targetParticipantId: string) => void;
  onSeekToTimestamp?: (mediaTime: number) => void;
}

const AVATAR_TONES = [
  "bg-amber-500/20 text-amber-300",
  "bg-emerald-500/20 text-emerald-300",
  "bg-sky-500/20 text-sky-300",
  "bg-rose-500/20 text-rose-300",
  "bg-violet-500/20 text-violet-300",
];

function toneForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

export function RoomSidebar({
  messages,
  participants,
  typingUsers,
  myParticipantId,
  myRole,
  getMediaTime,
  compact = false,
  activeTab,
  onTabChange,
  activeVoiceCount = 0,
  isInVoice = false,
  channelsSlot,
  voiceDockSlot,
  onSendChat,
  onSendTyping,
  onHandoffHost,
  onSeekToTimestamp,
}: RoomSidebarProps) {
  const { isLight } = useTheme();
  const [internalTab, setInternalTab] = useState<SidebarTab>("chat");
  const tab = activeTab ?? internalTab;
  const setTab = (next: SidebarTab) => {
    if (onTabChange) onTabChange(next);
    else setInternalTab(next);
  };
  const [draft, setDraft] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [showJumpBottom, setShowJumpBottom] = useState(false);

  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const typingTimeoutRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const prevMsgCountRef = useRef(messages.length);

  // Respect user scrolling up instead of yanking them to bottom on every message
  const handleScroll = () => {
    const el = scrollBoxRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distFromBottom < 72;
    isNearBottomRef.current = near;
    if (near) setShowJumpBottom(false);
  };

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    bottomRef.current?.scrollIntoView({ behavior });
    isNearBottomRef.current = true;
    setShowJumpBottom(false);
  };

  useEffect(() => {
    const added = messages.length - prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;

    if (tab === "chat") {
      setUnreadCount(0);
      if (added > 0) {
        if (isNearBottomRef.current) {
          bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        } else {
          setShowJumpBottom(true);
        }
      }
    } else if (added > 0) {
      setUnreadCount((c) => c + added);
    }
  }, [messages.length, tab]);

  useEffect(() => {
    if (tab === "chat") {
      setUnreadCount(0);
      bottomRef.current?.scrollIntoView({ behavior: "auto" });
      isNearBottomRef.current = true;
      setShowJumpBottom(false);
    }
  }, [tab]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  // Debounced/throttled typing indicator (never floods a WS frame per keystroke)
  const handleInputChange = (val: string) => {
    setDraft(val);
    const hasText = val.trim().length > 0;
    const now = Date.now();

    if (hasText && now - lastTypingSentRef.current >= 1600) {
      lastTypingSentRef.current = now;
      onSendTyping(true);
    } else if (!hasText && lastTypingSentRef.current > 0) {
      lastTypingSentRef.current = 0;
      onSendTyping(false);
    }

    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    if (hasText) {
      typingTimeoutRef.current = window.setTimeout(() => {
        lastTypingSentRef.current = 0;
        onSendTyping(false);
      }, 2200);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSendChat(text, getMediaTime());
    setDraft("");
    lastTypingSentRef.current = 0;
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    onSendTyping(false);
    scrollToBottom("smooth");
  };

  const activeTypers = Object.values(typingUsers);

  const shellClass = compact
    ? "relative flex h-full w-full min-w-0 flex-col overflow-hidden bg-transparent"
    : "relative flex h-[46dvh] min-h-[280px] max-h-[440px] w-full min-w-0 shrink-0 flex-col overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:h-auto lg:max-h-none lg:w-[296px] xl:w-[336px] lg:border-t-0 lg:border-l";

  return (
    <aside className={shellClass}>
      {isLight && !compact && (
        <img
          src="/art/botanical-ivy.jpg"
          alt=""
          aria-hidden="true"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
          className="botanical-sprig-mask pointer-events-none absolute right-0 bottom-12 z-0 h-44 w-44 object-cover opacity-14 select-none"
        />
      )}

      {/* Tabs Header (hidden in compact fullscreen chat overlay to maximize message area) */}
      {!compact && (
        <div
          className={`grid border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
            channelsSlot ? "grid-cols-3" : "grid-cols-2"
          }`}
        >
          <button
            type="button"
            onClick={() => setTab("chat")}
            className={`flex h-11 items-center justify-center gap-1.5 border-b-2 px-1 text-xs font-semibold transition-colors cursor-pointer ${
              tab === "chat"
                ? "border-[var(--accent-amber)] text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0" />
            <span>Chat</span>
            {unreadCount > 0 && (
              <span className="font-mono-tabular rounded-full bg-[var(--accent-amber)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-ink)]">
                {unreadCount}
              </span>
            )}
          </button>

          {channelsSlot && (
            <button
              type="button"
              onClick={() => setTab("channels")}
              className={`flex h-11 items-center justify-center gap-1.5 border-b-2 px-1 text-xs font-semibold transition-colors cursor-pointer ${
                tab === "channels"
                  ? "border-[var(--accent-amber)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Headphones
                className={`h-3.5 w-3.5 shrink-0 ${
                  isInVoice ? "text-[var(--sync-green)]" : ""
                }`}
              />
              <span>Channels</span>
              {activeVoiceCount > 0 && (
                <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full bg-[var(--sync-green)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--sync-green-text)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--sync-green)]" />
                  {activeVoiceCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setTab("people")}
            className={`flex h-11 items-center justify-center gap-1.5 border-b-2 px-1 text-xs font-semibold transition-colors cursor-pointer ${
              tab === "people"
                ? "border-[var(--accent-amber)] text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span>Room</span>
            <span className="font-mono-tabular rounded-full bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
              {participants.length}
            </span>
          </button>
        </div>
      )}

      {/* CHAT TAB */}
      {(compact || tab === "chat") && (
        <>
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={scrollBoxRef}
              onScroll={handleScroll}
              className="flex-1 space-y-2 overflow-y-auto px-3.5 py-3.5"
            >
              {messages.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  Say hello to the room—messages sync live with everyone watching.
                </div>
              ) : (
                messages.map((m, idx) => {
                  if (m.role === "system") {
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 border-y border-[var(--border-subtle)]/70 py-1.5 text-[11px] text-[var(--text-muted)]"
                      >
                        <span className="truncate">{m.text}</span>
                        <span className="font-mono-tabular shrink-0 text-[10px]">
                          {formatTimecode(m.mediaTime)}
                        </span>
                      </div>
                    );
                  }

                  const prev = idx > 0 ? messages[idx - 1] : null;
                  const grouped =
                    prev !== null &&
                    prev.role !== "system" &&
                    prev.userId === m.userId &&
                    prev.userName === m.userName &&
                    m.createdAt - prev.createdAt < 60_000;

                  const initial = (m.userName.trim()[0] || "?").toUpperCase();

                  return (
                    <div
                      key={m.id}
                      className={
                        isLight && !compact
                          ? `${grouped ? "mt-1" : "mt-2"} space-y-0.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-cinema)]/75 px-3.5 py-2`
                          : grouped
                            ? "pl-7"
                            : "pt-1.5 space-y-1"
                      }
                    >
                      {!grouped && (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {!(isLight && !compact) && (
                              <span
                                aria-hidden="true"
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                  m.role === "host"
                                    ? "bg-[var(--accent-soft)] text-[var(--accent-amber)]"
                                    : toneForName(m.userName)
                                }`}
                              >
                                {initial}
                              </span>
                            )}
                            <span
                              className={`truncate text-xs font-semibold ${
                                m.role === "host"
                                  ? "text-[var(--accent-amber)]"
                                  : "text-[var(--text-primary)]"
                              }`}
                            >
                              {m.userName}
                            </span>
                            {m.role === "host" && (
                              <span
                                className={`inline-flex items-center gap-0.5 bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent-amber)] ${
                                  isLight && !compact ? "rounded-full" : "rounded"
                                }`}
                              >
                                Host
                              </span>
                            )}
                          </div>

                          {myRole === "host" && onSeekToTimestamp ? (
                            <button
                              type="button"
                              onClick={() => onSeekToTimestamp(m.mediaTime)}
                              title={`Jump room to ${formatTimecode(m.mediaTime)}`}
                              className="font-mono-tabular shrink-0 rounded px-1 py-0.5 text-[10px] text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--accent-amber)] cursor-pointer"
                            >
                              {formatTimecode(m.mediaTime)}
                            </button>
                          ) : (
                            <span className="font-mono-tabular shrink-0 text-[10px] text-[var(--text-muted)]">
                              {formatTimecode(m.mediaTime)}
                            </span>
                          )}
                        </div>
                      )}
                      <p
                        className={`break-words text-[13px] leading-relaxed text-[var(--text-primary)] ${
                          !grouped && !(isLight && !compact) ? "pl-6.5" : ""
                        }`}
                      >
                        {m.text}
                      </p>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* New Messages Jump Pill when scrolled up */}
            {showJumpBottom && (
              <button
                type="button"
                onClick={() => scrollToBottom("smooth")}
                className="absolute bottom-2 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--accent-amber)] shadow-lg cursor-pointer"
              >
                <ArrowDown className="h-3 w-3" />
                <span>New messages</span>
              </button>
            )}
          </div>

          {/* Typing Indicator & Composer */}
          <div
            className={`border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-3 pt-2.5 ${
              voiceDockSlot ? "pb-2.5" : "pb-[max(0.625rem,env(safe-area-inset-bottom))]"
            }`}
          >
            {activeTypers.length > 0 && (
              <p className="mb-1.5 truncate text-[11px] text-[var(--text-muted)]">
                {activeTypers.join(", ")} {activeTypers.length === 1 ? "is" : "are"} typing…
              </p>
            )}
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={draft}
                onChange={(e) => handleInputChange(e.target.value)}
                placeholder="Message the room…"
                maxLength={500}
                aria-label="Send chat message"
                className="world-control h-9 flex-1 border border-[var(--border-strong)] bg-[var(--bg-input)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="world-cta flex h-9 w-9 shrink-0 items-center justify-center bg-[var(--accent-amber)] text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-amber-hover)] cursor-pointer disabled:opacity-35"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </>
      )}

      {/* DISCORD-STYLE VOICE & VIDEO CHANNELS TAB */}
      {!compact && tab === "channels" && channelsSlot}

      {/* AUDIENCE / LIVE SYNC TELEMETRY TAB */}
      {!compact && tab === "people" && (
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-[1fr_auto_auto] gap-2 border-b border-[var(--border-subtle)] px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <span>Member</span>
            <span className="text-right">Ping</span>
            <span className="text-right">Sync</span>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {participants.map((p) => {
              const isSelf = p.participantId === myParticipantId;
              const statusTone =
                p.role === "host" || p.syncStatus === "synced"
                  ? "text-[var(--sync-green-text)]"
                  : p.syncStatus === "nudging"
                    ? "text-[var(--sync-warn-text)]"
                    : "text-[var(--sync-error-text)]";

              return (
                <div key={p.participantId} className="space-y-1.5 px-4 py-3">
                  <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {p.role === "host" && (
                        <Crown className="h-3.5 w-3.5 shrink-0 text-[var(--accent-amber)]" />
                      )}
                      <span className="truncate font-semibold text-[var(--text-primary)]">
                        {p.name}
                        {isSelf ? " (You)" : ""}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                      {p.rttMs > 0 ? `${p.rttMs}ms` : "—"}
                    </span>
                    <span className={`font-mono-tabular text-[11px] font-medium ${statusTone}`}>
                      {p.role === "host"
                        ? "LEAD"
                        : p.buffering
                          ? "BUFFER"
                          : p.syncStatus === "synced"
                            ? "LOCK"
                            : `${p.driftMs > 0 ? "+" : ""}${p.driftMs}ms`}
                    </span>
                  </div>

                  {myRole === "host" && p.role !== "host" && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => onHandoffHost(p.participantId)}
                        className="world-control border border-[var(--border-strong)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] cursor-pointer"
                      >
                        Pass Host Control
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Persistent Discord-style Voice Connected Dock across all sidebar tabs */}
      {voiceDockSlot}
    </aside>
  );
}
