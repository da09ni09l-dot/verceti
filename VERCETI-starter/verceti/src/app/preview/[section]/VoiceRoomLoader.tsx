"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const VoiceRoom = dynamic(() => import("./VoiceRoom"), {
  ssr: false,
  loading: () => null
});

type VoiceRoomLoaderProps = {
  isStaff: boolean;
  canModerateVoice?: boolean;
};

export default function VoiceRoomLoader(props: VoiceRoomLoaderProps) {
  const pathname = usePathname();
  const isVoicePage = pathname === "/preview/voice" || pathname === "/preview/streams";
  const [hasOpenedVoice, setHasOpenedVoice] = useState(false);

  useEffect(() => {
    if (isVoicePage) setHasOpenedVoice(true);
  }, [isVoicePage]);

  // Keep the room mounted after the first visit so an active call survives navigation.
  if (!hasOpenedVoice && !isVoicePage) return null;

  return <VoiceRoom {...props} />;
}
