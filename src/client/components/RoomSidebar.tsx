import { useEffect, useRef, useState, type FormEvent } from "react";
import { Crown, MessageSquare, Send, Users } from "lucide-react";
import type { ChatMessage, ParticipantInfo, ParticipantRole } from "../../shared/types";
import { formatTimecode } from "../lib/format";
import { useTheme } from "../context/ThemeContext";

interface RoomSidebarProps {
  messages: ChatMessage[];
  participants: ParticipantInfo[];
  typingUsers: Record<string, string>;
  myParticipantId: string;
  myRole: ParticipantRole;
  currentMediaTime: number;
  onSendChat: (text: string, mediaTime: number) => void;
  onSendTyping: (isTyping: boolean) => void;
  onHandoffHost: (targetParticipantId: string) => void;
}

export function RoomSidebar({
  messages,
  participants,
  typingUsers,
  myParticipantId,
  myRole,
  currentMediaTime,
  onSendChat,
  onSendTyping,
  onHandoffHost,
}: RoomSidebarProps) {
  const { isLight } = useTheme();
  const [tab, setTab] = useState<"chat" | "people">("chat");
  const [draft, setDraft] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const prevMsgCountRef = useRef(messages.length);

  useEffect(() => {
    if (tab === "chat") {
      setUnreadCount(0);
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    } else if (messages.length > prevMsgCountRef.current) {
      setUnreadCount((c) => c + (messages.length - prevMsgCountRef.current));
    }
    prevMsgCountRef.current = messages.length;
  }, [messages.length, tab]);

  const handleInputChange = (val: string) => {
    setDraft(val);
    onSendTyping(val.trim().length > 0);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      onSendTyping(false);
    }, 1800);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSendChat(text, currentMediaTime);
    setDraft("");
    onSendTyping(false);
  };

  const activeTypers = Object.values(typingUsers);

  return (
    <aside className="relative flex h-[340px] w-full min-w-0 shrink-0 flex-col overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:h-auto lg:w-[290px] xl:w-[336px] lg:border-t-0 lg:border-l">
      {isLight && (
        <img
          src="/art/botanical-ivy.jpg"
          alt=""
          aria-hidden="true"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
          className="botanical-sprig-mask pointer-events-none absolute bottom-12 right-0 z-0 h-44 w-44 object-cover opacity-14 select-none"
        />
      )}
      {/* Tabs Header */}
      <div className="grid grid-cols-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <button
          type="button"
          onClick={() => setTab("chat")}
          className={`flex h-11 items-center justify-center gap-2 border-b-2 text-xs font-semibold transition-colors cursor-pointer ${
            tab === "chat"
              ? "border-[var(--accent-amber)] text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          <span>Room Chat</span>
          {unreadCount > 0 && (
            <span className="font-mono-tabular rounded-full bg-[var(--accent-amber)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-ink)]">
              {unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab("people")}
          className={`flex h-11 items-center justify-center gap-2 border-b-2 text-xs font-semibold transition-colors cursor-pointer ${
            tab === "people"
              ? "border-[var(--accent-amber)] text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>Audience</span>
          <span className="font-mono-tabular rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
            {participants.length}
          </span>
        </button>
      </div>

      {/* CHAT TAB */}
      {tab === "chat" && (
        <>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                Say hello to the room—messages sync live with everyone watching.
              </div>
            ) : (
              messages.map((m) => {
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

                return (
                  <div
                    key={m.id}
                    className={
                      isLight
                        ? "space-y-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-cinema)]/75 px-3.5 py-2.5"
                        : "space-y-1"
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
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
                              isLight ? "rounded-full" : "rounded"
                            }`}
                          >
                            Host
                          </span>
                        )}
                      </div>
                      <span className="font-mono-tabular shrink-0 text-[10px] text-[var(--text-muted)]">
                        {formatTimecode(m.mediaTime)}
                      </span>
                    </div>
                    <p className="break-words text-[13px] leading-relaxed text-[var(--text-primary)]">
                      {m.text}
                    </p>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Typing Indicator & Composer */}
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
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
                className="world-control h-9 flex-1 border border-[var(--border-strong)] bg-[var(--bg-cinema)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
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

      {/* AUDIENCE / LIVE SYNC TELEMETRY TAB */}
      {tab === "people" && (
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
    </aside>
  );
}
