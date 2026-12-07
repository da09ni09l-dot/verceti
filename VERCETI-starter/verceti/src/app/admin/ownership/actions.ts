"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireFounder() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  const { data: role, error: roleError } = await supabase.rpc("current_verceti_role");
  if (roleError || role !== "founder") redirect("/");
  return { supabase, user };
}

export async function requestOwnershipTransfer(formData: FormData) {
  const targetId = String(formData.get("target_user_id") ?? "").trim();
  const confirmation = String(formData.get("confirmation") ?? "").trim();
  if (!uuidPattern.test(targetId) || confirmation !== "ПЕРЕДАТИ ВЛАСНІСТЬ") {
    redirect("/admin/ownership?status=invalid");
  }

  const { supabase } = await requireFounder();
  const { error } = await supabase.rpc("radagov_create_ownership_transfer", {
    p_target_user_id: targetId
  });
  if (error) {
    console.error("Create RADA GOV ownership transfer:", error.message);
    redirect("/admin/ownership?status=request_error");
  }

  revalidatePath("/admin/ownership");
  revalidatePath("/");
  redirect("/admin/ownership?status=requested");
}

export async function respondOwnershipTransfer(formData: FormData) {
  const transferId = String(formData.get("transfer_id") ?? "").trim();
  const decision = String(formData.get("decision") ?? "").trim();
  const confirmation = String(formData.get("confirmation") ?? "").trim();
  if (!uuidPattern.test(transferId) || !["accept", "reject"].includes(decision)) {
    redirect("/admin/ownership?status=invalid");
  }
  if (decision === "accept" && confirmation !== "ПРИЙМАЮ ВЛАСНІСТЬ") {
    redirect("/admin/ownership?status=confirm_required");
  }

  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) redirect("/login");

  const { error } = await supabase.rpc("radagov_respond_ownership_transfer", {
    p_transfer_id: transferId,
    p_accept: decision === "accept"
  });
  if (error) {
    console.error("Respond to RADA GOV ownership transfer:", error.message);
    redirect("/admin/ownership?status=response_error");
  }

  revalidatePath("/admin/ownership");
  revalidatePath("/");
  redirect(decision === "accept"
    ? "/admin/ownership?status=accepted"
    : "/admin/ownership?status=rejected");
}

export async function cancelOwnershipTransfer(formData: FormData) {
  const transferId = String(formData.get("transfer_id") ?? "").trim();
  if (!uuidPattern.test(transferId)) redirect("/admin/ownership?status=invalid");

  const { supabase } = await requireFounder();
  const { error } = await supabase.rpc("radagov_cancel_ownership_transfer", {
    p_transfer_id: transferId
  });
  if (error) {
    console.error("Cancel RADA GOV ownership transfer:", error.message);
    redirect("/admin/ownership?status=cancel_error");
  }

  revalidatePath("/admin/ownership");
  redirect("/admin/ownership?status=cancelled");
}
