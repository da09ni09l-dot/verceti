import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import NewsBell from "../../NewsBell";

const mainLinks = [
  ["overview", "⌂", "Головна"],
  ["documents", "▣", "Документообіг"],
  ["events", "▦", "Засідання"],
  ["members", "♙", "Структура"],
  ["news", "▤", "Портал ВРУ"],
  ["settings", "⚙", "Кабінет"]
] as const;

export default async function SectionNavigation() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let canSeeMainMenu = false, pendingApplications = 0, isStaff = false, isRoleManager = false, canViewApplicationDatabase = false;
  let activeRole = "";
  if (user) {
    const [{ data: staffStatus }, { data: canManageRoles, error: roleManagerError }, { data: role }] = await Promise.all([
      supabase.rpc("is_verceti_staff"), supabase.rpc("radagov_can_manage_roles"), supabase.rpc("current_verceti_role")
    ]);
    activeRole = String(role ?? "");
    isRoleManager = !roleManagerError && canManageRoles === true;
    if (isRoleManager) canSeeMainMenu = true;
    if (staffStatus === true) {
      canSeeMainMenu = true; isStaff = true;
      canViewApplicationDatabase = activeRole === "founder" || activeRole === "leader";
      const { count } = await supabase.from("applications").select("id", { count: "exact", head: true }).eq("status", "pending");
      pendingApplications = count ?? 0;
    } else {
      const { data: applications } = await supabase.from("applications").select("status").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1);
      canSeeMainMenu = canSeeMainMenu || applications?.[0]?.status === "approved";
    }
  }
  return (
    <div className="radagov-global-navigation">
      <div className="radagov-global-brand"><span className="radagov-global-trident">♆</span><span><b>ВЕРХОВНА РАДА УКРАЇНИ</b><small>Єдина державна система</small></span></div>
      <nav className="radagov-global-links" aria-label="Головна навігація">
        {mainLinks.map(([href, icon, label]) => <Link key={href} className={href === "overview" ? "" : undefined} href={href === "overview" ? "/" : `/preview/${href}`}><span>{icon}</span>{label}</Link>)}
      </nav>
      <div className="radagov-global-account">{user && <><span className="radagov-global-user-icon">●</span><span><b>{user.user_metadata?.nickname ?? user.email?.split("@")[0] ?? "Користувач"}</b><small>{activeRole === "leader" ? "Президент" : activeRole === "founder" ? "Адміністрація" : "Учасник порталу"}</small></span></>}</div>
      <div className="radagov-global-quick">
        {canSeeMainMenu ? <Link className="btn" href="/">⌂ Головне меню</Link> : <Link className="btn" href="/preview/forms">▤ Моя анкета</Link>}
        {user && isRoleManager && <Link className="btn secondary" href="/admin/roles">⚙ Керування ролями</Link>}
        {isStaff && <Link className="btn" href="/preview/forms?view=pending">▤ Анкети на підтвердження{pendingApplications > 0 ? ` (${pendingApplications})` : ""}</Link>}
        {isStaff && canViewApplicationDatabase && <Link className="btn" href="/preview/forms?view=database">▧ База анкет</Link>}
        {user && <NewsBell userId={user.id} />}
      </div>
    </div>
  );
}
