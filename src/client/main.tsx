import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider } from "@clerk/react";
import { dark } from "@clerk/ui/themes";
import { ThemeProvider, useTheme, type AppTheme } from "./context/ThemeContext";
import { App } from "./App";
import "./index.css";

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

function getClerkAppearance(theme: AppTheme) {
  if (theme === "dark") {
    return {
      theme: dark,
      variables: {
        colorBackground: "#111318",
        colorInput: "#090a0d",
        colorInputForeground: "#f3f4f6",
        colorForeground: "#f3f4f6",
        colorMutedForeground: "#a3acb9",
        colorPrimary: "#f0a528",
        colorPrimaryForeground: "#090a0d",
        colorBorder: "rgba(255, 255, 255, 0.12)",
        colorModalBackdrop: "rgba(0, 0, 0, 0.78)",
        borderRadius: "8px",
        fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
      },
      elements: {
        card: {
          backgroundColor: "#111318",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.72)",
        },
        socialButtonsBlockButton: {
          backgroundColor: "#181b23",
          border: "1px solid rgba(255, 255, 255, 0.16)",
          color: "#f3f4f6",
          "&:hover": {
            backgroundColor: "#1f232e",
            borderColor: "rgba(240, 165, 40, 0.55)",
          },
        },
        socialButtonsBlockButtonText: { color: "#f3f4f6", fontWeight: "600" },
        formFieldInput: {
          backgroundColor: "#090a0d",
          border: "1px solid rgba(255, 255, 255, 0.14)",
          color: "#f3f4f6",
        },
        formButtonPrimary: {
          backgroundColor: "#f0a528",
          color: "#090a0d",
          fontWeight: "700",
          "&:hover": { backgroundColor: "#f7b94b" },
        },
        footerActionLink: { color: "#f0a528" },
      },
    };
  }

  if (theme === "slipbox") {
    return {
      variables: {
        colorBackground: "#faf6ee",
        colorInput: "#f2ecdf",
        colorInputForeground: "#171715",
        colorForeground: "#171715",
        colorMutedForeground: "#555047",
        colorPrimary: "#111110",
        colorPrimaryForeground: "#faf6ee",
        colorBorder: "rgba(23, 23, 21, 0.22)",
        colorModalBackdrop: "rgba(10, 32, 24, 0.74)",
        borderRadius: "3px",
        fontFamily: "'Courier Prime', 'JetBrains Mono', monospace",
      },
      elements: {
        modalBackdrop: { backgroundColor: "rgba(10, 32, 24, 0.74)", backdropFilter: "blur(4px)" },
        cardBox: { backgroundColor: "#faf6ee", boxShadow: "0 24px 60px rgba(6, 22, 16, 0.45)" },
        card: { backgroundColor: "#faf6ee", border: "1px solid rgba(23, 23, 21, 0.22)", boxShadow: "none" },
        footer: { backgroundColor: "#f2ecdf" },
        socialButtonsBlockButton: {
          backgroundColor: "#f2ecdf",
          border: "1px solid rgba(23, 23, 21, 0.28)",
          color: "#171715",
        },
        socialButtonsBlockButtonText: { color: "#171715", fontWeight: "700" },
        formButtonPrimary: { backgroundColor: "#111110", color: "#faf6ee", fontWeight: "700" },
        footerActionLink: { color: "#b63434" },
      },
    };
  }

  if (theme === "dendrite") {
    return {
      variables: {
        colorBackground: "#f5dfb0",
        colorInput: "#ecc97d",
        colorInputForeground: "#120e07",
        colorForeground: "#120e07",
        colorMutedForeground: "#493714",
        colorPrimary: "#120e07",
        colorPrimaryForeground: "#da961b",
        colorBorder: "rgba(18, 14, 7, 0.25)",
        colorModalBackdrop: "rgba(18, 14, 7, 0.72)",
        borderRadius: "2px",
        fontFamily: "'EB Garamond', Georgia, serif",
      },
      elements: {
        modalBackdrop: { backgroundColor: "rgba(18, 14, 7, 0.72)", backdropFilter: "blur(4px)" },
        cardBox: { backgroundColor: "#f5dfb0", boxShadow: "0 24px 60px rgba(18, 14, 7, 0.4)" },
        card: { backgroundColor: "#f5dfb0", border: "1px solid #120e07", boxShadow: "none" },
        footer: { backgroundColor: "#ebd094" },
        socialButtonsBlockButton: {
          backgroundColor: "#ecc97d",
          border: "1px solid #120e07",
          color: "#120e07",
        },
        socialButtonsBlockButtonText: { color: "#120e07", fontWeight: "700" },
        formButtonPrimary: { backgroundColor: "#120e07", color: "#da961b", fontWeight: "700" },
        footerActionLink: { color: "#120e07" },
      },
    };
  }

  if (theme === "transit") {
    return {
      variables: {
        colorBackground: "#ffffff",
        colorInput: "#f5f5f7",
        colorInputForeground: "#0b0b0d",
        colorForeground: "#0b0b0d",
        colorMutedForeground: "#52525b",
        colorPrimary: "#0b0b0d",
        colorPrimaryForeground: "#ffffff",
        colorBorder: "rgba(11, 11, 13, 0.18)",
        colorModalBackdrop: "rgba(11, 11, 13, 0.68)",
        borderRadius: "10px",
        fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
      },
      elements: {
        modalBackdrop: { backgroundColor: "rgba(11, 11, 13, 0.68)", backdropFilter: "blur(5px)" },
        cardBox: { backgroundColor: "#ffffff", boxShadow: "0 24px 60px rgba(0, 0, 0, 0.28)" },
        card: { backgroundColor: "#ffffff", border: "2px solid #0b0b0d", boxShadow: "none" },
        footer: { backgroundColor: "#f5f5f7" },
        socialButtonsBlockButton: {
          backgroundColor: "#f5f5f7",
          border: "1px solid rgba(11, 11, 13, 0.22)",
          color: "#0b0b0d",
        },
        socialButtonsBlockButtonText: { color: "#0b0b0d", fontWeight: "700" },
        formButtonPrimary: { backgroundColor: "#0b0b0d", color: "#ffffff", fontWeight: "700" },
        footerActionLink: { color: "#1d68d8" },
      },
    };
  }

  // Botanical Beige Light Mode (untouched)
  return {
    variables: {
      colorBackground: "#fbf8f1",
      colorInput: "#f4efe6",
      colorInputForeground: "#221e19",
      colorForeground: "#221e19",
      colorMutedForeground: "#534a3d",
      colorPrimary: "#2e5339",
      colorPrimaryForeground: "#fbf8f1",
      colorBorder: "rgba(68, 56, 40, 0.18)",
      colorModalBackdrop: "rgba(34, 30, 25, 0.68)",
      borderRadius: "16px",
      fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
    },
    elements: {
      modalBackdrop: { backgroundColor: "rgba(34, 30, 25, 0.68)", backdropFilter: "blur(6px)" },
      cardBox: { backgroundColor: "#fbf8f1", boxShadow: "0 24px 60px -12px rgba(34, 24, 14, 0.35)" },
      card: { backgroundColor: "#fbf8f1", border: "1px solid rgba(68, 56, 40, 0.16)", boxShadow: "none" },
      footer: { backgroundColor: "#f4efe6" },
      headerTitle: { fontFamily: "Spectral, Georgia, serif", color: "#221e19" },
      socialButtonsBlockButton: {
        backgroundColor: "#f4efe6",
        border: "1px solid rgba(68, 56, 40, 0.20)",
        color: "#221e19",
        borderRadius: "9999px",
        "&:hover": { backgroundColor: "#ebe3d5", borderColor: "#2e5339" },
      },
      socialButtonsBlockButtonText: { color: "#221e19", fontWeight: "600" },
      formFieldInput: {
        backgroundColor: "#f4efe6",
        border: "1px solid rgba(68, 56, 40, 0.20)",
        color: "#221e19",
        borderRadius: "12px",
      },
      formButtonPrimary: {
        backgroundColor: "#2e5339",
        color: "#fbf8f1",
        fontWeight: "700",
        borderRadius: "9999px",
        "&:hover": { backgroundColor: "#23402c" },
      },
      footerActionLink: { color: "#2e5339" },
    },
  };
}

function ThemedClerkShell() {
  const { theme } = useTheme();

  if (!publishableKey) {
    return <App hasClerk={false} />;
  }

  return (
    <ClerkProvider publishableKey={publishableKey} appearance={getClerkAppearance(theme)}>
      <App hasClerk />
    </ClerkProvider>
  );
}

const root = createRoot(document.getElementById("root")!);

root.render(
  <StrictMode>
    <ThemeProvider>
      <ThemedClerkShell />
    </ThemeProvider>
  </StrictMode>
);
