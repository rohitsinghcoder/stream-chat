import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider } from "@clerk/react";
import { dark } from "@clerk/ui/themes";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { App } from "./App";
import "./index.css";

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

function ThemedClerkShell() {
  const { isLight } = useTheme();

  if (!publishableKey) {
    return <App hasClerk={false} />;
  }

  const darkAppearance = {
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
      socialButtonsBlockButtonText: {
        color: "#f3f4f6",
        fontWeight: "600",
      },
      formFieldInput: {
        backgroundColor: "#090a0d",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        color: "#f3f4f6",
      },
      formButtonPrimary: {
        backgroundColor: "#f0a528",
        color: "#090a0d",
        fontWeight: "700",
        "&:hover": {
          backgroundColor: "#f7b94b",
        },
      },
      footerActionLink: {
        color: "#f0a528",
      },
    },
  };

  const lightAppearance = {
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
      modalBackdrop: {
        backgroundColor: "rgba(34, 30, 25, 0.68)",
        backdropFilter: "blur(6px)",
      },
      cardBox: {
        backgroundColor: "#fbf8f1",
        boxShadow: "0 24px 60px -12px rgba(34, 24, 14, 0.35)",
      },
      card: {
        backgroundColor: "#fbf8f1",
        border: "1px solid rgba(68, 56, 40, 0.16)",
        boxShadow: "none",
      },
      footer: {
        backgroundColor: "#f4efe6",
      },
      headerTitle: {
        fontFamily: "Spectral, Georgia, serif",
        color: "#221e19",
      },
      socialButtonsBlockButton: {
        backgroundColor: "#f4efe6",
        border: "1px solid rgba(68, 56, 40, 0.20)",
        color: "#221e19",
        borderRadius: "9999px",
        "&:hover": {
          backgroundColor: "#ebe3d5",
          borderColor: "#2e5339",
        },
      },
      socialButtonsBlockButtonText: {
        color: "#221e19",
        fontWeight: "600",
      },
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
        "&:hover": {
          backgroundColor: "#23402c",
        },
      },
      footerActionLink: {
        color: "#2e5339",
      },
    },
  };

  return (
    <ClerkProvider
      publishableKey={publishableKey}
      appearance={isLight ? lightAppearance : darkAppearance}
    >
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
