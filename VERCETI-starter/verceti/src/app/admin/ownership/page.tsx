import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  cancelOwnershipTransfer,
  requestOwnershipTransfer,
  respondOwnershipTransfer
} from "./actions";

type Transfer = {
  id: string;
  requester_id: string;
  target_user_id: string;
  requester_nickname: string | null;
  target_nickname: string | null;
  status: "pending" | "accepted" | "rejected" | "cancelled";
  created_at: string;
};

const statusText: Record<string, string> = {
  requested: "Запит на передачу надіслано. Власність зміниться лише після прийняття запрошення іншою людиною.",
  accepted: "Передачу прийнято. Новий власник отримав усі адміністративні права, попередній власник став Президентом.",
  rejected: "Запит відхилено. Поточний статус засновника не змінено.",
  cancelled: "Запит скасовано.",
  invalid: "Перевір вибраний обліковий запис і текст підтвердження.",
  confirm_required: "Для прийняття потрібно ввести точний текст підтвердження.",
  request_error: "Не вдалося створити запит. Можливо, вже є інша активна передача або обліковий запис недоступний.",
  response_error: "Не вдалося обробити запит. Перевір, чи він ще активний.",
  cancel_error: "Не вдалося скасувати запит.",
};

export default async function OwnershipTransferPage({
  searchParams
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) redirect("/login");

  const [{ data: allowed }, { data: role }, { data: rawTransfers }] = await Promise.all([
    supabase.rpc("radagov_ownership_transfer_access"),
    supabase.rpc("current_verceti_role"),
    supabase.rpc("radagov_list_my_ownership_transfers")
  ]);

  if (!allowed) redirect("/");
  const isFounder = role === "founder";
  const transfers = (Array.isArray(rawTransfers) ? rawTransfers : []) as Transfer[];
  const incoming = transfers.filter((item) => item.target_user_id === user.id && item.status === "pending");
  const outgoing = transfers.find((item) => item.requester_id === user.id && item.status === "pending");
  const params = await searchParams;

  let candidates: { id: string; nickname: string; role: string }[] = [];
  let candidatesError = false;
  if (isFounder && !outgoing) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, nickname, role, is_banned")
      .eq("is_banned", false)
      .neq("id", user.id)
      .neq("role", "founder")
      .order("nickname", { ascending: true })
      .limit(500);
    candidatesError = Boolean(error);
    candidates = (data ?? []).map((item) => ({
      id: item.id,
      nickname: item.nickname,
      role: String(item.role)
    }));
  }

  return (
    <main className="login-wrap workspace-wrap">
      <section className="login-card workspace-card" style={{ width: "100%", maxWidth: 900 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div className="brand" style={{ padding: 0 }}>RADA GOV<small>КЕРУВАННЯ ВЛАСНІСТЮ</small></div>
          <Link className="btn secondary" href="/">← На сайт</Link>
        </div>

        <h1 style={{ marginTop: 24 }}>Передача статусу засновника</h1>
        <p className="muted">
          Ця процедура передає новому власнику повний адміністративний контроль над RADA GOV: усі розділи адмінпанелі, керування ролями й учасниками, налаштування, документообіг та права головного адміністратора.
          Передача відбувається лише після того, як обрана людина увійде у свій акаунт і особисто прийме запрошення.
        </p>

        {params.status && statusText[params.status] && (
          <p className="page-note" role="status" style={{ marginTop: 16 }}>{statusText[params.status]}</p>
        )}

        {incoming.map((transfer) => (
          <section className="panel" key={transfer.id} style={{ marginTop: 20 }}>
            <h2>Запрошення стати засновником</h2>
            <p className="muted" style={{ marginTop: 8 }}>
              {transfer.requester_nickname ?? "Поточний засновник"} пропонує передати тобі повноваження засновника RADA GOV.
              Після прийняття твій статус стане «Засновник», а поточний засновник стане «Президентом» і втратить передані права повного адміністратора.
            </p>
            <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
              Запит створено: {new Date(transfer.created_at).toLocaleString("uk-UA")}
            </p>
            <form action={respondOwnershipTransfer} className="member-list" style={{ marginTop: 16, gap: 10 }}>
              <input type="hidden" name="transfer_id" value={transfer.id} />
              <label htmlFor={`ownership-confirm-${transfer.id}`}>Щоб прийняти, введи: ПРИЙМАЮ ВЛАСНІСТЬ</label>
              <input id={`ownership-confirm-${transfer.id}`} name="confirmation" placeholder="ПРИЙМАЮ ВЛАСНІСТЬ" autoComplete="off" />
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button className="btn" type="submit" name="decision" value="accept">Прийняти повноваження</button>
                <button className="btn secondary" type="submit" name="decision" value="reject">Відхилити запит</button>
              </div>
            </form>
          </section>
        ))}

        {isFounder && (
          <section className="panel" style={{ marginTop: 20 }}>
            <h2>Передати права іншій людині</h2>
            {outgoing ? (
              <>
                <p className="muted">Очікується відповідь від: <strong>{outgoing.target_nickname ?? "Обраного користувача"}</strong>.</p>
                <p className="muted" style={{ fontSize: 12 }}>Поки запит не прийнято, усі права залишаються у тебе.</p>
                <form action={cancelOwnershipTransfer}>
                  <input type="hidden" name="transfer_id" value={outgoing.id} />
                  <button className="btn secondary" type="submit">Скасувати запит</button>
                </form>
              </>
            ) : (
              <>
                <p className="muted">Обери зареєстрованого учасника порталу. Він отримає запрошення та має самостійно його прийняти.</p>
                {candidatesError ? (
                  <p className="page-note">Не вдалося завантажити список учасників.</p>
                ) : candidates.length === 0 ? (
                  <p className="muted">Немає доступних облікових записів для передачі.</p>
                ) : (
                  <form action={requestOwnershipTransfer} className="member-list" style={{ marginTop: 14, gap: 10 }}>
                    <label htmlFor="ownership-target">Новий власник порталу</label>
                    <select id="ownership-target" name="target_user_id" required defaultValue="">
                      <option value="" disabled>Обери людину</option>
                      {candidates.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.nickname} · {candidate.role}
                        </option>
                      ))}
                    </select>
                    <label htmlFor="ownership-request-confirm">
                      Для надсилання запрошення введи: ПЕРЕДАТИ ВЛАСНІСТЬ
                    </label>
                    <input id="ownership-request-confirm" name="confirmation" required autoComplete="off" placeholder="ПЕРЕДАТИ ВЛАСНІСТЬ" />
                    <button className="btn" type="submit">Надіслати запрошення</button>
                  </form>
                )}
              </>
            )}
          </section>
        )}

        <section className="panel" style={{ marginTop: 20 }}>
          <h2>Що саме передається</h2>
          <ul style={{ paddingLeft: 20, lineHeight: 1.8 }}>
            <li>Усі права адмінпанелі, включно з керуванням користувачами, ролями, налаштуваннями та документами.</li>
            <li>Права головного адміністратора й усі призначені адміністративні дозволи попереднього власника.</li>
            <li>Попередній засновник стає Президентом, зберігає обліковий запис, але втрачає права повного адміністратора, передані новому власнику.</li>
            <li>Запит можна скасувати до прийняття.</li>
            <li>Обидві зміни ролей записуються в історію.</li>
          </ul>
          <p className="page-note" style={{ marginTop: 12 }}>
            Важливо: ця дія не переносить автоматично домен, Vercel, GitHub, Supabase, пошту чи юридичні майнові права.
            Їх передають окремо через відповідні сервіси та документи.
          </p>
        </section>
      </section>
    </main>
  );
}
