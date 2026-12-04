"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

const sections = ["overview", "accounts", "members", "news", "support", "chat", "voice", "streams", "music", "media", "products", "workshop", "forms", "activity", "events", "stats", "notifications", "vacation", "rules", "tests", "rewards", "settings"] as const;
const levels = ["none", "view", "edit", "manage"] as const;

async function requireRoleManager() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  const { data: allowed } = await supabase.rpc("radagov_can_manage_roles");
  if (!allowed) redirect("/");
  return { supabase, user };
}

export async function saveCustomRole(formData: FormData) {
  const { supabase } = await requireRoleManager();
  const roleId = String(formData.get("role_id") ?? "").trim() || null;
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (name.length < 2 || name.length > 48 || description.length > 240) redirect("/admin/roles?error=validation");
  const permissions: Record<string, string> = {};
  for (const section of sections) {
    const level = String(formData.get(`permission_${section}`) ?? "none");
    if (!levels.includes(level as (typeof levels)[number])) redirect("/admin/roles?error=validation");
    permissions[section] = level;
  }
  const { error } = await supabase.rpc("radagov_save_custom_role", {
    p_role_id: roleId, p_name: name, p_description: description, p_permissions: permissions,
  });
  if (error) {
    console.error("Save RADAGOV custom role:", error.message);
    redirect("/admin/roles?error=save");
  }
  revalidatePath("/admin/roles");
  redirect("/admin/roles?saved=1");
}

export async function deleteCustomRole(formData: FormData) {
  const { supabase } = await requireRoleManager();
  const roleId = String(formData.get("role_id") ?? "").trim();
  const confirmation = String(formData.get("confirmation") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(roleId) || confirmation !== "DELETE") redirect("/admin/roles?error=validation");
  const { error } = await supabase.rpc("radagov_delete_custom_role", { p_role_id: roleId });
  if (error) {
    console.error("Delete RADAGOV custom role:", error.message);
    redirect(error.message.includes("role_has_assignments") ? "/admin/roles?error=role_in_use" : "/admin/roles?error=delete");
  }
  revalidatePath("/admin/roles");
  redirect("/admin/roles?deleted=1");
}

export async function assignCustomRole(formData: FormData) {
  const { supabase } = await requireRoleManager();
  const userId = String(formData.get("user_id") ?? "").trim();
  const roleId = String(formData.get("role_id") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^[0-9a-f-]{36}$/i.test(roleId)) redirect("/admin/roles?error=validation");
  const { error } = await supabase.rpc("radagov_assign_custom_role", { p_user_id: userId, p_role_id: roleId });
  if (error) {
    console.error("Assign RADAGOV custom role:", error.message);
    redirect("/admin/roles?error=assign");
  }
  revalidatePath("/admin/roles");
  redirect("/admin/roles?assigned=1");
}

export async function unassignCustomRole(formData: FormData) {
  const { supabase } = await requireRoleManager();
  const userId = String(formData.get("user_id") ?? "").trim();
  const roleId = String(formData.get("role_id") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^[0-9a-f-]{36}$/i.test(roleId)) redirect("/admin/roles?error=validation");
  const { error } = await supabase.rpc("radagov_unassign_custom_role", { p_user_id: userId, p_role_id: roleId });
  if (error) {
    console.error("Unassign RADAGOV custom role:", error.message);
    redirect("/admin/roles?error=assign");
  }
  revalidatePath("/admin/roles");
  redirect("/admin/roles?unassigned=1");
}

export async function setMainAdministrator(formData: FormData) {
  const { supabase } = await requireRoleManager();
  const { data: role } = await supabase.rpc("current_verceti_role");
  if (role !== "founder") redirect("/");
  const userId = String(formData.get("user_id") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(userId)) redirect("/admin/roles?error=validation");
  const { error } = await supabase.rpc("radagov_set_main_admin", { p_user_id: userId });
  if (error) {
    console.error("Set RADAGOV main administrator:", error.message);
    redirect("/admin/roles?error=main_admin");
  }
  revalidatePath("/admin/roles");
  redirect("/admin/roles?main_admin_updated=1");
}
