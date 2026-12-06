"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Template = { id: string; title: string; category: string; description: string; body_template: string };
type DocumentRow = {
  id: string; document_number: number; template_id: string | null; title: string; category: string;
  content: string; created_by: string; status: "draft" | "pending_approval" | "approved" | "rejected";
  created_at: string; submitted_at: string | null; approved_at: string | null;
  rejection_reason: string | null;
};
type SignatureRow = { document_id: string; signer_id: string; signature_snapshot: string; stamp_snapshot: string; signed_at: string };

const statusLabels: Record<DocumentRow["status"], string> = {
  draft: "Чернетка", pending_approval: "На погодженні", approved: "Погоджено", rejected: "Відхилено"
};


function TryzubMark({ size = 58 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 100 112" aria-label="Декоративний тризуб" role="img" style={{ display: "block" }}>
    <path d="M50 5 C44 17 43 27 46 38 L46 48 C37 39 27 29 22 17 C19 39 27 54 42 62 L42 91 L32 91 L32 101 L68 101 L68 91 L58 91 L58 62 C73 54 81 39 78 17 C73 29 63 39 54 48 L54 38 C57 27 56 17 50 5 Z" fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M50 53 L50 91 M42 70 L31 61 M58 70 L69 61" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
  </svg>;
}

function RadagovSeal({ institution, position }: { institution: string; position: string }) {
  const sealId = useId().replace(/:/g, "");
  const topPathId = `radagov-seal-top-${sealId}`;
  const bottomPathId = `radagov-seal-bottom-${sealId}`;
  return <div className="document-seal" aria-label="Внутрішня печатка UKRAINE GTA">
    <svg viewBox="0 0 200 200" className="document-seal-art" role="img" aria-label="Кругла синя печатка з тризубом">
      <defs><path id={topPathId} d="M 25,100 A 75,75 0 0,1 175,100"/><path id={bottomPathId} d="M 175,108 A 75,75 0 0,1 25,108"/></defs>
      <circle cx="100" cy="100" r="94"/><circle cx="100" cy="100" r="86"/><circle cx="100" cy="100" r="59"/>
      <text className="seal-ring-text"><textPath href={`#${topPathId}`} startOffset="50%" textAnchor="middle">UKRAINE GTA</textPath></text>
      <text className="seal-ring-small"><textPath href={`#${bottomPathId}`} startOffset="50%" textAnchor="middle">ВНУТРІШНЯ ПЕЧАТКА · RADAGOV</textPath></text>
      <g transform="translate(68 55) scale(.32)" className="seal-trident"><path d="M100 5 C82 42 88 70 92 95 L92 125 C64 97 35 67 20 36 C10 91 38 132 78 153 L78 258 L48 258 L48 285 L152 285 L152 258 L122 258 L122 153 C162 132 190 91 180 36 C165 67 136 97 108 125 L108 95 C112 70 118 42 100 5 Z"/><path d="M100 150 L100 258 M78 177 L45 151 M122 177 L155 151"/></g>
      <text x="100" y="163" className="seal-center-label">{(institution.trim() || "RADAGOV").slice(0, 18)}</text>
    </svg>
    <span className="seal-position">{position || "ПОСАДА"}</span>
    <span className="seal-game-mark">ІГРОВИЙ ДОКУМЕНТ</span>
  </div>;
}

function DocumentLetterhead() {
  return <div className="document-letterhead">
    <TryzubMark size={54}/>
    <div className="document-letterhead-title">Адміністрація Верховної Ради України</div>
    <div className="document-letterhead-rule"><span>✦</span></div>
    <div className="document-letterhead-note">UKRAINE GTA · ВНУТРІШНІЙ РОЛЬОВИЙ ДОКУМЕНТ</div>
  </div>;
}

export default function DocumentsOffice({ userId, canEdit, canReview, canDelete }: { userId: string; canEdit: boolean; canReview: boolean; canDelete: boolean }) {
  const supabase = useMemo(() => createClient(), []);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [signatures, setSignatures] = useState<SignatureRow[]>([]);
  const [signatureText, setSignatureText] = useState("");
  const [positionText, setPositionText] = useState("");
  const [institutionText, setInstitutionText] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Службові документи");
  const [content, setContent] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [templateResult, documentResult, signatureResult, profileResult] = await Promise.all([
      supabase.from("radagov_document_templates").select("id,title,category,description,body_template").eq("is_active", true).order("sort_order"),
      supabase.from("radagov_documents").select("id,document_number,template_id,title,category,content,created_by,status,created_at,submitted_at,approved_at,rejection_reason").order("created_at", { ascending: false }).limit(100),
      supabase.from("radagov_document_signatures").select("document_id,signer_id,signature_snapshot,stamp_snapshot,signed_at"),
      supabase.from("radagov_document_signature_profiles").select("signature_text,stamp_text").eq("user_id", userId).maybeSingle()
    ]);
    if (templateResult.error || documentResult.error) {
      setError("Не вдалося завантажити документи. Перевір права доступу до розділу.");
      return;
    }
    setTemplates((templateResult.data ?? []) as Template[]);
    setDocuments((documentResult.data ?? []) as DocumentRow[]);
    setSignatures((signatureResult.data ?? []) as SignatureRow[]);
    setSignatureText(profileResult.data?.signature_text ?? "");
    const stampParts = (profileResult.data?.stamp_text ?? "").split("\n");
    setPositionText(stampParts[0] ?? "");
    setInstitutionText(stampParts.slice(1).join("\n"));
  }, [supabase, userId]);

  useEffect(() => { void load(); }, [load]);

  const selected = documents.find((item) => item.id === selectedId) ?? null;
  const selectedSignatures = signatures.filter((item) => item.document_id === selected?.id);
  const ownSignature = selectedSignatures.find((item) => item.signer_id === userId);
  const pending = documents.filter((item) => item.status === "pending_approval");
  const resetEditor = () => { setSelectedId(""); setTitle(""); setContent(""); setTemplateId(""); setCategory("Службові документи"); };

  function chooseTemplate(id: string) {
    setTemplateId(id);
    const template = templates.find((item) => item.id === id);
    if (template) { setTitle(template.title); setCategory(template.category); setContent(template.body_template); }
  }

  async function saveSignature() {
    setBusy(true); setError(""); setMessage("");
    const { error: saveError } = await supabase.from("radagov_document_signature_profiles").upsert({
      user_id: userId, signature_text: signatureText.trim(), stamp_text: [positionText.trim(), institutionText.trim()].filter(Boolean).join("\n"), updated_at: new Date().toISOString()
    });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else setMessage("Особистий підпис і печатку збережено.");
  }

  async function saveDocument() {
    if (title.trim().length < 3 || content.trim().length < 3) { setError("Заповни назву та текст документа."); return; }
    setBusy(true); setError(""); setMessage("");
    const payload = { template_id: templateId || null, title: title.trim(), category, content: content.trim(), created_by: userId };
    const result = selected?.status === "draft"
      ? await supabase.from("radagov_documents").update({ ...payload, updated_at: new Date().toISOString() }).eq("id", selected.id).select("id").single()
      : await supabase.from("radagov_documents").insert(payload).select("id").single();
    setBusy(false);
    if (result.error) { setError(result.error.message); return; }
    setSelectedId(result.data.id);
    setMessage("Чернетку збережено.");
    await load();
  }

  async function signDocument() {
    if (!selected) return;
    setBusy(true); setError(""); setMessage("");
    const { data, error: signError } = await supabase.rpc("radagov_sign_document", { p_document_id: selected.id });
    setBusy(false);
    if (signError) setError(signError.message);
    else { setMessage("Ваш підпис і печатку додано до документа."); await load(); }
  }

  async function submitDocument() {
    if (!selected) return;
    setBusy(true); setError(""); setMessage("");
    const { error: submitError } = await supabase.rpc("radagov_submit_document", { p_document_id: selected.id });
    setBusy(false);
    if (submitError) setError(submitError.message);
    else { setMessage("Документ передано на електронне погодження."); await load(); }
  }

  async function deleteDocument() {
    if (!selected || !canDelete) return;
    const confirmed = window.confirm(`Видалити документ «${selected.title}» № ${selected.document_number}? Цю дію неможливо скасувати.`);
    if (!confirmed) return;
    setBusy(true); setError(""); setMessage("");
    const { error: deleteError } = await supabase.rpc("radagov_delete_document", { p_document_id: selected.id });
    setBusy(false);
    if (deleteError) { setError(deleteError.message); return; }
    setSelectedId(""); setTitle(""); setContent(""); setTemplateId("");
    setMessage("Документ видалено.");
    await load();
  }

  async function reviewDocument(decision: "approved" | "rejected") {
    if (!selected) return;
    if (decision === "rejected" && !reviewNote.trim()) { setError("Для відхилення вкажи причину."); return; }
    setBusy(true); setError(""); setMessage("");
    const { error: reviewError } = await supabase.rpc("radagov_review_document", {
      p_document_id: selected.id, p_decision: decision, p_note: reviewNote.trim()
    });
    setBusy(false);
    if (reviewError) setError(reviewError.message);
    else { setMessage(decision === "approved" ? "Документ погоджено." : "Документ відхилено."); setReviewNote(""); await load(); }
  }

  return <div style={{ marginTop: 22 }}>
    <div className="panel">
      <h2 style={{ marginTop: 0 }}>Особистий електронний підпис і печатка</h2>
      <p className="muted">Ці реквізити зберігаються у твоєму обліковому записі. Під час підписання до документа додається незмінний знімок підпису та печатки.</p>
      <label>ПІБ для підпису</label>
      <input value={signatureText} onChange={(event) => setSignatureText(event.target.value)} maxLength={100} placeholder="Наприклад: Іван Петренко" disabled={!canEdit} />
      <label style={{ display: "block", marginTop: 12 }}>Посада</label>
      <input value={positionText} onChange={(event) => setPositionText(event.target.value)} maxLength={100} placeholder="Наприклад: Міністр" disabled={!canEdit} />
      <label style={{ display: "block", marginTop: 12 }}>Установа / підрозділ</label>
      <input value={institutionText} onChange={(event) => setInstitutionText(event.target.value)} maxLength={120} placeholder="Наприклад: Міністерство внутрішніх справ" disabled={!canEdit} />
      <p className="muted" style={{ fontSize: 11 }}>Внутрішній реквізит порталу для рольової гри — не державна печатка та не КЕП.</p>
      <div className="document-signature-preview"><div className="document-preview-signature">{signatureText.trim() || "Ваш підпис"}</div><RadagovSeal institution={institutionText.trim()} position={positionText.trim()}/></div>
      {canEdit && <button className="btn" type="button" onClick={() => void saveSignature()} disabled={busy || signatureText.trim().length < 2} style={{ marginTop: 12 }}>Зберегти реквізити</button>}
    </div>

    {canEdit && <div className="panel" style={{ marginTop: 16 }}>
      <h2 style={{ marginTop: 0 }}>Створити документ</h2>
      <label>Шаблон документа</label>
      <select value={templateId} onChange={(event) => chooseTemplate(event.target.value)}>
        <option value="">Порожній документ</option>
        {templates.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.category}</option>)}
      </select>
      {templateId && <p className="muted" style={{ fontSize: 12 }}>{templates.find((item) => item.id === templateId)?.description}</p>}
      <label style={{ display: "block", marginTop: 12 }}>Назва документа</label>
      <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="Назва документа" />
      <label style={{ display: "block", marginTop: 12 }}>Текст документа</label>
      <textarea value={content} onChange={(event) => setContent(event.target.value)} rows={11} maxLength={30000} placeholder="Введи текст документа..." style={{ width: "100%", resize: "vertical" }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <button className="btn" type="button" onClick={() => void saveDocument()} disabled={busy}>Зберегти чернетку</button>
        <button className="btn secondary" type="button" onClick={resetEditor}>Новий документ</button>
      </div>
    </div>}

    {message && <p style={{ color: "#8ee6a5", marginTop: 14 }}>{message}</p>}
    {error && <p style={{ color: "#ff8f9f", marginTop: 14 }}>{error}</p>}

    <h2 style={{ marginTop: 26 }}>Реєстр документів</h2>
    {canReview && <p className="muted">Документів очікують погодження: {pending.length}</p>}
    {documents.length === 0 ? <div className="panel"><p className="muted">Документів поки немає. Створи перший документ із шаблону.</p></div> :
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 12 }}>
        {documents.map((item) => <button key={item.id} type="button" className="panel" onClick={() => { setSelectedId(item.id); setTitle(item.title); setContent(item.content); setTemplateId(item.template_id ?? ""); setCategory(item.category); }} style={{ textAlign: "left", color: "inherit", cursor: "pointer", border: selectedId === item.id ? "1px solid #b68cff" : undefined }}>
          <strong>№ {item.document_number} · {item.title}</strong>
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{item.category} · {new Date(item.created_at).toLocaleDateString("uk-UA")}</div>
          <div style={{ marginTop: 10 }}><span className="role">{statusLabels[item.status]}</span></div>
        </button>)}
      </div>
    }

    {selected && <section className="panel document-print-root" style={{ marginTop: 18 }}>
      <div className="document-no-print" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div><div className="eyebrow">ВНУТРІШНІЙ ДОКУМЕНТ № {selected.document_number}</div><h2 style={{ marginTop: 8 }}>{selected.title}</h2><p className="muted">{statusLabels[selected.status]}</p></div>
        <button className="btn secondary document-no-print" type="button" onClick={() => window.print()}>Зберегти як PDF (A4)</button>
        {canDelete && <button className="btn secondary" type="button" onClick={() => void deleteDocument()} disabled={busy} style={{ background: "#8f303f", borderColor: "#b94b5c" }}>Видалити документ</button>}
      </div>
      {canEdit && selected.created_by === userId && selected.status === "draft" ? <div className="document-no-print">
        <label>Назва</label><input value={title} onChange={(event) => setTitle(event.target.value)} />
        <label style={{ display: "block", marginTop: 10 }}>Текст</label><textarea value={content} onChange={(event) => setContent(event.target.value)} rows={12} style={{ width: "100%" }} />
        <button className="btn" type="button" onClick={() => void saveDocument()} disabled={busy} style={{ marginTop: 10 }}>Зберегти зміни</button>
      </div> : null}
      <div className="document-print-heading"><DocumentLetterhead/><div className="document-print-kicker">RADAGOV · ВНУТРІШНІЙ ДОКУМЕНТ</div><h1>{selected.title}</h1><div className="document-print-meta">№ {selected.document_number} · {new Date(selected.created_at).toLocaleDateString("uk-UA")}</div></div>
      <div className="document-print-content">{selected.content}</div>
      <div className="document-print-signatures">
        <strong>Підпис та внутрішня печатка</strong>
        {selectedSignatures.length === 0 ? <p className="muted">Документ ще не підписаний.</p> : <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 12 }}>
          {selectedSignatures.map((item) => <div key={item.signer_id} style={{ minWidth: 190 }}>
            <div className="document-preview-signature">{item.signature_snapshot}</div>{item.stamp_snapshot && <RadagovSeal institution={item.stamp_snapshot.split("\n").slice(1).join(" ").trim() || "RADAGOV"} position={item.stamp_snapshot.split("\n")[0]?.trim() || "ПОСАДА"}/>}
            <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>{new Date(item.signed_at).toLocaleString("uk-UA")}</div>
          </div>)}
        </div>}
      </div>
      {canEdit && ["draft","pending_approval"].includes(selected.status) && !ownSignature && <button className="btn" type="button" onClick={() => void signDocument()} disabled={busy || signatureText.trim().length < 2} style={{ marginTop: 16 }}>Підписати документ і поставити печатку</button>}
      {canEdit && selected.created_by === userId && selected.status === "draft" && ownSignature && <button className="btn" type="button" onClick={() => void submitDocument()} disabled={busy} style={{ marginTop: 16 }}>Надіслати на погодження</button>}
      {canReview && selected.status === "pending_approval" && <div className="document-no-print" style={{ marginTop: 18, borderTop: "1px solid var(--border, rgba(255,255,255,.15))", paddingTop: 16 }}>
        <h3>Рішення розробника / президента</h3>
        <label>Коментар або причина відхилення</label>
        <textarea rows={3} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} style={{ width: "100%" }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <button className="btn" type="button" onClick={() => void reviewDocument("approved")} disabled={busy}>Погодити</button>
          <button className="btn secondary" type="button" onClick={() => void reviewDocument("rejected")} disabled={busy}>Відхилити</button>
        </div>
      </div>}
      {selected.status === "rejected" && selected.rejection_reason && <p style={{ color: "#ffadad", marginTop: 14 }}>Причина відхилення: {selected.rejection_reason}</p>}
    </section>}
  </div>;
}
