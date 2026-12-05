
"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function checkStaff(requiredLevel: "edit" | "manage" = "manage") {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data, error }, { data: customManage, error: customManageError }] = await Promise.all([
    supabase.rpc("current_verceti_role"),
    supabase.rpc("radagov_has_section_access", {
      p_section_key: "rules", p_required_level: requiredLevel
    })
  ]);
  if ((error || data !== "founder") && (customManageError || customManage !== true)) {
    throw new Error("Недостатньо прав для керування правилами.");
  }
  return supabase;
}

export async function createRule(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const content = String(formData.get("content") ?? "").trim();
  const position = Number(formData.get("position") ?? 0);

  if (!title || !content || !Number.isInteger(position) || position < 0) {
    redirect("/preview/rules?status=invalid");
  }

  const supabase = await checkStaff();

  const { error } = await supabase
    .from("community_rules")
    .insert({
      title,
      content,
      position,
    });

  if (error) {
    console.error("Create rule error:", error.message);
    redirect("/preview/rules?status=error");
  }

  revalidatePath("/preview/rules");
  redirect("/preview/rules?status=created");
}

export async function updateRule(formData: FormData) {
  const id = String(formData.get("id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const content = String(formData.get("content") ?? "").trim();
  const position = Number(formData.get("position") ?? 0);

  if (!id || !title || !content || !Number.isInteger(position) || position < 0) {
    redirect("/preview/rules?status=invalid");
  }

  const supabase = await checkStaff("edit");

  const { error } = await supabase
    .from("community_rules")
    .update({
      title,
      content,
      position,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    console.error("Update rule error:", error.message);
    redirect("/preview/rules?status=error");
  }

  revalidatePath("/preview/rules");
  redirect("/preview/rules?status=updated");
}

export async function deleteRule(formData: FormData) {
  const id = String(formData.get("id") ?? "").trim();

  if (!id) {
    redirect("/preview/rules?status=invalid");
  }

  const supabase = await checkStaff();

  const { error } = await supabase
    .from("community_rules")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("Delete rule error:", error.message);
    redirect("/preview/rules?status=error");
  }

  revalidatePath("/preview/rules");
  redirect("/preview/rules?status=deleted");
}
