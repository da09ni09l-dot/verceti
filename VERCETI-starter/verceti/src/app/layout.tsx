import type { Metadata } from "next";
import "./globals.css";
import "@livekit/components-styles";
import OnlinePresenceProvider from "./OnlinePresenceProvider";
import PinnedSiteActions from "./PinnedSiteActions";
import LiveDataRefresh from "./LiveDataRefresh";
import ActivityTracker from "./preview/[section]/ActivityTracker";
import VoiceRoom from "./preview/[section]/VoiceRoom";
import CallActions from "./preview/members/[id]/CallActions";
import { createClient } from "@/lib/supabase/server";
import DownloadLauncherFooter from "./DownloadLauncherFooter";

export const metadata: Metadata = {
  title: "RADA GOV",
  description: "Єдина цифрова платформа RADA GOV: державні сервіси, документообіг, комунікація та кадрове управління."
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let isStaff = false;
  let canModerateVoice = false;
  if (user) {
    const [{ data: staffData, error: staffError }, { data: roleData, error: roleError }] = await Promise.all([
      supabase.rpc("is_verceti_staff"),
      supabase.rpc("current_verceti_role")
    ]);
    isStaff = !staffError && staffData === true;
    canModerateVoice = !roleError && ["founder", "leader", "moderator"].includes(String(roleData));
  }

  return (
    <html lang="uk">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body className="ukraine-gta-shell">
        <OnlinePresenceProvider>
          <LiveDataRefresh />
          <ActivityTracker />
          {children}
          <VoiceRoom isStaff={isStaff} canModerateVoice={canModerateVoice} />
          {user && <CallActions currentUserId={user.id} listenForCalls />}
          <PinnedSiteActions />
          <DownloadLauncherFooter />
        </OnlinePresenceProvider>
      </body>
    </html>
  );
}
