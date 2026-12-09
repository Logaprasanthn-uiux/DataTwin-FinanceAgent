import { useEffect, useState, useSyncExternalStore } from "react";
import { FileText, Lock, Sparkles, TriangleAlert, X } from "lucide-react";
import { arVersion, fmtDate, fmtInrFull, getCustomer, getReconciliation, isRequested, isUnlocked, requestPassword, subscribeAr, unlockDocument, type ArDocument } from "./arStore";
import type { ArInvoice } from "./types";
import { SectionCard } from "./arUi";

const label: React.CSSProperties = { fontSize: 11, color: "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 600 };

function PasswordDialog({ doc, onClose, onUnlocked }: { doc: ArDocument; onClose: () => void; onUnlocked: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState(false);
  return (
    <div className="fixed inset-0 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.35)", zIndex: 1100 }} onClick={onClose}>
      <div className="rounded-xl p-5 flex flex-col gap-3" style={{ background: "var(--card)", border: "1px solid var(--border)", width: 380 }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <span style={{ fontSize: 14, fontWeight: 600 }}>Password required</span>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}><X size={15} /></button>
        </div>
        <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>{doc.name} is password protected. Enter the password to read it and rerun matching.</p>
        <input
          type="password"
          autoFocus
          value={pw}
          onChange={(e) => { setPw(e.target.value); setErr(false); }}
          placeholder="Statement password"
          className="rounded-lg px-3 py-2"
          style={{ fontSize: 13, border: `1px solid ${err ? "#e54d4d" : "var(--border)"}`, background: "var(--input-background)", color: "var(--foreground)" }}
        />
        {err && <span style={{ fontSize: 11.5, color: "#e54d4d" }}>Enter a password.</span>}
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => { requestPassword(doc.id); onClose(); }}
            style={{ background: "none", border: "none", cursor: "pointer", fontSize: 12, color: "#6b8cff", padding: 0 }}
          >
            Request password from customer
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-3 py-1.5" style={{ fontSize: 12, border: "1px solid var(--border)", background: "none", cursor: "pointer", color: "var(--foreground)" }}>Cancel</button>
            <button
              onClick={() => { if (unlockDocument(doc.id, pw)) { onUnlocked(); onClose(); } else setErr(true); }}
              className="rounded-lg px-3 py-1.5"
              style={{ fontSize: 12, fontWeight: 500, border: "none", background: "var(--foreground)", color: "var(--background)", cursor: "pointer" }}
            >
              Unlock
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DocViewer({ doc, inv, onClose }: { doc: ArDocument; inv: ArInvoice; onClose: () => void }) {
  const customer = getCustomer(inv.customerId);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 flex justify-end" style={{ background: "rgba(0,0,0,0.3)", zIndex: 1050 }} onClick={onClose}>
      <div className="h-full flex flex-col" style={{ width: 520, background: "var(--card)", borderLeft: "1px solid var(--border)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5" style={{ height: 56, borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
          <div className="min-w-0">
            <p style={{ fontSize: 13.5, fontWeight: 600, wordBreak: "break-all" }}>{doc.name}</p>
            <p style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{doc.kind}</p>
          </div>
          <button onClick={onClose} title="Close (Esc)" className="flex items-center gap-1 rounded-lg px-2.5 py-1.5" style={{ border: "1px solid var(--border)", background: "none", cursor: "pointer", color: "var(--foreground)", fontSize: 12, fontWeight: 500, flexShrink: 0 }}><X size={14} /> Close</button>
        </div>
        <div className="flex-1 overflow-auto p-6" style={{ background: "var(--muted)" }}>
          <div className="rounded-lg p-6 flex flex-col gap-3" style={{ background: "#fff", color: "#111", minHeight: 480, boxShadow: "0 2px 12px rgba(0,0,0,0.08)", fontSize: 12.5 }}>
            <p style={{ fontSize: 15, fontWeight: 700 }}>{doc.kind.toUpperCase()}</p>
            <hr />
            <p>Customer: <b>{customer?.name}</b></p>
            <p>GSTIN: {customer?.gstin}</p>
            <p>Invoice: {inv.invoiceNo} · {fmtDate(inv.invoiceDate)}</p>
            <p>Amount: <b>{fmtInrFull(inv.amount)}</b></p>
            <p style={{ color: "#888", marginTop: 12 }}>Mock preview. The real file renders here once documents are wired to storage.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ARReconciliation({ inv }: { inv: ArInvoice }) {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const rec = getReconciliation(inv);
  const [viewing, setViewing] = useState<ArDocument | null>(null);
  const [pwDoc, setPwDoc] = useState<ArDocument | null>(null);
  const attention = inv.recon === "Needs Review" || inv.recon === "Unmatched";

  const openDoc = (d: ArDocument) => (d.passwordProtected && !isUnlocked(d.id) ? setPwDoc(d) : setViewing(d));
  const lockedDocs = rec.documents.filter((d) => d.passwordProtected && !isUnlocked(d.id));

  return (
    <div className="flex flex-col gap-4">
      {lockedDocs.length > 0 && (
        <div className="rounded-lg px-3 py-2.5 flex gap-2" style={{ background: "#e54d4d14", border: "1px solid #e54d4d44" }}>
          <TriangleAlert size={15} style={{ color: "#e54d4d", flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 12.5 }}>
            <b>Password-protected statement.</b> It could not be read, so this invoice sits under Needs Review.
            {lockedDocs.map((d) => isRequested(d.id) && <p key={d.id} style={{ color: "var(--muted-foreground)", marginTop: 3 }}>Password requested from the customer for {d.name}.</p>)}
          </div>
        </div>
      )}

      {attention && rec.suggestion && (
        <div className="rounded-lg px-3 py-2.5" style={{ background: "#4f6ef714", border: "1px solid #4f6ef744" }}>
          <p className="flex items-center gap-1.5" style={{ fontSize: 11, fontWeight: 600, color: "#4f6ef7", textTransform: "uppercase", letterSpacing: "0.04em" }}><Sparkles size={13} /> AI suggestion</p>
          <p style={{ fontSize: 12.5, marginTop: 4 }}><b>{rec.reason}</b></p>
          <p style={{ fontSize: 12.5, marginTop: 2, color: "var(--muted-foreground)" }}>{rec.suggestion}</p>
        </div>
      )}

      <SectionCard title="Matched records">
        {rec.matched.length === 0 ? (
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>Nothing matched yet.</p>
        ) : (
          rec.matched.map((m) => (
            <div key={m.id} className="flex items-center justify-between" style={{ fontSize: 12.5, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
              <span><b style={{ fontWeight: 600 }}>{m.kind}</b> · <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.5 }}>{m.ref}</span> · {fmtDate(m.date)}</span>
              <span style={{ fontWeight: 600 }}>{fmtInrFull(m.amount)}</span>
            </div>
          ))
        )}
        <div className="flex justify-between" style={{ fontSize: 12.5, marginTop: 8 }}>
          <span style={{ color: "var(--muted-foreground)" }}>Matched {fmtInrFull(rec.matchedTotal)} of {fmtInrFull(inv.amount)}</span>
          {rec.balance > 0 && <span style={{ fontWeight: 600, color: inv.recon === "Partially Matched" ? "#f59e0b" : "var(--foreground)" }}>Balance {fmtInrFull(rec.balance)}</span>}
        </div>
        {inv.recon === "Partially Matched" && <p style={{ fontSize: 11.5, color: "var(--muted-foreground)", marginTop: 4 }}>{rec.reason}</p>}
      </SectionCard>

      <SectionCard title="Documents">
        <div className="flex flex-col gap-1.5">
          {rec.documents.map((d) => {
            const locked = d.passwordProtected && !isUnlocked(d.id);
            return (
              <button
                key={d.id}
                onClick={() => openDoc(d)}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-secondary/60"
                style={{ border: "1px solid var(--border)", background: "none", cursor: "pointer", color: "var(--foreground)" }}
              >
                {locked ? <Lock size={14} style={{ color: "#e54d4d", flexShrink: 0 }} /> : <FileText size={14} style={{ color: "#6b8cff", flexShrink: 0 }} />}
                <span style={{ fontSize: 12.5, fontWeight: 500, color: "#6b8cff", wordBreak: "break-all" }}>{d.name}</span>
                <span style={{ fontSize: 11, color: "var(--muted-foreground)", marginLeft: "auto", whiteSpace: "nowrap" }}>{locked ? "Locked" : d.kind}</span>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {viewing && <DocViewer doc={viewing} inv={inv} onClose={() => setViewing(null)} />}
      {pwDoc && <PasswordDialog doc={pwDoc} onClose={() => setPwDoc(null)} onUnlocked={() => setViewing(pwDoc)} />}
    </div>
  );
}
