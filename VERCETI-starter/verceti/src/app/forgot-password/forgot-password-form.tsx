"use client";

import { useState } from "react";
import { requestPasswordRecovery } from "./actions";

export default function ForgotPasswordForm() {
  const [nickname, setNickname] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      const formData = new FormData();
      formData.set("nickname", nickname);
      const result = await requestPasswordRecovery(formData);
      setMessage(result.message);
    } catch {
      setMessage("Не вдалося обробити запит. Спробуй ще раз пізніше.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 12, marginTop: 24 }}>
      <label htmlFor="recovery-nickname" style={{ fontSize: 11, color: "#b8b0c7" }}>Нікнейм акаунта</label>
      <input
        id="recovery-nickname"
        required
        maxLength={50}
        autoComplete="username"
        value={nickname}
        onChange={(event) => setNickname(event.target.value)}
        placeholder="Введи свій нікнейм"
      />
      <button className="btn" type="submit" disabled={loading} style={{ width: "100%" }}>
        {loading ? "Надсилаємо..." : "Надіслати посилання"}
      </button>
      {message && <p role="status" className="muted" style={{ fontSize: 12, lineHeight: 1.7 }}>{message}</p>}
    </form>
  );
}
