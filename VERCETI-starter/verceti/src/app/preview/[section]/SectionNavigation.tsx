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

export default async function SectionNavigation({ section }: { section: string }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let canSeeMainMenu = false, pendingApplications = 0, isStaff = false, isRoleManager = false, canViewApplicationDatabase = false, canAccessOwnership = false;
  let activeRole = "";
  if (user) {
    const [{ data: staffStatus }, { data: canManageRoles, error: roleManagerError }, { data: role }] = await Promise.all([
      supabase.rpc("is_verceti_staff"), supabase.rpc("radagov_can_manage_roles"), supabase.rpc("current_verceti_role")
    ]);
    activeRole = String(role ?? "");
    const { data: ownershipAccess } = await supabase.rpc("radagov_ownership_transfer_access");
    canAccessOwnership = ownershipAccess === true;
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
      <div className="radagov-global-brand"><svg className="radagov-global-trident" viewBox="0 0 100 112" aria-label="Тризуб"><path d="M50 5 C44 17 43 27 46 38 L46 48 C37 39 27 29 22 17 C19 39 27 54 42 62 L42 91 L32 91 L32 101 L68 101 L68 91 L58 91 L58 62 C73 54 81 39 78 17 C73 29 63 39 54 48 L54 38 C57 27 56 17 50 5 Z M50 53 L50 91 M42 70 L31 61 M58 70 L69 61" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/></svg><span><b>ВЕРХОВНА РАДА УКРАЇНИ</b><small>Єдина державна система</small></span></div>
      <nav className="radagov-global-links" aria-label="Головна навігація">
        {mainLinks.map(([href, icon, label]) => <Link key={href} className={(section === href || (href === "overview" && section === "overview")) ? "active" : undefined} href={href === "overview" ? "/" : `/preview/${href}`}><span aria-hidden="true">{icon}</span>{label}</Link>)}
      </nav>
      <div className="radagov-global-account">{user && <><span className="radagov-global-user-icon">●</span><span><b>{user.user_metadata?.nickname ?? user.email?.split("@")[0] ?? "Користувач"}</b><small>{activeRole === "leader" ? "Президент" : activeRole === "founder" ? "Адміністрація" : "Учасник порталу"}</small></span></>}</div>
      <div className="radagov-global-quick">
        {canSeeMainMenu ? <Link className="btn" href="/">⌂ Головне меню</Link> : <Link className="btn" href="/preview/forms">▤ Моя анкета</Link>}
        {user && isRoleManager && <Link className="btn secondary" href="/admin/roles">⚙ Керування ролями</Link>}
        {user && canAccessOwnership && <Link className="btn secondary" href="/admin/ownership">♛ Передача власності</Link>}
        {isStaff && <Link className="btn" href="/preview/forms?view=pending">▤ Анкети на підтвердження{pendingApplications > 0 ? ` (${pendingApplications})` : ""}</Link>}
        {isStaff && canViewApplicationDatabase && <Link className="btn" href="/preview/forms?view=database">▧ База анкет</Link>}
        {user && <NewsBell userId={user.id} />}
      </div>
    </div>
  );
}
