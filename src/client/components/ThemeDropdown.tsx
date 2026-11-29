import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Palette } from "lucide-react";
import { THEME_OPTIONS, useTheme } from "../context/ThemeContext";

interface ThemeDropdownProps {
  compact?: boolean;
}

interface MenuCoords {
  top: number;
  left: number;
  width: number;
}

export function ThemeDropdown({ compact = false }: ThemeDropdownProps) {
  const { theme, themeMeta, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const margin = 12;
    const vw = window.innerWidth;
    const width = Math.min(264, vw - margin * 2);
    // Align right edge to button on desktop, but strictly clamp inside [12px, vw - 12px] on phones
    const preferredLeft = rect.right - width;
    const left = Math.max(margin, Math.min(preferredLeft, vw - width - margin));
    const top = Math.min(rect.bottom + 8, window.innerHeight - 280);
    setCoords({ top: Math.max(8, top), left, width });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("touchstart", onDocDown, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("touchstart", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, updatePosition]);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Switch UI theme (current: ${themeMeta.label})`}
        title={`UI Theme: ${themeMeta.label}`}
        className="world-control inline-flex h-8 shrink-0 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-amber)] cursor-pointer"
      >
        <span className="flex items-center -space-x-1">
          <span
            className="h-3 w-3 rounded-full border border-black/25"
            style={{ backgroundColor: themeMeta.swatches[0] }}
          />
          <span
            className="h-3 w-3 rounded-full border border-black/25"
            style={{ backgroundColor: themeMeta.swatches[2] }}
          />
        </span>
        {!compact && <span className="hidden md:inline">{themeMeta.label}</span>}
        <ChevronDown
          className={`h-3 w-3 text-[var(--text-secondary)] transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Choose UI theme"
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            className="world-card z-[100] overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-2xl"
          >
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              <Palette className="h-3 w-3" />
              <span>Interface Style</span>
            </div>

            <div className="space-y-0.5">
              {THEME_OPTIONS.map((opt) => {
                const active = opt.id === theme;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      setTheme(opt.id);
                      setOpen(false);
                    }}
                    className={`world-control flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                        : "text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <span className="flex shrink-0 items-center -space-x-1">
                      {opt.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="h-3.5 w-3.5 rounded-full border border-black/25 shadow-xs"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold leading-tight text-[var(--text-primary)]">
                        {opt.label}
                      </span>
                      <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                        {opt.tagline}
                      </span>
                    </span>

                    {active && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-amber)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
