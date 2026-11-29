import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";

const LibraryPage = lazy(() =>
  import("./pages/LibraryPage").then((m) => ({ default: m.LibraryPage }))
);
const RoomPage = lazy(() =>
  import("./pages/RoomPage").then((m) => ({ default: m.RoomPage }))
);

function RouteLoadingShell() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-cinema)] px-4">
      <div className="flex items-center gap-2.5 text-xs font-medium text-[var(--text-secondary)]">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent-amber)]" />
        <span>Loading Stream Chat…</span>
      </div>
    </div>
  );
}

function ClerkAwareRoutes() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const displayName =
    user?.firstName ||
    user?.username ||
    user?.primaryEmailAddress?.emailAddress?.split("@")[0] ||
    "";

  return (
    <Suspense fallback={<RouteLoadingShell />}>
      <Routes>
        <Route
          path="/"
          element={
            <LibraryPage hasClerk userDisplayName={displayName} getClerkToken={getToken} />
          }
        />
        <Route
          path="/room/:code"
          element={<RoomPage userDisplayName={displayName} getClerkToken={getToken} />}
        />
      </Routes>
    </Suspense>
  );
}

function GuestRoutes() {
  return (
    <Suspense fallback={<RouteLoadingShell />}>
      <Routes>
        <Route path="/" element={<LibraryPage hasClerk={false} userDisplayName="" />} />
        <Route path="/room/:code" element={<RoomPage userDisplayName="" />} />
      </Routes>
    </Suspense>
  );
}

export function App({ hasClerk }: { hasClerk: boolean }) {
  return (
    <BrowserRouter>{hasClerk ? <ClerkAwareRoutes /> : <GuestRoutes />}</BrowserRouter>
  );
}
