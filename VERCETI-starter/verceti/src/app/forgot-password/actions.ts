"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function escapeLikePattern(value: string) {
  return value.replace(/[\\%_]/g, (character) => "\\" + character);
}

export async function requestPasswordRecovery(formData: FormData) {
  const nickname = String(formData.get("nickname") ?? "").trim().replace(/\\s+/g, " ");

  if (!nickname || nickname.length > 50) {
    return { success: true, message: "Якщо для цього нікнейму є підтверджена email-адреса, на неї надійде лист із посиланням для відновлення." };
  }

  try {
    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("profiles")
      .select("id")
      .ilike("nickname", escapeLikePattern(nickname))
      .maybeSingle();

    if (profile?.id) {
      const { data } = await admin.auth.admin.getUserById(profile.id);
      const email = data.user?.email;

      // Internal placeholder addresses are not deliverable. Do not reveal
      // whether an account exists; only send recovery to a real email address.
      if (email && !email.endsWith(".accounts.verceti.invalid") && !email.endsWith("@accounts.verceti.invalid")) {
        const supabase = await createClient();
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: "https://radagov.vercel.app/auth/callback?next=/reset-password",
        });
        if (error) console.error("Password recovery request failed:", error.message);
      }
    }
  } catch (error) {
    console.error("Password recovery server error:", error);
  }

  return {
    success: true,
    message: "Якщо для цього нікнейму є підтверджена email-адреса, на неї надійде лист із посиланням для відновлення.",
  };
}
