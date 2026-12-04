"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const [ready, setReady] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setInvalid(!!error || !data.session);
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (password.length < 8 || password.length > 72) {
      setMessage("Пароль має містити від 8 до 72 символів.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("Паролі не збігаються.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setMessage("Не вдалося змінити пароль. Можливо, посилання вже недійсне — запроси нове.");
        return;
      }
      window.location.replace("/");
    } catch {
      setMessage("Сталася помилка. Спробуй відкрити посилання ще раз.");
    } finally {
      setLoading(false);
    }
  }

  if (searchParams.get("error")) {
    return <p role="alert" style={{ color: "#ff9aa7", fontSize: 12, lineHeight: 1.7 }}>
      Посилання для відновлення недійсне або застаріло. Повернись на сторінку відновлення та запроси нове.
    </p>;
  }

  if (!ready) return <p className="muted" style={{ fontSize: 12 }}>Перевіряємо посилання…</p>;
  if (invalid) {
    return <p role="alert" style={{ color: "#ff9aa7", fontSize: 12, lineHeight: 1.7 }}>
      Сесія відновлення не знайдена. Запроси нове посилання на сторінці відновлення пароля.
    </p>;
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 12, marginTop: 24 }}>
      <label htmlFor="new-password" style={{ fontSize: 11, color: "#b8b0c7" }}>Новий пароль</label>
      <input
        id="new-password"
        type="password"
        required
        minLength={8}
        maxLength={72}
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Не менше 8 символів"
      />
      <label htmlFor="confirm-password" style={{ fontSize: 11, color: "#b8b0c7" }}>Повтори новий пароль</label>
      <input
        id="confirm-password"
        type="password"
        required
        minLength={8}
        maxLength={72}
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        placeholder="Повтори пароль"
      />
      <button className="btn" type="submit" disabled={loading} style={{ width: "100%" }}>
        {loading ? "Зберігаємо…" : "Зберегти новий пароль"}
      </button>
      {message && <p role="alert" style={{ color: "#ff9aa7", fontSize: 12, lineHeight: 1.7 }}>{message}</p>}
    </form>
  );
}
