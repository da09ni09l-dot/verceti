
"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useOnlinePresence } from "./OnlinePresenceProvider";

type Member = {
  id: string;
  nickname: string | null;
  role: string;
  is_banned: boolean;
  avatar_url: string | null;
};

const roleInfo: Record<
  string,
  { label: string; color: string; order: number }
> = {
  founder: { label: "ЗАСНОВНИК", color: "orange", order: 1 },
  leader: { label: "ЛІДЕР", color: "purple", order: 2 },
  admin: { label: "ЗАСТАРІЛА РОЛЬ", color: "muted", order: 3 },
  moderator: { label: "МОДЕРАТОР", color: "purple", order: 4 },
  senior: { label: "СТАРШИЙ УЧАСНИК", color: "blue", order: 5 },
  local: { label: "УЧАСНИК", color: "green", order: 6 },
  junior: { label: "МОЛОДШИЙ УЧАСНИК", color: "muted", order: 7 }
};

export default function MembersOnlinePanel({
  members
}: {
  members: Member[];
}) {
  const { onlineIds } = useOnlinePresence();

  const { activeMembers, onlineCount } = useMemo(() => {
    const onlineSet = new Set(onlineIds);
    const visibleMembers = members.filter((member) => !member.is_banned);

    visibleMembers.sort((a, b) => {
      const onlineA = onlineSet.has(a.id) ? 0 : 1;
      const onlineB = onlineSet.has(b.id) ? 0 : 1;

      if (onlineA !== onlineB) return onlineA - onlineB;

      const orderA = roleInfo[a.role]?.order ?? 99;
      const orderB = roleInfo[b.role]?.order ?? 99;

      if (orderA !== orderB) return orderA - orderB;

      return (a.nickname ?? "").localeCompare(b.nickname ?? "", "uk");
    });

    return {
      activeMembers: visibleMembers,
      onlineCount: visibleMembers.reduce(
        (count, member) => count + (onlineSet.has(member.id) ? 1 : 0),
        0
      )
    };
  }, [members, onlineIds]);

  return (
    <section className="panel online-members-panel">
      <div className="panel-head">
        <div>
          <h2>УЧАСНИКИ СПІЛЬНОТИ</h2>
          <div className="panel-sub">
            Учасники VERCETTI в реальному часі
          </div>
        </div>

        <span className="tag online-members-tag">
          <span className="online-tag-dot" />
          {onlineCount} ОНЛАЙН
        </span>
      </div>

      <div className="online-members-list">
        {activeMembers.map((member) => {
          const isOnline = onlineIds.includes(member.id);

          const role = roleInfo[member.role] ?? {
            label: member.role.toUpperCase(),
            color: "muted",
            order: 99
          };

          const nickname = member.nickname || "Без нікнейму";

          return (
            <Link
              href={`/preview/members/${member.id}`}
              className={`online-member-row ${
                isOnline ? "is-online" : ""
              }`}
              key={member.id}
            >
              <div className="online-member-left">
                <div className="online-member-avatar">
                  {member.avatar_url ? (
                    <img
                      src={member.avatar_url}
                      alt=""
                      width={40}
                      height={40}
                      loading="lazy"
                      decoding="async"
                      style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }}
                    />
                  ) : nickname.slice(0, 1).toUpperCase()}

                  <span
                    className={`online-avatar-status ${
                      isOnline ? "active" : ""
                    }`}
                  />
                </div>

                <div className="online-member-info">
                  <div className="online-member-name">
                    {nickname}
                  </div>

                  <div className="online-member-status">
                    {isOnline ? (
                      <>
                        <span className="online-status-indicator" />
                        <span>Зараз онлайн</span>
                      </>
                    ) : (
                      <>
                        <span className="offline-status-indicator" />
                        <span>Офлайн</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className={`online-member-role ${role.color}`}>
                {role.label}
              </div>
            </Link>
          );
        })}

        {activeMembers.length === 0 && (
          <div className="online-members-empty">
            <span>✦</span>
            <p>Поки що учасників немає</p>
          </div>
        )}
      </div>

      <div className="online-members-footer">
        <div className="online-footer-status">
          <span className="online-status-indicator" />
          <span>АКТИВНІ ЗАРАЗ</span>
        </div>

        <div className="online-footer-count">
          <strong>{onlineCount}</strong>
          <span>/ {activeMembers.length}</span>
        </div>
      </div>
    </section>
  );
}
