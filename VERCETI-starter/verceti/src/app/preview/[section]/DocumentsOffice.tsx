"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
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

  const previewTitle = title.trim() || selected?.title || "Назва документа";
  const previewContent = content || selected?.content || "Текст документа з’явиться тут після вибору шаблону.";
  const previewNumber = selected?.document_number ? String(selected.document_number).padStart(3, "0") : "Автоматично";
  const previewDate = selected?.created_at ? new Date(selected.created_at).toLocaleDateString("uk-UA") : new Date().toLocaleDateString("uk-UA");

  function printDocument() {
    const paper = window.document.querySelector<HTMLElement>(".radagov-office-paper.document-print-root");
    if (!paper) {
      setError("Не вдалося підготувати документ до друку. Онови сторінку та спробуй ще раз.");
      return;
    }

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setError("Браузер заблокував вікно PDF. Дозволь спливаючі вікна для цього сайту та повтори спробу.");
      return;
    }
    printWindow.opener = null;

    const styles = Array.from(window.document.head.querySelectorAll('link[rel="stylesheet"], style'))
      .map((node) => node.outerHTML)
      .join("\\n");
    const printablePaper = paper.cloneNode(true) as HTMLElement;
    printablePaper.classList.add("document-print-root");

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${previewTitle.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char)}</title>
<base href="${window.location.origin}/">
${styles}
<style>
@page { size: A4 portrait; margin: 18mm 17mm; }
html, body { margin: 0 !important; padding: 0 !important; width: auto !important; min-height: 0 !important; background: #fff !important; color: #101d3e !important; }
body * { visibility: visible !important; }
.document-print-root { display: block !important; position: static !important; inset: auto !important; width: 100% !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; border: 0 !important; border-radius: 0 !important; background: #fff !important; color: #101d3e !important; box-shadow: none !important; }
.radagov-office-paper { overflow: visible !important; min-height: 0 !important; width: 100% !important; padding: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
@media print { html, body { width: auto !important; min-height: 0 !important; overflow: visible !important; } }
</style>
</head>
<body>${printablePaper.outerHTML}</body>
</html>`);
    printWindow.document.close();
    printWindow.onload = () => {
      void printWindow.document.fonts?.ready.then(() => {
        printWindow.focus();
        printWindow.print();
      });
    };
  }

  return <div className="radagov-office">
    <div className="radagov-office-scene">
      <aside className="radagov-office-sidebar">
        <Link className="selected" href="/preview/documents">▣　Документообіг</Link>
        <Link href="#registry">▧　Мої документи</Link>
        <Link href="#registry">▤　Реєстр документів</Link>
        <Link href="#pending">✎　На підпис <i>{pending.length}</i></Link>
        <Link href="#registry">▣　Архів</Link>
        <Link href="#signature-settings">⚙　Налаштування</Link>
        <div className="radagov-office-sidebar-motto"><div className="radagov-office-building">🏛</div><strong>Слава Україні!</strong></div>
      </aside>
      <main className="radagov-office-main">
        <header className="radagov-office-header">
          <div className="radagov-office-breadcrumb">⌂　/　Документообіг</div>
          <div className="radagov-office-heading"><div className="radagov-office-heading-icon">▤<span>＋</span></div><div><h1>Створення документа</h1><p>Автоматичне заповнення документа. Вам потрібно лише відредагувати текст.</p></div></div>
        </header>
        <div className="radagov-office-workspace">
          {canEdit && <section className="radagov-office-editor">
            <div className="radagov-office-panel-title"><span className="radagov-office-check">✓</span> Автоматичне заповнення</div>
            <div className="radagov-office-fields">
              <label>Тип документа<select value={templateId} onChange={(event) => chooseTemplate(event.target.value)}><option value="">Оберіть документ</option>{templates.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><span className="radagov-office-lock">▣</span></label>
              <label>Номер документа<div className="radagov-office-readonly">{previewNumber === "Автоматично" ? "Буде присвоєно автоматично" : `№ ${previewNumber}/2026`} <span>▣</span></div></label>
              <label>Дата створення<div className="radagov-office-readonly">{previewDate} <span>▣</span></div></label>
              <label>Організація<div className="radagov-office-readonly">Верховна Рада України <span>▣</span></div></label>
              <label>Автор документа<div className="radagov-office-readonly">{signatureText.trim() || "Поточний користувач"} <span>▣</span></div></label>
              <label>Підписант<div className="radagov-office-readonly">{signatureText.trim() || "Не налаштовано"} <span>▣</span></div></label>
              <label>Печатка<div className="radagov-office-stamp-slot"><RadagovSeal institution={institutionText.trim() || "Верховна Рада України"} position={positionText.trim() || "Посада"}/><span>Державна печатка<br/>(автоматично)</span></div></label>
            </div>
            {templateId && <p className="radagov-office-description">{templates.find((item) => item.id === templateId)?.description}</p>}
            <div className="radagov-office-edit-area">
              <div className="radagov-office-panel-title">✎　Ви можете редагувати текст:</div>
              <label>Заголовок<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="Назва документа"/></label>
              <label>Основний текст<textarea value={content} onChange={(event) => setContent(event.target.value)} rows={5} maxLength={30000} placeholder="Введіть текст документа..."/></label>
            </div>
            <div className="radagov-office-actions">
              <button className="btn secondary" type="button" onClick={resetEditor}>←　Назад</button>
              <button className="btn secondary" type="button" onClick={() => void saveDocument()} disabled={busy}>▣　Зберегти чернетку</button>
              <button className="btn" type="button" onClick={() => void (selected?.status === "draft" ? submitDocument() : saveDocument())} disabled={busy}>✓　Підписати та зареєструвати</button>
            </div>
          </section>}
          <section className="radagov-office-preview-shell">
            <div className="radagov-office-preview-toolbar"><strong>◉　Попередній перегляд</strong><div><button className="btn secondary" type="button" onClick={printDocument}>⇩　PDF</button><button className="btn secondary" type="button" onClick={printDocument}>▣　Друк</button></div></div>
            <article className="radagov-office-paper document-print-root">
              <div className="radagov-office-paper-emblem"><TryzubMark size={58}/></div>
              <div className="radagov-office-paper-org">ВЕРХОВНА РАДА УКРАЇНИ</div><div className="radagov-office-paper-rule"/>
              <h2>{previewTitle}</h2><div className="radagov-office-paper-number">№ {previewNumber === "Автоматично" ? "001/2026" : `${previewNumber}/2026`}</div>
              <div className="radagov-office-paper-subtitle">{title.trim() || "Про організацію роботи державних організацій"}</div>
              <div className="radagov-office-paper-city">м. Київ</div>
              <div className="radagov-office-paper-content">{previewContent}</div>
              <div className="radagov-office-paper-signature"><strong>{positionText.trim() || "Уповноважена посадова особа"}</strong><strong>{signatureText.trim() || "Підписант"}</strong></div>
              <div className="radagov-office-paper-seal"><RadagovSeal institution={institutionText.trim() || "ВЕРХОВНА РАДА УКРАЇНИ"} position={positionText.trim() || "Посада"}/></div>
              <div className="radagov-office-paper-watermark">ВЕРХОВНА РАДА УКРАЇНИ</div>
            </article>
            {selected && <div className="radagov-office-review"><div><strong>№ {selected.document_number} · {statusLabels[selected.status]}</strong><p className="muted">{selected.category} · {new Date(selected.created_at).toLocaleString("uk-UA")}</p></div>{selectedSignatures.map((item) => <p key={item.signer_id} className="muted">Підпис: {item.signature_snapshot} · {new Date(item.signed_at).toLocaleString("uk-UA")}</p>)}{canReview && selected.status === "pending_approval" && <><h3>Погодження документа</h3><textarea rows={3} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Коментар або причина відхилення"/><div className="radagov-office-actions"><button className="btn" type="button" onClick={() => void reviewDocument("approved")} disabled={busy}>Погодити</button><button className="btn secondary" type="button" onClick={() => void reviewDocument("rejected")} disabled={busy}>Відхилити</button></div></>}{canDelete && <button className="btn secondary" type="button" onClick={() => void deleteDocument()} disabled={busy}>Видалити документ</button>}</div>}
          </section>
        </div>
        {message && <p className="radagov-office-success">{message}</p>}{error && <p className="radagov-office-error">{error}</p>}
        <section id="registry" className="radagov-office-registry"><div><h2>Реєстр документів</h2><p className="muted">Мої документи, документи установи та документи на погодженні</p></div>{canReview && <span id="pending" className="radagov-office-counter">На погодженні: {pending.length}</span>}{documents.length === 0 ? <div className="panel">Документів поки немає.</div> : <div className="radagov-office-document-list">{documents.map((item) => <button key={item.id} type="button" className={`radagov-office-document-card ${selectedId === item.id ? "is-selected" : ""}`} onClick={() => { setSelectedId(item.id); setTitle(item.title); setContent(item.content); setTemplateId(item.template_id ?? ""); setCategory(item.category); }}><span className="radagov-office-document-icon">▤</span><span><strong>{item.title}</strong><small>№ {item.document_number} · {item.category} · {new Date(item.created_at).toLocaleDateString("uk-UA")}</small></span><span className="radagov-office-document-status">{statusLabels[item.status]}</span></button>)}</div>}</section>
        <section id="signature-settings" className="radagov-office-signature-settings panel"><h2>Особистий електронний підпис і печатка</h2><p className="muted">Реквізити використовуються для внутрішніх документів RADAGOV. Це не державна печатка та не КЕП.</p><div className="radagov-office-signature-grid"><label>ПІБ для підпису<input value={signatureText} onChange={(event) => setSignatureText(event.target.value)} maxLength={100} placeholder="ПІБ" disabled={!canEdit}/></label><label>Посада<input value={positionText} onChange={(event) => setPositionText(event.target.value)} maxLength={100} placeholder="Посада" disabled={!canEdit}/></label><label>Установа / підрозділ<input value={institutionText} onChange={(event) => setInstitutionText(event.target.value)} maxLength={120} placeholder="Установа" disabled={!canEdit}/></label></div>{canEdit && <button className="btn" type="button" onClick={() => void saveSignature()} disabled={busy || signatureText.trim().length < 2}>Зберегти реквізити</button>}</section>
      </main>
    </div>
  </div>;
}
