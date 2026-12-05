import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MenuBadges from "../../MenuBadges";
import NewsBell from "../../NewsBell";
import { createVacationRequest, reviewVacationRequest, deleteVacationRequest } from "./actions";

type VacationRequest = {
  id: string; user_id: string; start_date: string; end_date: string; reason: string;
  status: "pending" | "approved" | "rejected"; created_at: string;
};
const statusLabels = { pending: "Очікує розгляду", approved: "Схвалено", rejected: "Відхилено" };
function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("uk-UA", { day: "2-digit", month: "long", year: "numeric" });
}

export default async function VacationPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: membershipStatus, error: membershipError }, { data: role }, { data: customView, error: customViewError }, { data: customEdit, error: customEditError }, { data: customManage, error: customManageError }] = await Promise.all([
    supabase.rpc("is_verceti_member"),
    supabase.rpc("current_verceti_role"),
    supabase.rpc("radagov_has_section_access", { p_section_key: "vacation", p_required_level: "view" }),
    supabase.rpc("radagov_has_section_access", { p_section_key: "vacation", p_required_level: "edit" }),
    supabase.rpc("radagov_has_section_access", { p_section_key: "vacation", p_required_level: "manage" })
  ]);
  const hasCustomView = !customViewError && customView === true;
  const hasCustomEdit = !customEditError && customEdit === true;
  const hasCustomManage = !customManageError && customManage === true;
  if ((membershipError || membershipStatus !== true) && !hasCustomView) redirect("/preview/forms");
  const canViewAll = role === "founder" || role === "leader" || hasCustomView || hasCustomManage;
  const canReview = role === "founder" || role === "leader" || hasCustomEdit || hasCustomManage;
  const canDelete = role === "founder" || role === "leader" || hasCustomManage;

  let query = supabase.from("vacation_requests")
    .select("id, user_id, start_date, end_date, reason, status, created_at")
    .order("created_at", { ascending: false }).limit(200);
  if (!canViewAll) query = query.eq("user_id", user.id);
  const { data, error } = await query;
  const requests = (data ?? []) as VacationRequest[];
  const profileIds = [...new Set(requests.map((request) => request.user_id))];
  const { data: profiles } = profileIds.length
    ? await supabase.from("profiles").select("id, nickname").in("id", profileIds)
    : { data: [] as { id: string; nickname: string }[] };
  const nicknameById = new Map((profiles ?? []).map((profile) => [profile.id, profile.nickname]));

  return (
    <div className="app-shell ukraine-gta-shell">
      <aside id="verceti-sidebar" className="sidebar">
        <Link href="/" className="brand">ВЕРХОВНА РАДА УКРАЇНИ<small>UKRAINE GTA · ДЕРЖАВНИЙ ПОРТАЛ</small></Link>
        <MenuBadges userId={user.id} />
        <div className="sidebar-foot"><strong style={{ color: "#e2c477" }}>ДЕРЖАВНИЙ ПОРТАЛ</strong><br />Кадрові сервіси та офіційні звернення.<br />UKRAINE GTA</div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="topbar-heading"><div className="eyebrow">КАДРОВІ СЕРВІСИ</div><h1>Кадрові відпустки</h1></div>
          <nav aria-label="Швидка навігація" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Link href="/" className="btn secondary">← До порталу</Link><NewsBell userId={user.id} />
          </nav>
        </header>
        <section className="panel" style={{ marginTop: 18 }}>
          <div className="eyebrow">ЕЛЕКТРОННА КАДРОВА ЗАЯВА</div><h2 style={{ marginTop: 8 }}>Подати заяву на відпустку</h2>
          <p className="muted" style={{ marginTop: 8 }}>Зазнач перший та останній день відпустки й додай обґрунтування. Заява надійде на розгляд уповноваженому керівництву.</p>
          {status === "created" && <p className="page-note">Заявку на відпустку надіслано.</p>}
          {status === "invalid" && <p className="page-note">Перевір дати та причину. Дата завершення має бути не раніше дати початку.</p>}
          {status === "overlap" && <p className="page-note">У тебе вже є заявка, яка перетинається з цими датами та очікує розгляду або схвалена.</p>}
          {status === "error" && <p className="page-note">Не вдалося зберегти заявку. Спробуй ще раз трохи пізніше.</p>}
          {status === "reviewed" && <p className="page-note">Рішення щодо заявки збережено.</p>}{status === "deleted" && <p className="page-note">Заявку видалено.</p>}{status === "not-approved" && <p className="page-note">Видалити можна лише вже схвалену відпустку.</p>}
          {status === "forbidden" && <p className="page-note">Недостатньо прав для цієї дії.</p>}
          <form action={createVacationRequest} className="member-list" style={{ marginTop: 18, gap: 10, maxWidth: 620 }}>
            <label htmlFor="vacation-start">З якого числа</label><input id="vacation-start" name="start_date" type="date" required />
            <label htmlFor="vacation-end">По яке число</label><input id="vacation-end" name="end_date" type="date" required />
            <label htmlFor="vacation-reason">Причина відпустки</label>
            <textarea id="vacation-reason" name="reason" required minLength={3} maxLength={2000} rows={4} placeholder="Напиши причину або короткий коментар..." />
            <button className="btn" type="submit">Надіслати заявку</button>
          </form>
        </section>
        <section className="panel" style={{ marginTop: 20 }}>
          <div className="eyebrow">{canReview ? "РОЗГЛЯД КАДРОВИХ ЗАЯВ" : "ОСОБИСТИЙ КАБІНЕТ"}</div>
          <h2 style={{ marginTop: 8 }}>{canReview ? "Заяви працівників" : "Мої заяви та рішення"}</h2>
          {error ? (
            <p className="muted" style={{ marginTop: 14 }}>
              Не вдалося завантажити заявки. Переконайся, що міграцію бази даних застосовано.
            </p>
          ) : requests.length === 0 ? (
            <p className="muted" style={{ marginTop: 14 }}>Заявок поки немає.</p>
          ) : (
            <div className="member-list" style={{ marginTop: 14 }}>
              {requests.map((request) => {
                const showReview = canReview && request.status === "pending";
                const canClearApproved = canDelete && request.status === "approved";
                const showActions = showReview || canClearApproved;
                return (
                  <article className="member-row" key={request.id} style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
                    <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                      <strong>{canReview ? nicknameById.get(request.user_id) ?? "Учасник" : "Твоя заява"}</strong>
                      <p className="muted" style={{ marginTop: 6 }}>
                        {formatDate(request.start_date)} — {formatDate(request.end_date)}
                      </p>
                      <p style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>{request.reason}</p>
                      <p className="notice-time" style={{ marginTop: 8 }}>Статус: {statusLabels[request.status]}</p>
                    </div>
                    {showActions && (
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {showReview && (
                          <>
                            <form action={reviewVacationRequest}>
                              <input type="hidden" name="id" value={request.id} />
                              <input type="hidden" name="decision" value="approved" />
                              <button className="btn" type="submit">Схвалити</button>
                            </form>
                            <form action={reviewVacationRequest}>
                              <input type="hidden" name="id" value={request.id} />
                              <input type="hidden" name="decision" value="rejected" />
                              <button className="btn secondary" type="submit">Відхилити</button>
                            </form>
                          </>
                        )}
                        {canClearApproved && (
                          <form action={deleteVacationRequest}>
                            <input type="hidden" name="id" value={request.id} />
                            <button className="btn secondary" type="submit">Видалити відпустку</button>
                          </form>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
