import Link from "next/link";
import LoginForm from "./login-form";

export default function LoginPage() {
  return (
    <main className="login-wrap">
      <section className="login-card">
        <div className="brand" style={{ padding: 0 }}>
          ВЕРХОВНА РАДА УКРАЇНИ
          <small>UKRAINE GTA · ДЕРЖАВНИЙ ПОРТАЛ</small>
        </div>

        <h1 style={{ fontSize: 27, marginTop: 28 }}>
          Державний портал UKRAINE GTA
        </h1>

        <p className="muted" style={{ fontSize: 12, lineHeight: 1.7 }}>
          Увійди до свого облікового запису або зареєструйся, щоб подати анкету на отримання доступу. Email не потрібен.
        </p>

        <LoginForm />
        <p className="muted" style={{ fontSize: 11, lineHeight: 1.6, marginTop: 16 }}>
          Реєстрація не надає автоматичного доступу. Після заповнення анкети заяву перевіряє відповідальна особа. Забув пароль? <Link href="/forgot-password" style={{ textDecoration: "underline" }}>Відновити пароль</Link> або <Link href="/support" style={{ textDecoration: "underline" }}>звернися до адміністрації</Link>.
        </p>
      </section>
    </main>
  );
}
