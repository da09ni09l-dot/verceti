import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type RoleEntry = {
  id: string;
  member_id: string;
  changed_by: string | null;
  old_role: string | null;
  new_role: string;
  reason: string | null;
  created_at: string;
};

type DisciplineEntry = {
  id: string;
  member_id: string;
  issued_by: string | null;
  action_type: string;
  reason: string;
  created_at: string;
};

const roleLabels: Record<string, string> = {
  founder: "Засновник",
  leader: "Лідер",
  admin: "Застаріла роль",
  moderator: "Модератор",
  senior: "Старший учасник",
  local: "Учасник",
  junior: "Молодший учасник"
};

export default async function FounderAuditPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: role, error: roleError } = await supabase.rpc("current_verceti_role");
  if (roleError || role !== "founder") redirect("/");

  const [rolesResult, disciplineResult] = await Promise.all([
    supabase
      .from("role_history")
      .select("id, member_id, changed_by, old_role, new_role, reason, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("disciplinary_actions")
      .select("id, member_id, issued_by, action_type, reason, created_at")
      .order("created_at", { ascending: false })
      .limit(100)
  ]);

  const roleEntries = (rolesResult.data ?? []) as RoleEntry[];
  const disciplineEntries = (disciplineResult.data ?? []) as DisciplineEntry[];
  const profileIds = Array.from(new Set([
    ...roleEntries.flatMap((entry) => [entry.member_id, entry.changed_by]),
    ...disciplineEntries.flatMap((entry) => [entry.member_id, entry.issued_by])
  ].filter((id): id is string => Boolean(id))));

  const { data: profiles, error: profilesError } = profileIds.length
    ? await supabase.from("profiles").select("id, nickname").in("id", profileIds)
    : { data: [], error: null };
  const nicknameById = new Map((profiles ?? []).map((profile) => [profile.id, profile.nickname]));

  const formatDate = (value: string) => new Date(value).toLocaleString("uk-UA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Kyiv"
  });

  return (
    <main className="app-shell ukraine-gta-shell" style={{ display: "block", minHeight: "100vh", padding: 24 }}>
      <div className="main" style={{ maxWidth: 1200, margin: "0 auto" }}>
        <header className="topbar" style={{ marginBottom: 20 }}>
          <div>
            <div className="eyebrow">UKRAINE GTA · ЗАСНОВНИК</div>
            <h1>Журнал адміністрації</h1>
            <p className="muted">Історія кадрових змін і зареєстрованих службових рішень.</p>
          </div>
          <Link className="btn secondary" href="/">← На головну</Link>
        </header>

        <section className="panel" style={{ marginBottom: 20 }}>
          <strong>Поточний обсяг журналу</strong>
          <p className="muted" style={{ marginTop: 8 }}>
            Показано до 100 останніх записів кожного типу. Ця сторінка читає наявні записи та не змінює базу даних.
          </p>
          <p className="muted" style={{ marginTop: 8 }}>
            Зараз журнал охоплює зміни ролей і дисциплінарні рішення. Входи в акаунт, редагування профілів, налаштувань та інші дії автоматично тут ще не фіксуються.
          </p>
        </section>

        {(rolesResult.error || disciplineResult.error || profilesError) && (
          <section className="panel" role="alert" style={{ marginBottom: 20 }}>
            Не вдалося завантажити частину історії. Перевір політики доступу до таблиць role_history, disciplinary_actions і profiles.
          </section>
        )}

        <section className="panel" style={{ marginBottom: 20 }}>
          <h2>Кадрові зміни ({roleEntries.length})</h2>
          {roleEntries.length === 0 ? <p className="muted">Записів поки немає.</p> : (
            <div style={{ overflowX: "auto", marginTop: 14 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
                <thead><tr>
                  <th style={{ padding: 10 }}>Учасник</th>
                  <th style={{ padding: 10 }}>Було</th>
                  <th style={{ padding: 10 }}>Стало</th>
                  <th style={{ padding: 10 }}>Хто змінив</th>
                  <th style={{ padding: 10 }}>Причина</th>
                  <th style={{ padding: 10 }}>Дата</th>
                </tr></thead>
                <tbody>{roleEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td style={{ padding: 10 }}>{nicknameById.get(entry.member_id) ?? "Невідомо"}</td>
                    <td style={{ padding: 10 }}>{entry.old_role ? roleLabels[entry.old_role] ?? entry.old_role : "—"}</td>
                    <td style={{ padding: 10 }}>{roleLabels[entry.new_role] ?? entry.new_role}</td>
                    <td style={{ padding: 10 }}>{entry.changed_by ? nicknameById.get(entry.changed_by) ?? "Невідомо" : "Система"}</td>
                    <td style={{ padding: 10, whiteSpace: "pre-wrap" }}>{entry.reason ?? "—"}</td>
                    <td style={{ padding: 10, whiteSpace: "nowrap" }}>{formatDate(entry.created_at)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <h2>Службові рішення ({disciplineEntries.length})</h2>
          {disciplineEntries.length === 0 ? <p className="muted">Записів поки немає.</p> : (
            <div style={{ overflowX: "auto", marginTop: 14 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
                <thead><tr>
                  <th style={{ padding: 10 }}>Учасник</th>
                  <th style={{ padding: 10 }}>Тип</th>
                  <th style={{ padding: 10 }}>Причина</th>
                  <th style={{ padding: 10 }}>Хто оформив</th>
                  <th style={{ padding: 10 }}>Дата</th>
                </tr></thead>
                <tbody>{disciplineEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td style={{ padding: 10 }}>{nicknameById.get(entry.member_id) ?? "Невідомо"}</td>
                    <td style={{ padding: 10 }}>{entry.action_type === "warning" ? "Попередження" : entry.action_type === "decision" ? "Рішення" : entry.action_type}</td>
                    <td style={{ padding: 10, whiteSpace: "pre-wrap" }}>{entry.reason}</td>
                    <td style={{ padding: 10 }}>{entry.issued_by ? nicknameById.get(entry.issued_by) ?? "Невідомо" : "Система"}</td>
                    <td style={{ padding: 10, whiteSpace: "nowrap" }}>{formatDate(entry.created_at)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
