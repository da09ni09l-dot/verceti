import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { saveCustomRole, deleteCustomRole, assignCustomRole, unassignCustomRole, setMainAdministrator } from "./actions";

const sections = [
  ["overview", "Огляд"], ["accounts", "Акаунти"], ["members", "Учасники"], ["news", "Новини"],
  ["support", "Підтримка"], ["chat", "Чати"], ["voice", "Голосові кімнати"], ["streams", "Трансляції"],
  ["music", "Музика"], ["media", "Фото та відео"], ["products", "Продукція"], ["workshop", "Бронювання цеху"],
  ["forms", "Анкети"], ["activity", "Онлайн-активність"], ["events", "Події"], ["stats", "Статистика"], ["notifications", "Сповіщення"],
  ["vacation", "Відпустки"], ["rules", "Правила"], ["tests", "Тести"], ["rewards", "Нагороди"],
  ["settings", "Налаштування"],
] as const;
const levels = [["none", "Немає доступу"], ["view", "Перегляд"], ["edit", "Редагування"], ["manage", "Повне керування"]] as const;

type Role = { id: string; name: string; description: string; permissions: Record<string, string> };

export default async function AdminRolesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: canManage } = await supabase.rpc("radagov_can_manage_roles");
  if (!canManage) redirect("/");
  const { data: currentRole } = await supabase.rpc("current_verceti_role");
  const params = await searchParams;
  const { data: rawRoles } = await supabase.rpc("radagov_list_custom_roles");
  const roles = (Array.isArray(rawRoles) ? rawRoles : []) as Role[];
  const { data: rawMembers } = await supabase.rpc("radagov_list_role_members");
  const { data: rawAssignments } = await supabase.rpc("radagov_list_role_assignments");
  const members = (Array.isArray(rawMembers) ? rawMembers : []) as { id: string; nickname: string; role: string; is_banned: boolean }[];
  const assignments = (Array.isArray(rawAssignments) ? rawAssignments : []) as { user_id: string; role_id: string }[];
  const { data: adminSettings } = await supabase.from("radagov_role_admin_settings").select("main_admin_id").eq("id", true).maybeSingle();
  const memberNames = new Map((members ?? []).map((m) => [m.id, m.nickname]));
  const roleNames = new Map(roles.map((r) => [r.id, r.name]));

  return <main className="login-wrap workspace-wrap"><section className="login-card workspace-card" style={{ width: "100%", maxWidth: 1180 }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
      <div className="brand" style={{ padding: 0 }}>RADAGOV<small>РОЛІ ТА ДОЗВОЛИ</small></div>
      <Link className="btn secondary" href={currentRole === "founder" ? "/admin" : "/"}>{currentRole === "founder" ? "← До панелі адміністратора" : "← На сайт"}</Link>
    </div>
    <h1 style={{ marginTop: 24 }}>Керування ролями</h1>
    <p className="muted">Налаштовуй матрицю доступу до розділів і призначай ролі. Підключення цієї матриці до всіх наявних сторінок і дій потребує окремого етапу перевірки доступу.</p>
    {params.error && <p style={{ color: "#ff8f9f" }}>{params.error === "role_in_use" ? "Цю роль не можна видалити, поки вона призначена учасникам. Спочатку зніми всі призначення." : `Не вдалося виконати дію (${params.error}). Перевір дані та спробуй ще раз.`}</p>}
    {(params.saved || params.deleted || params.assigned || params.unassigned || params.main_admin_updated) && <p style={{ color: "#8ee6a5" }}>Зміни успішно збережено.</p>}

    {currentRole === "founder" && <section className="panel" style={{ marginTop: 20 }}>
      <h2>Головний адміністратор</h2>
      <p className="muted">Призначити або замінити головного адміністратора може лише розробник. Цей статус не можна отримати через звичайне призначення ролі.</p>
      <form action={setMainAdministrator} style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <select name="user_id" required defaultValue={adminSettings?.main_admin_id ?? ""} style={{ flex: "1 1 240px" }}>
          <option value="" disabled>Обери обліковий запис</option>
          {members.filter((m) => m.role !== "founder" && !m.is_banned).map((m) => <option key={m.id} value={m.id}>{m.nickname} · {m.role}</option>)}
        </select>
        <button className="btn" type="submit">Зберегти призначення</button>
      </form>
      <p className="muted" style={{ fontSize: 12 }}>Поточний головний адміністратор: {adminSettings?.main_admin_id ? memberNames.get(adminSettings.main_admin_id) ?? "Обліковий запис не знайдено" : "Не призначений"}</p>
    </section>}

    <section className="panel" style={{ marginTop: 20 }}>
      <h2>Створити роль</h2>
      <form action={saveCustomRole}>
        <label>Назва ролі</label><input name="name" required minLength={2} maxLength={48} placeholder="Наприклад, Керівник відділу" />
        <label style={{ display: "block", marginTop: 12 }}>Опис</label><input name="description" maxLength={240} placeholder="За що відповідає ця роль" />
        <h3 style={{ marginTop: 18 }}>Доступ до розділів</h3>
        <div className="admin-overview" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))" }}>
          {sections.map(([key, label]) => <div key={key}><label>{label}</label><select name={`permission_${key}`} defaultValue="none" style={{ width: "100%" }}>{levels.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></div>)}
        </div>
        <button className="btn" type="submit" style={{ marginTop: 18 }}>Створити роль</button>
      </form>
    </section>

    <h2 style={{ marginTop: 28 }}>Наявні ролі ({roles.length})</h2>
    {roles.map((role) => {
      const assignedCount = assignments.filter((assignment) => assignment.role_id === role.id).length;
      return <section className="panel" key={role.id} style={{ marginTop: 16 }}>
      <form action={saveCustomRole}>
        <input type="hidden" name="role_id" value={role.id} />
        <label>Назва ролі</label><input name="name" required minLength={2} maxLength={48} defaultValue={role.name} />
        <label style={{ display: "block", marginTop: 12 }}>Опис</label><input name="description" maxLength={240} defaultValue={role.description} />
        <h3 style={{ marginTop: 18 }}>Дозволи</h3>
        <div className="admin-overview" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))" }}>
          {sections.map(([key, label]) => <div key={key}><label>{label}</label><select name={`permission_${key}`} defaultValue={role.permissions?.[key] ?? "none"} style={{ width: "100%" }}>{levels.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></div>)}
        </div>
        <button className="btn" type="submit" style={{ marginTop: 18 }}>Зберегти зміни</button>
      </form>
      <p className="muted" style={{ fontSize: 12 }}>Призначено учасникам: {assignedCount}. Для видалення спочатку зніми всі призначення.</p>
      <form action={deleteCustomRole} style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input type="hidden" name="role_id" value={role.id} />
        <input name="confirmation" required pattern="DELETE" placeholder="Введи DELETE для підтвердження" aria-label="Підтвердження видалення ролі" />
        <button className="btn secondary" type="submit" disabled={assignedCount > 0}>Видалити роль</button>
      </form>
    </section>;
    })}

    <section className="panel" style={{ marginTop: 24 }}>
      <h2>Призначення ролей учасникам</h2>
      <form action={assignCustomRole} style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <select name="user_id" required defaultValue="" style={{ flex: "1 1 220px" }}><option value="" disabled>Учасник</option>{members.map((m) => <option key={m.id} value={m.id}>{m.nickname} · {m.role}</option>)}</select>
        <select name="role_id" required defaultValue="" style={{ flex: "1 1 220px" }}><option value="" disabled>Користувацька роль</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <button className="btn" type="submit">Призначити</button>
      </form>
      <h3 style={{ marginTop: 20 }}>Поточні призначення</h3>
      {assignments.length === 0 && <p className="muted">Поки немає призначених користувацьких ролей.</p>}
      {assignments.map((a, index) => <div className="member-row" key={`${a.user_id}-${a.role_id}-${index}`} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ flex: "1 1 220px" }}><strong>{memberNames.get(a.user_id) ?? "Учасник"}</strong><span className="muted"> · {roleNames.get(a.role_id) ?? "Роль"}</span></span>
        <form action={unassignCustomRole}><input type="hidden" name="user_id" value={a.user_id} /><input type="hidden" name="role_id" value={a.role_id} /><button className="btn secondary" type="submit">Зняти роль</button></form>
      </div>)}
    </section>
  </section></main>;
}
