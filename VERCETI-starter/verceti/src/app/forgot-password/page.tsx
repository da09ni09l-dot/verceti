import Link from "next/link";
import ForgotPasswordForm from "./forgot-password-form";

export default function ForgotPasswordPage() {
  return (
    <main className="login-wrap">
      <section className="login-card">
        <div className="brand" style={{ padding: 0 }}>
          ВЕРХОВНА РАДА УКРАЇНИ
          <small>UKRAINE GTA · ВІДНОВЛЕННЯ ДОСТУПУ</small>
        </div>
        <h1 style={{ fontSize: 26, marginTop: 28 }}>Відновлення пароля</h1>
        <p className="muted" style={{ fontSize: 12, lineHeight: 1.7 }}>
          Вкажи нікнейм. Якщо до акаунта прив’язана підтверджена email-адреса, ми надішлемо на неї захищене посилання.
        </p>
        <ForgotPasswordForm />
        <Link href="/login" className="btn secondary" style={{ width: "100%", marginTop: 12, textAlign: "center" }}>
          Повернутися до входу
        </Link>
      </section>
    </main>
  );
}
