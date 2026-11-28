import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider } from "@clerk/react";
import { dark } from "@clerk/ui/themes";
import { App } from "./App";
import "./index.css";

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

const root = createRoot(document.getElementById("root")!);

root.render(
  <StrictMode>
    {publishableKey ? (
      <ClerkProvider
        publishableKey={publishableKey}
        appearance={{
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
        }}
      >
        <App hasClerk />
      </ClerkProvider>
    ) : (
      <App hasClerk={false} />
    )}
  </StrictMode>
);
