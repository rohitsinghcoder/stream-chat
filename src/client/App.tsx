import { BrowserRouter, Route, Routes } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import { LibraryPage } from "./pages/LibraryPage";
import { RoomPage } from "./pages/RoomPage";

function ClerkAwareRoutes() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const displayName =
    user?.firstName ||
    user?.username ||
    user?.primaryEmailAddress?.emailAddress?.split("@")[0] ||
    "";

  return (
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
  );
}

function GuestRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LibraryPage hasClerk={false} userDisplayName="" />} />
      <Route path="/room/:code" element={<RoomPage userDisplayName="" />} />
    </Routes>
  );
}

export function App({ hasClerk }: { hasClerk: boolean }) {
  return (
    <BrowserRouter>{hasClerk ? <ClerkAwareRoutes /> : <GuestRoutes />}</BrowserRouter>
  );
}
