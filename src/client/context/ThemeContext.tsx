import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type AppTheme = "dark" | "light" | "slipbox" | "dendrite" | "transit";

export interface ThemeMeta {
  id: AppTheme;
  label: string;
  tagline: string;
  swatches: [string, string, string];
}

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: "dark",
    label: "Dark Cinema",
    tagline: "Calibrated obsidian booth",
    swatches: ["#090a0d", "#181b23", "#f0a528"],
  },
  {
    id: "light",
    label: "Botanical Beige",
    tagline: "Warm sunlit linen salon",
    swatches: ["#f4efe6", "#fbf8f1", "#2e5339"],
  },
  {
    id: "slipbox",
    label: "Slip Box",
    tagline: "Felt desk & flying index cards",
    swatches: ["#174a3a", "#faf6ee", "#e6be60"],
  },
  {
    id: "dendrite",
    label: "Ochre Roots",
    tagline: "Golden ink & growing branches",
    swatches: ["#da961b", "#14100a", "#f2d694"],
  },
  {
    id: "transit",
    label: "Transit Map",
    tagline: "Swiss metro & live lines",
    swatches: ["#ffffff", "#0b0b0d", "#f26b21"],
  },
];

const VALID_THEMES = new Set<AppTheme>(["dark", "light", "slipbox", "dendrite", "transit"]);

interface ThemeContextValue {
  theme: AppTheme;
  isLight: boolean;
  themeMeta: ThemeMeta;
  toggleTheme: () => void;
  setTheme: (next: AppTheme) => void;
}

const STORAGE_KEY = "streamchat_theme";

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  isLight: false,
  themeMeta: THEME_OPTIONS[0],
  toggleTheme: () => {},
  setTheme: () => {},
});

function readInitialTheme(): AppTheme {
  if (typeof window === "undefined") return "dark";
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as AppTheme | null;
    return saved && VALID_THEMES.has(saved) ? saved : "dark";
  } catch {
    return "dark";
  }
}

const THEME_FONT_URLS: Partial<Record<AppTheme, string>> = {
  light:
    "https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,500;0,600;0,700;1,500&display=swap",
  slipbox:
    "https://fonts.googleapis.com/css2?family=Courier+Prime:ital,wght@0,400;0,700;1,400&display=swap",
  dendrite:
    "https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&display=swap",
};

function ensureThemeFontLoaded(theme: AppTheme) {
  if (typeof document === "undefined") return;
  const href = THEME_FONT_URLS[theme];
  if (!href) return;
  const id = `sc-theme-font-${theme}`;
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(readInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("dark", theme === "dark");
    root.classList.toggle("light", theme !== "dark");
    ensureThemeFontLoaded(theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  const setTheme = (next: AppTheme) => {
    if (VALID_THEMES.has(next)) setThemeState(next);
  };

  const toggleTheme = () =>
    setThemeState((t) => (t === "dark" ? "light" : "dark"));

  const themeMeta = THEME_OPTIONS.find((opt) => opt.id === theme) || THEME_OPTIONS[0];

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isLight: theme === "light",
        themeMeta,
        toggleTheme,
        setTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
