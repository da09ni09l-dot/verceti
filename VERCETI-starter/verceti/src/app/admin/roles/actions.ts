"use server";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

async function manager() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  const { data: allowed } = await supabase.rpc("radagov_can_manage_roles");
  if (!allowed) redirect("/");
  return supabase;
}
export async function saveRole(formData: FormData) {
  const supabase = await manager();
  const roleId = String(formData.get("role_id") || "").trim() || null;
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const level = String(formData.get("documents") || "none");
  if (name.length < 2 || name.length > 48 || description.length > 240 || !["none","view","edit","manage"].includes(level)) redirect("/admin/roles?error=validation");
  const { error } = await supabase.rpc("radagov_save_custom_role", { p_role_id: roleId, p_name: name, p_description: description, p_permissions: { documents: level } });
  if (error) redirect("/admin/roles?error=save");
  revalidatePath("/admin/roles"); redirect("/admin/roles?saved=1");
}
export async function deleteRole(formData: FormData) {
  const supabase = await manager();
  const id = String(formData.get("role_id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || formData.get("confirmation") !== "DELETE") redirect("/admin/roles?error=validation");
  const { error } = await supabase.rpc("radagov_delete_custom_role", { p_role_id: id });
  if (error) redirect(error.message.includes("role_has_assignments") ? "/admin/roles?error=role_in_use" : "/admin/roles?error=delete");
  revalidatePath("/admin/roles"); redirect("/admin/roles?deleted=1");
}
export async function assignRole(formData: FormData) {
  const supabase = await manager();
  const userId = String(formData.get("user_id") || ""), roleId = String(formData.get("role_id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^[0-9a-f-]{36}$/i.test(roleId)) redirect("/admin/roles?error=validation");
  const { error } = await supabase.rpc("radagov_assign_custom_role", { p_user_id: userId, p_role_id: roleId });
  if (error) redirect("/admin/roles?error=assign");
  revalidatePath("/admin/roles"); redirect("/admin/roles?assigned=1");
}
export async function unassignRole(formData: FormData) {
  const supabase = await manager();
  const userId = String(formData.get("user_id") || ""), roleId = String(formData.get("role_id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^[0-9a-f-]{36}$/i.test(roleId)) redirect("/admin/roles?error=validation");
  const { error } = await supabase.rpc("radagov_unassign_custom_role", { p_user_id: userId, p_role_id: roleId });
  if (error) redirect("/admin/roles?error=assign");
  revalidatePath("/admin/roles"); redirect("/admin/roles?unassigned=1");
}
export async function setMainAdmin(formData: FormData) {
  const supabase = await manager();
  const userId = String(formData.get("user_id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) redirect("/admin/roles?error=validation");
  const { error } = await supabase.rpc("radagov_set_main_admin", { p_user_id: userId });
  if (error) redirect("/admin/roles?error=main_admin");
  revalidatePath("/admin/roles"); redirect("/admin/roles?main_admin_updated=1");
}
