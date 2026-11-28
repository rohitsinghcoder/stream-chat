import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ClerkLoaded,
  ClerkLoading,
  Show,
  SignInButton,
  UserButton,
} from "@clerk/react";
import { ArrowRight, Film, Upload } from "lucide-react";

interface TopBarProps {
  onOpenUpload?: () => void;
  hasClerk: boolean;
}

export function TopBar({ onOpenUpload, hasClerk }: TopBarProps) {
  const [roomCode, setRoomCode] = useState("");
  const navigate = useNavigate();

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!cleaned) return;
    navigate(`/room/${cleaned}`);
    setRoomCode("");
  };

  const canJoin = roomCode.trim().length > 0;

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-[var(--border-subtle)] bg-[#090a0d]/95">
      <div className="mx-auto flex h-full max-w-[1400px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2 text-[var(--text-primary)] transition-opacity hover:opacity-90"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent-amber)] text-[var(--accent-ink)]">
            <Film className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <span className="whitespace-nowrap text-sm font-bold tracking-[-0.02em] sm:text-[15px]">
            Stream Chat
          </span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <form onSubmit={handleJoin} className="flex items-center">
            <div className="flex items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] transition-colors focus-within:border-[var(--accent-amber)]">
              <input
                type="text"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="Code"
                maxLength={8}
                aria-label="Enter 6-character screening room code"
                className="font-mono-tabular w-16 bg-transparent px-2 py-1.5 text-xs tracking-wider text-[var(--text-primary)] placeholder:font-sans placeholder:tracking-normal placeholder:text-[var(--text-muted)] focus:outline-none sm:w-28 sm:px-2.5"
              />
              <button
                type="submit"
                disabled={!canJoin}
                aria-label="Join screening room"
                className={`flex h-7 shrink-0 items-center gap-1 rounded-r-[5px] border-l border-[var(--border-subtle)] px-2 text-xs font-semibold transition-colors sm:px-2.5 ${
                  canJoin
                    ? "bg-[var(--accent-amber)] text-[var(--accent-ink)] hover:bg-[var(--accent-amber-hover)] cursor-pointer"
                    : "bg-[var(--bg-elevated)] text-[var(--text-muted)] cursor-not-allowed"
                }`}
              >
                <span className="hidden sm:inline">Join</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          </form>

          {onOpenUpload && (
            <button
              type="button"
              onClick={onOpenUpload}
              aria-label="Add video to library"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] cursor-pointer sm:px-3"
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={2} />
              <span className="hidden sm:inline">Add Video</span>
            </button>
          )}

          {hasClerk && (
            <div className="flex shrink-0 items-center">
              <ClerkLoading>
                <span className="inline-flex h-8 items-center whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] sm:px-3">
                  Sign in
                </span>
              </ClerkLoading>
              <ClerkLoaded>
                <Show when="signed-in">
                  <UserButton
                    appearance={{
                      elements: {
                        avatarBox: "h-7 w-7",
                      },
                    }}
                  />
                </Show>
                <Show when="signed-out">
                  <SignInButton mode="modal">
                    <button
                      type="button"
                      className="h-8 shrink-0 whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-transparent px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] cursor-pointer sm:px-3"
                    >
                      Sign in
                    </button>
                  </SignInButton>
                </Show>
              </ClerkLoaded>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
