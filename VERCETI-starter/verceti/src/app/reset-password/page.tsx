import Link from "next/link";
import { Suspense } from "react";
import ResetPasswordForm from "./reset-password-form";

export default function ResetPasswordPage() {
  return (
    <main className="login-wrap">
      <section className="login-card">
        <div className="brand" style={{ padding: 0 }}>
          ВЕРХОВНА РАДА УКРАЇНИ
          <small>UKRAINE GTA · НОВИЙ ПАРОЛЬ</small>
        </div>
        <h1 style={{ fontSize: 26, marginTop: 28 }}>Створи новий пароль</h1>
        <p className="muted" style={{ fontSize: 12, lineHeight: 1.7 }}>
          Введи новий пароль для свого облікового запису. Мінімальна довжина — 8 символів.
        </p>
        <Suspense fallback={<p className="muted">Завантаження…</p>}>
          <ResetPasswordForm />
        </Suspense>
        <Link href="/login" className="btn secondary" style={{ width: "100%", marginTop: 12, textAlign: "center" }}>
          Повернутися до входу
        </Link>
      </section>
    </main>
  );
}
