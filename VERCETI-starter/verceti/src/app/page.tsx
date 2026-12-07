
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MenuBadges from "./MenuBadges";
import PinnedNewsCarousel from "./PinnedNewsCarousel";
import MembersOnlinePanel from "./MembersOnlinePanel";
import { logout } from "./logout/actions";
import NewsBell from "./NewsBell";
import MobileMenuToggle from "./MobileMenuToggle";

const roleLabels: Record<string, string> = {
  founder: "ЗАСНОВНИК",
  leader: "ЛІДЕР",
  admin: "ЗАСТАРІЛА РОЛЬ",
  moderator: "МОДЕРАТОР",
  senior: "СТАРШИЙ УЧАСНИК",
  local: "УЧАСНИК",
  junior: "МОЛОДШИЙ УЧАСНИК"
};

const roleColors: Record<string, string> = {
  founder: "orange",
  leader: "purple",
  admin: "muted",
  moderator: "purple",
  senior: "blue",
  local: "green",
  junior: "muted"
};

const noticeIcons: Record<string, string> = {
  success: "✓",
  warning: "!",
  danger: "!",
  info: "i",
  purple: "✦"
};

export default async function Home() {
  const supabase = await createClient();

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: membershipStatus, error: membershipError } =
    await supabase.rpc("is_verceti_member");
  if (membershipError || membershipStatus !== true) {
    redirect("/preview/forms");
  }

  const now = new Date().toISOString();

  const [
    { data: pinnedNews },
    { data: profiles },
    { data: currentProfile },
    { data: recentNotifications },
    { count: pendingApplications }
  ] = await Promise.all([
    supabase
      .from("news")
      .select("id, title, content, category, created_by")
      .eq("is_pinned", true)
      .or(`show_from.is.null,show_from.lte.${now}`)
      .or(`show_until.is.null,show_until.gt.${now}`)
      .order("created_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, nickname, role, is_banned, avatar_url, nickname_color, nickname_font")
      .order("created_at", { ascending: true }),
    supabase
      .from("profiles")
      .select("nickname, role, avatar_url, nickname_color, nickname_font")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("notifications")
      .select("id, title, message, type, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("applications")
      .select("*", { count: "exact", head: true })
      .eq("status", "pending")
  ]);

  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const pinnedNewsWithAuthors = (pinnedNews ?? []).map((item) => ({
    ...item,
    authorProfile: item.created_by ? profileById.get(item.created_by) ?? null : null
  }));

  const nickname =
    currentProfile?.nickname ||
    user.email?.split("@")[0] ||
    "Учасник";

  const currentRole = currentProfile?.role ?? "local";

  const roleLabel =
    roleLabels[currentRole] ?? currentRole.toUpperCase();

  const roleColor = roleColors[currentRole] ?? "muted";

  const activeMembers = (profiles ?? []).filter(
    (member) => !member.is_banned
  );

  return (
    <div className="app-shell ukraine-gta-shell">
      <MobileMenuToggle />
      <aside id="ukraine-gta-sidebar" className="sidebar">
        <Link href="/" className="brand">
          ВЕРХОВНА РАДА УКРАЇНИ
          <small>UKRAINE GTA · ДЕРЖАВНИЙ ПОРТАЛ</small>
        </Link>

        <MenuBadges userId={user.id} />

        <div className="sidebar-foot">
          <strong style={{ color: "#d8baff" }}>
            ДЕРЖАВНИЙ ПОРТАЛ
          </strong>
          <br />
          Єдина цифрова система державного управління.
          <br />
          ВЕРХОВНА РАДА УКРАЇНИ · UKRAINE GTA
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-heading">
            <div className="eyebrow">
              Державний портал
            </div>
            <h1>Головна</h1>
          </div>

          <nav
            aria-label="Швидка навігація"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              flexWrap: "wrap"
            }}
          >
            <Link
              href="/preview/documents"
              className="btn"
              style={{
                minHeight: 42,
                whiteSpace: "nowrap"
              }}
            >
              ▧ Державний документообіг
            </Link>
            <Link
              href="/preview/news"
              className="btn secondary"
              style={{
                minHeight: 42,
                whiteSpace: "nowrap"
              }}
            >
              📰 Новини
            </Link>
            <NewsBell userId={user.id} />
          </nav>

          <div
            className="topbar-user"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 12
            }}
          >
            <div className="user-pill">
              {currentProfile?.avatar_url ? <img src={currentProfile.avatar_url} alt="" className="avatar" style={{ width: 38, height: 38, borderRadius: "50%", objectFit: "cover" }} /> : <div className="avatar">{nickname.slice(0, 1).toUpperCase()}</div>}

              <div>
                <strong style={{ color: currentProfile?.nickname_color ?? undefined, fontFamily: currentProfile?.nickname_font === "orbitron" ? "Orbitron, Arial, sans-serif" : currentProfile?.nickname_font === "rajdhani" ? "Rajdhani, Arial, sans-serif" : currentProfile?.nickname_font === "nunito" ? "Nunito Sans, Arial, sans-serif" : currentProfile?.nickname_font === "georgia" ? "Georgia, serif" : currentProfile?.nickname_font === "mono" ? "monospace" : undefined }}>{nickname}</strong>
                <div className={`role ${roleColor}`}>
                  {roleLabel}
                </div>
              </div>
            </div>

            <form action={logout}>
              <button className="btn secondary" type="submit">
                Вийти
              </button>
            </form>
          </div>
        </header>

        <section className="panel welcome">
          <div className="eyebrow">
            ОФІЦІЙНИЙ ЦИФРОВИЙ ПОРТАЛ · UKRAINE GTA
          </div>

          {pinnedNews && pinnedNews.length > 0 ? (
            <PinnedNewsCarousel news={pinnedNewsWithAuthors} />
          ) : (
            <>
              <h1>Вітаємо, {nickname}</h1>
              <p>
                <strong>{roleLabel}</strong> · Єдина система державного управління UKRAINE GTA.
                Документообіг, офіційна комунікація, кадрові процеси та навчання —
                усі робочі інструменти державних організацій в одному порталі.
              </p>
            </>
          )}

          <div className="welcome-actions">
            <Link
              className="btn"
              href="/preview/members"
            >
              Кадровий склад →
            </Link>

            <Link
              className="btn secondary"
              href="/preview/events"
            >
              Державний календар
            </Link>
          </div>
        </section>


        <section className="ukraine-gta-services" aria-labelledby="portal-services-title">
          <div className="ukraine-gta-section-heading">
            <div>
              <div className="eyebrow">РОБОЧИЙ ПРОСТІР</div>
              <h2 id="portal-services-title">СЕРВІСИ ДЕРЖАВНОГО ПОРТАЛУ</h2>
              <p>Основні інструменти для щоденної роботи установ та їхніх співробітників.</p>
            </div>
            <span className="ukraine-gta-section-mark">UKRAINE GTA</span>
          </div>
          <div className="ukraine-gta-service-grid">
            <Link href="/preview/chat" className="ukraine-gta-service-card">
              <span className="ukraine-gta-service-icon">✉</span>
              <span className="ukraine-gta-service-title">Комунікація</span>
              <span className="ukraine-gta-service-copy">Робочі чати та особисті повідомлення</span>
              <span className="ukraine-gta-service-action">ВІДКРИТИ →</span>
            </Link>
            <Link href="/preview/members" className="ukraine-gta-service-card">
              <span className="ukraine-gta-service-icon">♙</span>
              <span className="ukraine-gta-service-title">Кадровий склад</span>
              <span className="ukraine-gta-service-copy">Профілі користувачів та їхні системні ролі</span>
              <span className="ukraine-gta-service-action">ВІДКРИТИ →</span>
            </Link>
            <Link href="/preview/forms" className="ukraine-gta-service-card">
              <span className="ukraine-gta-service-icon">▤</span>
              <span className="ukraine-gta-service-title">Заяви на доступ</span>
              <span className="ukraine-gta-service-copy">Реєстраційні анкети та перевірка доступу до порталу</span>
              <span className="ukraine-gta-service-action">ВІДКРИТИ →</span>
            </Link>
            <Link href="/preview/vacation" className="ukraine-gta-service-card">
              <span className="ukraine-gta-service-icon">▦</span>
              <span className="ukraine-gta-service-title">Відпустки</span>
              <span className="ukraine-gta-service-copy">Заяви, погодження та історія відпусток</span>
              <span className="ukraine-gta-service-action">ВІДКРИТИ →</span>
            </Link>
            <Link href="/preview/events" className="ukraine-gta-service-card">
              <span className="ukraine-gta-service-icon">◷</span>
              <span className="ukraine-gta-service-title">Календар</span>
              <span className="ukraine-gta-service-copy">Події, зустрічі та робочі заходи</span>
              <span className="ukraine-gta-service-action">ВІДКРИТИ →</span>
            </Link>
            <Link href="/preview/documents" className="ukraine-gta-service-card" aria-label="Відкрити державний документообіг">
              <span className="ukraine-gta-service-icon">▧</span>
              <span className="ukraine-gta-service-title">Державний документообіг</span>
              <span className="ukraine-gta-service-copy">Створення документів, підписання, погодження та архів установ</span>
              <span className="ukraine-gta-service-action">ВІДКРИТИ →</span>
            </Link>
          </div>
        </section>

        <section className="grid stats-grid vercetti-stats">
          <div className="stat-card vercetti-stat-card stat-members">
            <div className="stat-card-top">
              <div className="stat-label">
                КОРИСТУВАЧІ СИСТЕМИ
              </div>
              <div className="stat-icon">♟</div>
            </div>

            <div className="stat-value">
              {activeMembers.length}
            </div>

            <div className="stat-note">
              <span className="stat-indicator" />
              Зареєстровані користувачі порталу
            </div>

            <div className="stat-decoration">01</div>
          </div>

          <div className="stat-card vercetti-stat-card stat-applications">
            <div className="stat-card-top">
              <div className="stat-label">
                ЗАЯВИ НА РОЗГЛЯДІ
              </div>
              <div className="stat-icon">✦</div>
            </div>

            <div className="stat-value">
              {pendingApplications ?? 0}
            </div>

            <div className="stat-note">
              <span className="stat-indicator pending" />
              Очікують опрацювання відповідальними службами
            </div>

            <div className="stat-decoration">02</div>
          </div>
        </section>

        <section className="ukraine-gta-governance" aria-labelledby="governance-title">
          <div className="ukraine-gta-section-heading">
            <div>
              <div className="eyebrow">ОРГАНІЗАЦІЙНА СТРУКТУРА</div>
              <h2 id="governance-title">ДЕРЖАВНЕ УПРАВЛІННЯ</h2>
              <p>Основні напрями та установи єдиної системи UKRAINE GTA.</p>
            </div>
            <span className="ukraine-gta-section-mark">ІНФОРМАЦІЙНИЙ РОЗДІЛ</span>
          </div>
          <div className="ukraine-gta-governance-grid">
            <article className="ukraine-gta-governance-card">
              <span>01</span><h3>Верховна Рада</h3>
              <p>Законодавча діяльність, засідання та парламентські рішення</p>
            </article>
            <article className="ukraine-gta-governance-card">
              <span>02</span><h3>Кабінет Міністрів</h3>
              <p>Координація урядової роботи та виконання державних програм</p>
            </article>
            <article className="ukraine-gta-governance-card">
              <span>03</span><h3>Міністерства</h3>
              <p>Галузеве управління, відомства та відповідальні посадові особи</p>
            </article>
            <article className="ukraine-gta-governance-card">
              <span>04</span><h3>Державні служби</h3>
              <p>Спеціалізовані установи та адміністративні процеси</p>
            </article>
            <article className="ukraine-gta-governance-card">
              <span>05</span><h3>Регіональні адміністрації</h3>
              <p>Територіальна координація та взаємодія з установами</p>
            </article>
            <article className="ukraine-gta-governance-card">
              <span>06</span><h3>Судова система</h3>
              <p>Правосуддя, судові установи та процедурні документи</p>
            </article>
          </div>
          <p className="ukraine-gta-planned-note">Структурні картки є інформаційною основою. Реєстри установ, призначення та розмежування доступів потребують окремої реалізації.</p>
        </section>

        <section className="grid content-grid">
          <MembersOnlinePanel members={profiles ?? []} />
        </section>

        <section className="panel premium-notices-panel">
          <div className="panel-head">
            <div>
              <div className="eyebrow">
                STATE PORTAL
              </div>

              <h2>ОСТАННІ СПОВІЩЕННЯ</h2>

              <div className="panel-sub">
                Офіційні повідомлення та оновлення системи
              </div>
            </div>

            <Link
              href="/preview/notifications"
              className="tag premium-notices-link"
            >
              УСІ СПОВІЩЕННЯ →
            </Link>
          </div>

          {recentNotifications && recentNotifications.length > 0 ? (
            <div className="premium-notices-list">
              {recentNotifications.map((n, index) => {
                const kind =
                  n.type === "warning" || n.type === "danger"
                    ? "warning"
                    : n.type === "success"
                      ? "success"
                      : "info";
                const time = new Date(n.created_at).toLocaleString("uk-UA");
                return (
                  <div
                    className={`premium-notice notice-type-${kind}`}
                    key={n.id}
                  >
                    <div className="premium-notice-icon">
                      {noticeIcons[kind] ?? "✦"}
                    </div>

                    <div className="premium-notice-content">
                      <div className="premium-notice-title">{n.title}</div>
                      <div className="premium-notice-detail">{n.message}</div>
                      <div className="premium-notice-time">
                        <span className="premium-notice-time-icon">◷</span>
                        {time}
                      </div>
                    </div>

                    <div className="premium-notice-number">
                      {String(index + 1).padStart(2, "0")}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="premium-notices-empty">
              <span>✦</span>
              <p>Нових сповіщень поки немає</p>
            </div>
          )}

          <div className="premium-notices-footer">
            <span>ВЕРХОВНА РАДА УКРАЇНИ · UKRAINE GTA</span>
            <span>БУДЬ У КУРСІ ПОДІЙ</span>
          </div>
        </section>
      </main>

    </div>
  );
}
