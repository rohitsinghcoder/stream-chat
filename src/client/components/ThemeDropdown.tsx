import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Palette } from "lucide-react";
import { THEME_OPTIONS, useTheme } from "../context/ThemeContext";

interface ThemeDropdownProps {
  compact?: boolean;
}

export function ThemeDropdown({ compact = false }: ThemeDropdownProps) {
  const { theme, themeMeta, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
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

      {open && (
        <div
          role="menu"
          aria-label="Choose UI theme"
          className="world-card absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-2xl"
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
        </div>
      )}
    </div>
  );
}
