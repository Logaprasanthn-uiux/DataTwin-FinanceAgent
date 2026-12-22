import { useState, useSyncExternalStore } from "react";
import { ArrowUpFromLine, Sparkles, Undo2, X } from "lucide-react";
import { useActivity } from "../contexts";
import { arVersion, canPost, fmtInrFull, getPosting, getReconciliation, postToErp, reverseClearing, subscribeAr } from "./arStore";
import { PostingBadge, SectionCard } from "./arUi";
import type { ArInvoice } from "./types";

const label: React.CSSProperties = { fontSize: 11, color: "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 600 };

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.35)", zIndex: 1100 }} onClick={onClose}>
      <div className="rounded-xl p-5 flex flex-col gap-3" style={{ background: "var(--card)", border: "1px solid var(--border)", width: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}><X size={15} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const btn = (primary: boolean, danger = false): React.CSSProperties => ({
  fontSize: 12, fontWeight: 500, borderRadius: 8, padding: "7px 14px", cursor: "pointer",
  border: primary ? "none" : "1px solid var(--border)",
  background: primary ? (danger ? "#e54d4d" : "var(--foreground)") : "none",
  color: primary ? (danger ? "#fff" : "var(--background)") : "var(--foreground)",
});

// The Workbench is the AI panel with one AR record as its context. isOpen is true while that exact record is showing.
export type WbType = "AR Invoice" | "AR Payment" | "AR Receipt" | "AR Tax";
export function useWorkbenchLauncher(type: WbType, id: string, status: string, createdDate?: string) {
  const { openActivity, setActivePanel, activePanel, activeRecord } = useActivity();
  const isOpen = activePanel === "ai" && activeRecord?.type === type && activeRecord?.id === id;
  const open = () => {
    if (isOpen) return;
    openActivity({ type, id, status, createdBy: "Alex Johnson", createdDate: createdDate ?? new Date().toISOString().slice(0, 10) });
    setActivePanel("ai"); // openActivity opens the activity panel; the workbench lives in the AI panel
  };
  return { open, isOpen };
}

// "Open Workbench" button. Once the record is open in the panel the button fades out and stops responding.
export function OpenWorkbenchButton({ type, id, status, createdDate, label = "Open Workbench", variant = "solid", title }: {
  type: WbType; id: string; status: string; createdDate?: string; label?: string; variant?: "solid" | "outline" | "small"; title?: string;
}) {
  const { open, isOpen } = useWorkbenchLauncher(type, id, status, createdDate);
  const base: React.CSSProperties =
    variant === "solid" ? btn(true)
    : variant === "outline" ? { ...btn(false), padding: "7px 12px" }
    : { fontSize: 12, fontWeight: 500, borderRadius: 8, padding: "4px 12px", cursor: "pointer", border: "1px solid var(--border)", background: "none", color: "var(--foreground)" };
  return (
    <button
      onClick={(e) => { e.stopPropagation(); open(); }}
      disabled={isOpen}
      aria-disabled={isOpen}
      title={isOpen ? "Already open in the Workbench" : title ?? "Open this record in the Workbench (AI panel)"}
      className="inline-flex items-center gap-1.5"
      style={{ ...base, transition: "opacity .2s", opacity: isOpen ? 0.4 : 1, cursor: isOpen ? "default" : "pointer", pointerEvents: isOpen ? "none" : undefined }}
    >
      <Sparkles size={13} /> {label}
    </button>
  );
}

export function GoToWorkbenchButton({ inv }: { inv: ArInvoice }) {
  return <OpenWorkbenchButton type="AR Invoice" id={inv.invoiceNo} status={inv.recon} createdDate={inv.invoiceDate} />;
}

// ERP posting status inside the invoice detail. Posting itself happens in the Workbench.
export function PostingSection({ inv }: { inv: ArInvoice }) {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const info = getPosting(inv);
  const gate = canPost(inv);
  return (
    <SectionCard title="Next action" right={<PostingBadge status={info.status} />}>
      <div className="flex flex-col gap-2" style={{ fontSize: 12.5 }}>
        {info.status === "Posted" ? (
          <>
            <p>ERP document <b style={{ fontFamily: "var(--font-mono)" }}>{info.erpDoc}</b></p>
            <p style={{ color: "var(--muted-foreground)" }}>Posted amount {fmtInrFull(info.postedAmount ?? 0)}</p>
          </>
        ) : (
          <p style={{ color: "var(--muted-foreground)" }}>
            {gate.ok ? "Open the Workbench to review everything and post to the ERP." : gate.reason}
          </p>
        )}
        <div style={{ marginTop: 6 }}><GoToWorkbenchButton inv={inv} /></div>
        {info.events.length > 0 && (
          <div style={{ marginTop: 4 }}>
            <p style={{ ...label, marginBottom: 2 }}>Activity</p>
            {[...info.events].reverse().map((e, i) => (
              <p key={i} style={{ fontSize: 12, padding: "5px 0", borderBottom: "1px solid var(--border)" }}>
                {e.text} <span style={{ color: "var(--muted-foreground)" }}>· {new Date(e.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </SectionCard>
  );
}

// Used by the Workbench: the only place where Post to ERP and the clearing reversal exist.
// `reviewed` is the user's confirmation that they have seen all the details.
export function useArPosting(inv: ArInvoice, reviewed: boolean) {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const info = getPosting(inv);
  const rec = getReconciliation(inv);
  const base = canPost(inv);
  const gate: { ok: boolean; reason?: string } = !base.ok ? base : reviewed ? base : { ok: false, reason: "Confirm that you have reviewed all the details first." };
  const [dlg, setDlg] = useState<"post" | "reverse" | null>(null);
  const [reason, setReason] = useState("");

  const postButton = (
    <button
      onClick={() => setDlg("post")}
      disabled={!gate.ok}
      title={gate.ok ? undefined : gate.reason}
      className="flex items-center gap-1.5"
      style={{ ...btn(true), opacity: gate.ok ? 1 : 0.4, cursor: gate.ok ? "pointer" : "not-allowed" }}
    >
      <ArrowUpFromLine size={13} /> Post to ERP
    </button>
  );
  const reverseButton = (
    <button onClick={() => { setReason(""); setDlg("reverse"); }} className="flex items-center gap-1.5" style={btn(false)}>
      <Undo2 size={13} /> Request clearing reversal
    </button>
  );

  const dialogs = (
    <>
      {dlg === "post" && (
        <Modal title="Post to ERP" onClose={() => setDlg(null)}>
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>{inv.invoiceNo} will be posted against these linked records.</p>
          <div>
            {rec.matched.map((m) => (
              <div key={m.id} className="flex justify-between" style={{ fontSize: 12.5, padding: "5px 0", borderBottom: "1px solid var(--border)" }}>
                <span>{m.kind} · <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.5 }}>{m.ref}</span></span>
                <b>{fmtInrFull(m.amount)}</b>
              </div>
            ))}
          </div>
          <div className="flex justify-between" style={{ fontSize: 13 }}>
            <span>Amount to post</span><b>{fmtInrFull(rec.matchedTotal)}</b>
          </div>
          {rec.balance > 0 && <p style={{ fontSize: 12, color: "#f59e0b" }}>Balance {fmtInrFull(rec.balance)} is not covered and stays open on this invoice.</p>}
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(null)} style={btn(false)}>Cancel</button>
            <button onClick={() => { postToErp(inv); setDlg(null); }} style={btn(true)}>Confirm and post</button>
          </div>
        </Modal>
      )}

      {dlg === "reverse" && (
        <Modal title="Request clearing reversal" onClose={() => setDlg(null)}>
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>
            A posting is not reverted. A clearing reversal is posted against {info.erpDoc}, and the invoice returns to Ready to Post.
          </p>
          <textarea
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for reversal (required)"
            rows={3}
            className="rounded-lg px-3 py-2"
            style={{ fontSize: 13, border: "1px solid var(--border)", background: "var(--input-background)", color: "var(--foreground)", resize: "none" }}
          />
          <p style={{ fontSize: 11, color: "var(--muted-foreground)" }}>Reversal process is being confirmed with finance; this is a mock.</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(null)} style={btn(false)}>Cancel</button>
            <button
              disabled={!reason.trim()}
              onClick={() => { reverseClearing(inv, reason); setDlg(null); }}
              style={{ ...btn(true, true), opacity: reason.trim() ? 1 : 0.4, cursor: reason.trim() ? "pointer" : "not-allowed" }}
            >
              Post clearing reversal
            </button>
          </div>
        </Modal>
      )}
    </>
  );

  return { gate, base, postButton, reverseButton, dialogs, info, rec, openPost: () => setDlg("post"), openReverse: () => { setReason(""); setDlg("reverse"); } };
}
