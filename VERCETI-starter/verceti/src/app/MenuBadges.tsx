
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  Home, MessageCircle, Users, ClipboardList, CalendarDays, Trophy, Package, Factory, FileText,
  Mic2, Music2, Images, Gift, Activity, Scale, ClipboardCheck, Settings, Newspaper, Bell,
} from "lucide-react";

const menuIcons = {
  home: Home,
  documents: FileText,
  chat: MessageCircle,
  members: Users,
  vacation: CalendarDays,
  products: Package,
  workshop: Factory,
  forms: ClipboardList,
  events: CalendarDays,
  stats: Trophy,
  voice: Mic2,
  music: Music2,
  media: Images,
  rewards: Gift,
  activity: Activity,
  rules: Scale,
  tests: ClipboardCheck,
  settings: Settings,
  news: Newspaper,
  notifications: Bell,
} as const;

type MenuBadgesProps = {
  userId: string;
};

const menuGroups = [
  {
    title: "ОСНОВНИЙ ПОРТАЛ",
    items: [
      ["Головна", "home", "home", "/"],
      ["Спілкування", "chat", "chat", "/preview/chat"],
    ],
  },
  {
    title: "ДЕРЖАВНІ СЕРВІСИ",
    items: [
      ["Кадровий склад", "members", "members", "/preview/members"],
      ["Державний документообіг", "documents", "documents", "/preview/documents"],
      ["Заяви на доступ до порталу", "forms", "forms", "/preview/forms"],
      ["Кадрові відпустки", "vacation", "vacation", "/preview/vacation"],
      ["Державний календар", "events", "events", "/preview/events"],
      ["Офіційні повідомлення", "news", "news", "/preview/news"],
      ["Центр сповіщень", "notifications", "notifications", "/preview/notifications"],
      ["Звіти та аналітика", "stats", "stats", "/preview/stats"],
      ["Облік службової активності", "activity", "activity", "/preview/activity"],
    ],
  },
] as const;

export default function MenuBadges({ userId }: MenuBadgesProps) {
  const supabase = useMemo(() => createClient(), []);
  const pathname = usePathname();

  const [unreadMessages, setUnreadMessages] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isFounder, setIsFounder] = useState(false);

  const loadCounts = useCallback(async () => {
    const messagesResult = await supabase
      .from("direct_messages")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", userId)
      .eq("is_read", false);

    if (!messagesResult.error) {
      setUnreadMessages(messagesResult.count ?? 0);
    }
  }, [supabase, userId]);

  useEffect(() => {
    let active = true;
    void supabase.rpc("current_verceti_role").then(({ data, error }) => {
      if (active) setIsFounder(!error && data === "founder");
    });
    return () => { active = false; };
  }, [supabase]);

  useEffect(() => {
    void loadCounts();

    const channel = supabase
      .channel("vercetti-menu-unread-badges")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "direct_messages",
        },
        () => void loadCounts()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, loadCounts]);

  useEffect(() => {
    if (!mobileOpen) return;

    const previousOverflow = document.body.style.overflow;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };

    document.addEventListener("keydown", handleEscape);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleEscape);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);

  const renderItem = (
    item: readonly [string, string, string, string]
  ) => {
    const [label, iconKey, id, href] = item;
    const Icon = menuIcons[iconKey as keyof typeof menuIcons];

    const count =
      id === "chat"
        ? unreadMessages
        : 0;

    return (
      <Link
        key={id}
        href={href}
        onClick={() => setMobileOpen(false)}
        className={`menu-link ${pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)) ? "active" : ""}`}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <span className="menu-icon"><Icon size={19} strokeWidth={1.9} aria-hidden="true" /></span>
        <span style={{ flex: 1 }}>{label}</span>

        {count > 0 && (
          <span
            aria-label={`${count} непрочитаних`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minWidth: 21,
              height: 21,
              padding: "0 6px",
              boxSizing: "border-box",
              borderRadius: 20,
              background: "#e53970",
              color: "#fff",
              fontSize: 11,
              fontWeight: 800,
              lineHeight: 1,
              boxShadow: "0 0 12px rgba(229,57,112,0.4)",
            }}
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Link>
    );
  };

  return (
    <>
      <button
        type="button"
        className="mobile-menu-toggle"
        aria-label={mobileOpen ? "Закрити меню" : "Відкрити меню"}
        aria-expanded={mobileOpen}
        aria-controls="vercetti-mobile-navigation"
        onClick={() => setMobileOpen((current) => !current)}
      >
        {mobileOpen ? <span aria-hidden="true">×</span> : <span aria-hidden="true">☰</span>}
      </button>

      <div
        className={`mobile-menu-backdrop ${mobileOpen ? "is-open" : ""}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      <nav
        id="vercetti-mobile-navigation"
        className={`menu ${mobileOpen ? "mobile-menu-open" : ""}`}
        aria-label="Головне меню"
      >
        <div className="mobile-menu-header">
          <span>ВЕРХОВНА РАДА УКРАЇНИ</span>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Закрити меню"
          >
            ✕
          </button>
        </div>

        {menuGroups.map((group) => (
          <div className="menu-group" key={group.title}>
            <div className="menu-group-title">{group.title}</div>

            {group.items.map((item) => renderItem(item))}
          </div>
        ))}

        {isFounder && (
          <div className="menu-group">
            <div className="menu-group-title">АДМІНІСТРУВАННЯ</div>
            <Link href="/admin" onClick={() => setMobileOpen(false)} className={`menu-link ${pathname.startsWith("/admin") && !pathname.startsWith("/admin/support") ? "active" : ""}`} style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span className="menu-icon"><Settings size={19} strokeWidth={1.9} aria-hidden="true" /></span>
              <span style={{ flex: 1 }}>Панель розробника</span>
            </Link>
            <Link href="/admin/support" onClick={() => setMobileOpen(false)} className={`menu-link ${pathname.startsWith("/admin/support") ? "active" : ""}`} style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span className="menu-icon"><MessageCircle size={19} strokeWidth={1.9} aria-hidden="true" /></span>
              <span style={{ flex: 1 }}>Звернення до адміністрації</span>
            </Link>
          </div>
        )}

        <div className="menu-group menu-bottom">
          <div className="menu-group-title">ПРОФІЛЬ</div>

          {renderItem([
            "Мій профіль і налаштування",
            "settings",
            "settings",
            "/preview/settings",
          ])}
        </div>
      </nav>
    </>
  );
}
