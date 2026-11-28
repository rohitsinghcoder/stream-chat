import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ClerkLoaded,
  ClerkLoading,
  Show,
  SignInButton,
  UserButton,
} from "@clerk/react";
import { ArrowRight, Film, Leaf, Upload } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { ThemeDropdown } from "./ThemeDropdown";

interface TopBarProps {
  onOpenUpload?: () => void;
  hasClerk: boolean;
}

export function TopBar({ onOpenUpload, hasClerk }: TopBarProps) {
  const [roomCode, setRoomCode] = useState("");
  const navigate = useNavigate();
  const { theme, isLight } = useTheme();

  const isSlipBox = theme === "slipbox";
  const isDendrite = theme === "dendrite";
  const isTransit = theme === "transit";

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!cleaned) return;
    navigate(`/room/${cleaned}`);
    setRoomCode("");
  };

  const canJoin = roomCode.trim().length > 0;

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-[var(--header-border)] bg-[var(--bg-header)] backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1400px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2 text-[var(--text-on-canvas)] transition-opacity hover:opacity-90"
        >
          {isTransit ? (
            <span
              aria-hidden="true"
              className="h-5 w-5 shrink-0 rounded-full border-[3.5px] border-[#0b0b0d]"
            />
          ) : isDendrite ? null : isSlipBox ? null : (
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center bg-[var(--accent-amber)] text-[var(--accent-ink)] ${
                isLight ? "rounded-full" : "rounded-md"
              }`}
            >
              {isLight ? (
                <Leaf className="h-3.5 w-3.5" strokeWidth={2.2} />
              ) : (
                <Film className="h-4 w-4" strokeWidth={2.2} />
              )}
            </span>
          )}
          <span
            className={`font-display-world whitespace-nowrap tracking-[-0.02em] ${
              isDendrite
                ? "text-xl italic font-medium sm:text-2xl"
                : isSlipBox
                  ? "text-base font-bold tracking-[0.02em] sm:text-lg"
                  : isTransit
                    ? "text-base font-extrabold tracking-[-0.03em] sm:text-lg"
                    : "text-base font-bold sm:text-[17px]"
            }`}
          >
            Stream Chat
          </span>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {/* 5-Theme Interface Style Dropdown */}
          <ThemeDropdown />

          <form onSubmit={handleJoin} className="flex items-center">
            <div className="world-control flex items-center overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)] transition-colors focus-within:border-[var(--accent-amber)]">
              <input
                type="text"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="Code"
                maxLength={8}
                aria-label="Enter 6-character screening room code"
                className="font-mono-tabular w-14 bg-transparent px-2 py-1.5 text-xs tracking-wider text-[var(--text-primary)] placeholder:font-sans placeholder:tracking-normal placeholder:text-[var(--text-muted)] focus:outline-none sm:w-24 sm:px-3"
              />
              <button
                type="submit"
                disabled={!canJoin}
                aria-label="Join screening room"
                className={`flex h-7 shrink-0 items-center gap-1 border-l border-[var(--border-subtle)] px-2 text-xs font-semibold transition-colors sm:px-3 ${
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
              className={`world-control inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border px-2.5 text-xs font-semibold transition-colors cursor-pointer sm:px-3.5 ${
                isSlipBox
                  ? "border-transparent bg-[#faf6ee] text-[#171715] shadow-xs hover:bg-[#efe7d7]"
                  : "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)]"
              }`}
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={2} />
              <span className="hidden sm:inline">Add Video</span>
            </button>
          )}

          {hasClerk && (
            <div className="flex shrink-0 items-center">
              <ClerkLoading>
                <span className="world-control inline-flex h-8 items-center whitespace-nowrap border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] sm:px-3.5">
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
                      className={`world-control h-8 shrink-0 whitespace-nowrap border px-2.5 text-xs font-semibold transition-colors cursor-pointer sm:px-3.5 ${
                        isSlipBox
                          ? "border-[#faf6ee]/45 bg-transparent text-[#faf6ee] hover:bg-[#faf6ee]/10"
                          : "border-[var(--border-strong)] bg-transparent text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)]"
                      }`}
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
