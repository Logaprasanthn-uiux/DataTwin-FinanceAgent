import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUp, ArrowUpFromLine, CheckCircle2, FileSearch, FileText, Hand, Lock, Mail, Search, Send, ShieldCheck, Undo2 } from "lucide-react";
import { arVersion, canPost, fmtDate, fmtInrFull, getCustomer, getInvoices, getReconciliation, postToErp, subscribeAr, toOpenInvoice } from "./arStore";
import { btn, Modal, useArPosting } from "./ARPosting";
import { getInboxPayment, type InboxPayment } from "./inbox";
import { PostingBadge, ReconBadge } from "./arUi";
import type { ArInvoice } from "./types";

interface Msg { role: "ai" | "user"; text: string }
interface Pill { id: string; label: string; icon: typeof Mail; run: () => void }

const lbl: React.CSSProperties = { fontSize: 10.5, color: "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 };

// The AI copilot context for one AR invoice ("Go to Workbench"). Post to ERP exists only here.
export function ARWorkbench({ invoiceNo }: { invoiceNo: string }) {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const inv = getInvoices().find((i) => i.invoiceNo === invoiceNo);
  if (!inv) {
    return <div className="p-4" style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>Invoice {invoiceNo} was not found.</div>;
  }
  return <Workbench key={inv.id} inv={inv} />;
}

function Workbench({ inv }: { inv: ArInvoice }) {
  const customer = getCustomer(inv.customerId);
  const item = toOpenInvoice(inv);
  const [reviewed, setReviewed] = useState(false);
  const p = useArPosting(inv, reviewed);
  const { rec, info } = p;
  const posted = info.status === "Posted";
  const locked = rec.documents.some((d) => d.passwordProtected);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (msgs.length) endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  // The call the AI makes for the user.
  const advice = useMemo(() => {
    if (posted) return { tone: "ok", text: `Already posted as ${info.erpDoc}. Nothing more to do unless it was posted in error, in which case request a clearing reversal.` };
    if (inv.recon === "Fully Reconciled") return { tone: "ok", text: `Recommended: post to ERP. The bank credit and payment advice cover the full ${fmtInrFull(inv.amount)}. Review the details below, tick the confirmation, then post.` };
    if (inv.recon === "Partially Matched") return { tone: "warn", text: `Recommended: post the matched ${fmtInrFull(rec.matchedTotal)} now and ask the customer for the remaining payment advice. ${fmtInrFull(rec.balance)} stays open on the invoice.` };
    if (inv.recon === "Needs Review") return { tone: "bad", text: `Do not post yet. ${rec.reason ?? "This invoice needs input."} ${rec.suggestion ?? ""}` };
    return { tone: "bad", text: `Do not post. ${rec.reason ?? "No payment found."} ${rec.suggestion ?? ""}` };
  }, [inv, rec, posted, info.erpDoc]);

  const ask = (label: string, reply: string) => setMsgs((m) => [...m, { role: "user", text: label }, { role: "ai", text: reply }]);
  const cname = customer?.name ?? "the customer";

  const pills: Pill[] = [];
  if (posted) {
    pills.push({ id: "rev", label: "Request clearing reversal", icon: Undo2, run: p.openReverse });
  } else if (inv.recon === "Fully Reconciled" || inv.recon === "Partially Matched") {
    pills.push({
      id: "post",
      label: inv.recon === "Partially Matched" ? `Post matched ${fmtInrFull(rec.matchedTotal)}` : "Post to ERP",
      icon: ArrowUpFromLine,
      run: () => {
        if (p.gate.ok) p.openPost();
        else { reviewRef.current?.scrollIntoView({ behavior: "smooth" }); ask("Post to ERP", p.gate.reason ?? "Not possible yet."); }
      },
    });
    if (inv.recon === "Partially Matched") {
      pills.push({ id: "adv", label: "Request remaining advice", icon: Send, run: () => ask("Request remaining advice", `Drafted a request to ${cname} for the payment advice covering ${fmtInrFull(rec.balance)}. It is logged in the activity trail (mock, not sent).`) });
    }
  } else {
    if (locked) pills.push({ id: "pw", label: "Request statement password", icon: Lock, run: () => ask("Request statement password", `Open the locked bank statement under Documents in the invoice detail: you can enter the password there or send the request to ${cname}.`) });
    pills.push({ id: "doc", label: "Request missing document", icon: FileSearch, run: () => ask("Request missing document", `Drafted a request to ${cname} for the remittance advice for ${inv.invoiceNo} (mock, not sent).`) });
    if (inv.recon === "Unmatched") pills.push({ id: "find", label: "Search AR Inbox", icon: Search, run: () => ask("Search AR Inbox", `Searching the AR Inbox for emails from ${cname} around ${fmtDate(inv.dueDate)}. The inbox screen arrives in the next phase.`) });
  }
  pills.push({ id: "why", label: "Explain variance", icon: FileText, run: () => ask("Explain variance", rec.reason ? `${rec.reason} Matched ${fmtInrFull(rec.matchedTotal)} of ${fmtInrFull(inv.amount)}; balance ${fmtInrFull(rec.balance)}.` : `Fully matched: ${fmtInrFull(rec.matchedTotal)} of ${fmtInrFull(inv.amount)}, no variance.`) });
  pills.push({ id: "mail", label: `Draft email to ${cname.split(" ")[0]}`, icon: Mail, run: () => ask(`Draft email to ${cname}`, `Subject: ${inv.invoiceNo} · ${fmtInrFull(item.outstanding)} outstanding\n\nHello, our records show ${fmtInrFull(item.outstanding)} outstanding on ${inv.invoiceNo}, due ${fmtDate(inv.dueDate)}. Please share the payment advice or confirm the payment date. Thank you.`) });
  if (!posted && (inv.recon === "Needs Review" || inv.recon === "Unmatched")) {
    pills.push({ id: "hold", label: "Hold posting", icon: Hand, run: () => ask("Hold posting", "Posting is on hold. This invoice stays out of the post queue until it is reconciled.") });
  }

  const submit = () => {
    const q = input.trim();
    if (!q) return;
    setInput("");
    const l = q.toLowerCase();
    const reply = /post|erp/.test(l) ? advice.text
      : /why|explain|variance|reason/.test(l) ? (rec.reason ?? "This invoice is fully matched.")
      : /email|mail|remind/.test(l) ? `I can draft that: use the "Draft email" suggestion above.`
      : `${inv.invoiceNo}: ${fmtInrFull(item.outstanding)} outstanding, ${inv.recon}. ${advice.text}`;
    setMsgs((m) => [...m, { role: "user", text: q }, { role: "ai", text: reply }]);
  };

  const toneColor = advice.tone === "ok" ? "#16a34a" : advice.tone === "warn" ? "#f59e0b" : "#e54d4d";

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
        {/* opening message, like the Finance Copilot panel */}
        <div className="rounded-xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
          <div className="flex items-start justify-between gap-2">
            <p style={{ fontSize: 13, fontWeight: 600 }}>{inv.invoiceNo}</p>
            <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.08em", color: "#a16207", background: "#fef3c7", border: "1px solid #fde68a", borderRadius: 4, padding: "1px 6px" }}>PROTOTYPE</span>
          </div>
          <p style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 2 }}>{cname} · due {fmtDate(inv.dueDate)}</p>
          <div className="flex gap-1.5 flex-wrap mt-2"><ReconBadge status={inv.recon} /><PostingBadge status={info.status} /></div>
          <div className="grid grid-cols-3 gap-2 mt-3">
            {[["Invoice", inv.amount], ["Outstanding", item.outstanding], ["Matched", rec.matchedTotal]].map(([k, v]) => (
              <div key={k as string}><p style={lbl}>{k}</p><p style={{ fontSize: 12.5, fontWeight: 600, marginTop: 2 }}>{fmtInrFull(v as number)}</p></div>
            ))}
          </div>
          <p className="mt-3 rounded-lg px-3 py-2" style={{ fontSize: 12.5, lineHeight: 1.5, background: `${toneColor}12`, borderLeft: `3px solid ${toneColor}` }}>{advice.text}</p>
        </div>

        {/* suggestions */}
        <div className="flex flex-wrap gap-2">
          {pills.map((pl) => {
            const Icon = pl.icon;
            return (
              <button key={pl.id} onClick={pl.run} className="flex items-center gap-1.5 rounded-full" style={{ fontSize: 12, fontWeight: 500, padding: "6px 12px", color: "#4f6ef7", border: "1px solid rgba(79,110,247,0.5)", background: "none", cursor: "pointer" }}>
                <Icon size={13} /> {pl.label}
              </button>
            );
          })}
        </div>

        {/* review + post */}
        <div ref={reviewRef} className="rounded-xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
          <p style={lbl}>Review before posting</p>
          <div className="mt-2 flex flex-col">
            <p style={{ fontSize: 12, fontWeight: 600, marginBottom: 2 }}>Matched records</p>
            {rec.matched.length === 0 && <p style={{ fontSize: 12, color: "var(--muted-foreground)", padding: "3px 0" }}>None found.</p>}
            {rec.matched.map((m) => (
              <div key={m.id} className="flex justify-between" style={{ fontSize: 12, padding: "4px 0", borderBottom: "1px solid var(--border)" }}>
                <span>{m.kind} · <span style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{m.ref}</span></span><b>{fmtInrFull(m.amount)}</b>
              </div>
            ))}
            <p style={{ fontSize: 12, fontWeight: 600, margin: "10px 0 2px" }}>Documents</p>
            {rec.documents.map((d) => (
              <p key={d.id} className="flex items-start gap-1.5" style={{ fontSize: 12, padding: "3px 0", wordBreak: "break-all" }}>
                {d.passwordProtected ? <Lock size={12} style={{ marginTop: 2, color: "#e54d4d", flexShrink: 0 }} /> : <FileText size={12} style={{ marginTop: 2, color: "var(--muted-foreground)", flexShrink: 0 }} />}
                {d.name}
              </p>
            ))}
            {rec.reason && !posted && <p className="mt-2" style={{ fontSize: 12, color: "#e54d4d" }}>{rec.reason}</p>}
          </div>

          {!posted && (
            <label className="flex items-start gap-2 mt-3" style={{ fontSize: 12, cursor: "pointer" }}>
              <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} style={{ marginTop: 2 }} />
              <span>I have reviewed the invoice, payments, matched records and documents above.</span>
            </label>
          )}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            {posted ? p.reverseButton : p.postButton}
            {!posted && !p.gate.ok && p.gate.reason && <span style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}>{p.gate.reason}</span>}
            {posted && <span className="flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a" }}><CheckCircle2 size={13} /> Posted {info.erpDoc}</span>}
            {!posted && p.gate.ok && <span className="flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a" }}><ShieldCheck size={13} /> Ready to post</span>}
          </div>
        </div>

        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "self-end" : "self-start"} style={{ maxWidth: "88%" }}>
            <p className="rounded-xl px-3 py-2" style={{ fontSize: 12.5, lineHeight: 1.5, whiteSpace: "pre-wrap", background: m.role === "user" ? "var(--foreground)" : "var(--secondary)", color: m.role === "user" ? "var(--background)" : "var(--foreground)" }}>{m.text}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="flex items-center gap-2 px-4 py-3" style={{ borderTop: "1px solid var(--border)" }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
          placeholder="Ask about this invoice…"
          className="flex-1 rounded-lg px-3 py-2"
          style={{ fontSize: 13, border: "1px solid var(--border)", background: "var(--input-background)", color: "var(--foreground)" }}
        />
        <button onClick={submit} aria-label="Send" className="flex items-center justify-center rounded-lg" style={{ width: 36, height: 36, border: "none", background: input.trim() ? "var(--foreground)" : "var(--secondary)", color: input.trim() ? "var(--background)" : "var(--muted-foreground)", cursor: "pointer" }}>
          <ArrowUp size={15} />
        </button>
      </div>
      {p.dialogs}
    </div>
  );
}

// ---------- Workbench for a whole payment notice (AR Inbox) ----------

export function ARPaymentWorkbench({ paymentId }: { paymentId: string }) {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const p = getInboxPayment(paymentId);
  if (!p) return <div className="p-4" style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>Payment {paymentId} was not found.</div>;
  return <PaymentWorkbench key={p.id} p={p} />;
}

function PaymentWorkbench({ p }: { p: InboxPayment }) {
  const [reviewed, setReviewed] = useState(false);
  const [dlg, setDlg] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (msgs.length) endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  const eligible = p.lines.filter((l) => canPost(l.inv).ok);
  const blocked = p.lines.filter((l) => l.posting !== "Posted" && !canPost(l.inv).ok);
  const posted = p.lines.length > 0 && p.lines.every((l) => l.posting === "Posted");
  const eligibleTotal = eligible.reduce((s, l) => s + Math.min(l.net, getReconciliation(l.inv).matchedTotal || l.net), 0);
  const canRun = eligible.length > 0 && reviewed;
  const name = p.customer.name;

  const advice = (() => {
    if (p.lines.length === 0) return { tone: "bad", text: `Do not post. No open invoice matches this ${fmtInrFull(p.total)} receipt, so it stays On Account. Ask ${name} which invoices it covers, or search the AR Inbox for their remittance advice.` };
    if (posted) return { tone: "ok", text: `All ${p.lines.length} invoice${p.lines.length === 1 ? "" : "s"} on this payment are already posted. Nothing more to do.` };
    const donePosted = p.lines.length - eligible.length - blocked.length;
    if (blocked.length === 0 && p.status === "Fully Reconciled") return { tone: "ok", text: `Recommended: post ${donePosted ? "the remaining " : "all "}${eligible.length} invoice${eligible.length === 1 ? "" : "s"} (${fmtInrFull(eligibleTotal)})${donePosted ? `; ${donePosted} already posted` : ""}. Every invoice is matched to the bank credit and the payment advice. Review the list, tick the confirmation, then post.` };
    if (eligible.length > 0) return { tone: "warn", text: `Recommended: post the ${eligible.length} invoice${eligible.length === 1 ? "" : "s"} that are ready now, and hold the other ${blocked.length} until they are resolved. ${blocked[0]?.rule ?? ""}` };
    return { tone: "bad", text: `Do not post yet. ${blocked.length} invoice${blocked.length === 1 ? "" : "s"} need input first. ${blocked[0]?.rule ?? ""} ${blocked[0]?.rec.suggestion ?? ""}` };
  })();
  const toneColor = advice.tone === "ok" ? "#16a34a" : advice.tone === "warn" ? "#f59e0b" : "#e54d4d";

  const ask = (label: string, reply: string) => setMsgs((m) => [...m, { role: "user", text: label }, { role: "ai", text: reply }]);
  const pills: Pill[] = [];
  if (!posted && eligible.length > 0) {
    pills.push({ id: "post", label: `Post ${eligible.length} invoice${eligible.length === 1 ? "" : "s"} to ERP`, icon: ArrowUpFromLine, run: () => { if (canRun) setDlg(true); else { reviewRef.current?.scrollIntoView({ behavior: "smooth" }); ask("Post to ERP", "Review the invoices below and tick the confirmation first."); } } });
  }
  if (blocked.length > 0 || p.lines.length === 0) {
    pills.push({ id: "adv", label: "Request corrected advice", icon: FileSearch, run: () => ask("Request corrected advice", `Drafted a request to ${name} for a payment advice that lists ${p.lines.length ? blocked.map((l) => l.inv.invoiceNo).join(", ") : "the invoices this receipt covers"} (mock, not sent).`) });
    pills.push({ id: "find", label: "Search AR Inbox", icon: Search, run: () => ask("Search AR Inbox", `Searching mail from ${name} around ${fmtDate(p.receivedAt.slice(0, 10))} for a remittance advice that covers the open invoices. This inbox only holds payment notices, so no other mail matched (mock).`) });
  }
  pills.push({ id: "why", label: "Explain difference", icon: FileText, run: () => ask("Explain difference", p.remaining === 0 ? "Nothing to explain: the payment equals the matched settlement amounts." : `${fmtInrFull(p.remaining)} of ${fmtInrFull(p.total)} is not matched. ${blocked[0]?.rule ?? "No invoice is linked yet."}`) });
  pills.push({ id: "mail", label: `Draft email to ${name.split(" ")[0]}`, icon: Mail, run: () => ask(`Draft email to ${name}`, `Subject: Payment ${p.reference} · ${fmtInrFull(p.total)}\n\nHello, thank you for the payment of ${fmtInrFull(p.total)} (${p.reference}). Please confirm which invoices it covers so we can allocate it. Thank you.`) });
  if (!posted && blocked.length > 0) pills.push({ id: "hold", label: "Hold posting", icon: Hand, run: () => ask("Hold posting", "Posting is on hold for the invoices that need input; the ready ones can still be posted.") });

  const submit = () => {
    const q = input.trim();
    if (!q) return;
    setInput("");
    const l = q.toLowerCase();
    const reply = /post|erp/.test(l) ? advice.text : /why|explain|differ|reason/.test(l) ? `${fmtInrFull(p.remaining)} unmatched. ${blocked[0]?.rule ?? "Everything is matched."}` : `${name}: ${fmtInrFull(p.total)} received, ${p.status}. ${advice.text}`;
    setMsgs((m) => [...m, { role: "user", text: q }, { role: "ai", text: reply }]);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
        <div className="rounded-xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
          <div className="flex items-start justify-between gap-2">
            <p style={{ fontSize: 13, fontWeight: 600 }}>{name}</p>
            <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.08em", color: "#a16207", background: "#fef3c7", border: "1px solid #fde68a", borderRadius: 4, padding: "1px 6px" }}>PROTOTYPE</span>
          </div>
          <p style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 2 }}>Payment {p.reference} · {p.mode}</p>
          <div className="flex gap-1.5 flex-wrap mt-2"><ReconBadge status={p.status} />{posted && <PostingBadge status="Posted" />}</div>
          <div className="grid grid-cols-3 gap-2 mt-3">
            {[["Received", p.total], ["Matched", p.matched], ["Remaining", p.remaining]].map(([k, v]) => (
              <div key={k as string}><p style={lbl}>{k}</p><p style={{ fontSize: 12.5, fontWeight: 600, marginTop: 2 }}>{fmtInrFull(v as number)}</p></div>
            ))}
          </div>
          <p className="mt-3 rounded-lg px-3 py-2" style={{ fontSize: 12.5, lineHeight: 1.5, background: `${toneColor}12`, borderLeft: `3px solid ${toneColor}` }}>{advice.text}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {pills.map((pl) => {
            const Icon = pl.icon;
            return (
              <button key={pl.id} onClick={pl.run} className="flex items-center gap-1.5 rounded-full" style={{ fontSize: 12, fontWeight: 500, padding: "6px 12px", color: "#4f6ef7", border: "1px solid rgba(79,110,247,0.5)", background: "none", cursor: "pointer" }}>
                <Icon size={13} /> {pl.label}
              </button>
            );
          })}
        </div>

        <div ref={reviewRef} className="rounded-xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
          <p style={lbl}>Review before posting</p>
          <div className="mt-2 flex flex-col">
            {p.lines.length === 0 && <p style={{ fontSize: 12, color: "var(--muted-foreground)" }}>No invoices linked to this payment.</p>}
            {p.lines.map((l) => {
              const ok = canPost(l.inv).ok;
              return (
                <div key={l.inv.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                  <div className="flex items-center justify-between gap-2" style={{ fontSize: 12 }}>
                    <span style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>{l.inv.invoiceNo}</span>
                    <b>{fmtInrFull(l.net)}</b>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span style={{ fontSize: 11.5, color: ok || l.posting === "Posted" ? "var(--muted-foreground)" : "#e54d4d" }}>{l.posting === "Posted" ? `Posted ${l.erpDoc}` : l.rule}</span>
                    <ReconBadge status={l.inv.recon} />
                  </div>
                </div>
              );
            })}
          </div>
          {!posted && eligible.length > 0 && (
            <label className="flex items-start gap-2 mt-3" style={{ fontSize: 12, cursor: "pointer" }}>
              <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} style={{ marginTop: 2 }} />
              <span>I have reviewed the payment, the matched invoices and their linked records.</span>
            </label>
          )}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <button onClick={() => setDlg(true)} disabled={!canRun} className="flex items-center gap-1.5" style={{ ...btn(true), opacity: canRun ? 1 : 0.4, cursor: canRun ? "pointer" : "not-allowed" }}>
              <ArrowUpFromLine size={13} /> Post {eligible.length || ""} to ERP
            </button>
            {!posted && !canRun && <span style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}>{eligible.length === 0 ? "No invoice on this payment can be posted yet." : "Confirm that you have reviewed the details first."}</span>}
            {posted && <span className="flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a" }}><CheckCircle2 size={13} /> All posted</span>}
            {canRun && <span className="flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a" }}><ShieldCheck size={13} /> Ready to post</span>}
          </div>
        </div>

        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "self-end" : "self-start"} style={{ maxWidth: "88%" }}>
            <p className="rounded-xl px-3 py-2" style={{ fontSize: 12.5, lineHeight: 1.5, whiteSpace: "pre-wrap", background: m.role === "user" ? "var(--foreground)" : "var(--secondary)", color: m.role === "user" ? "var(--background)" : "var(--foreground)" }}>{m.text}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="flex items-center gap-2 px-4 py-3" style={{ borderTop: "1px solid var(--border)" }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} placeholder="Ask about this payment…" className="flex-1 rounded-lg px-3 py-2" style={{ fontSize: 13, border: "1px solid var(--border)", background: "var(--input-background)", color: "var(--foreground)" }} />
        <button onClick={submit} aria-label="Send" className="flex items-center justify-center rounded-lg" style={{ width: 36, height: 36, border: "none", background: input.trim() ? "var(--foreground)" : "var(--secondary)", color: input.trim() ? "var(--background)" : "var(--muted-foreground)", cursor: "pointer" }}><ArrowUp size={15} /></button>
      </div>

      {dlg && (
        <Modal title="Post to ERP" onClose={() => setDlg(false)}>
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>{eligible.length} invoice{eligible.length === 1 ? "" : "s"} from payment {p.reference} will be posted.</p>
          <div>
            {eligible.map((l) => (
              <div key={l.inv.id} className="flex justify-between" style={{ fontSize: 12.5, padding: "5px 0", borderBottom: "1px solid var(--border)" }}>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.5 }}>{l.inv.invoiceNo}</span><b>{fmtInrFull(getReconciliation(l.inv).matchedTotal || l.net)}</b>
              </div>
            ))}
          </div>
          <div className="flex justify-between" style={{ fontSize: 13 }}><span>Amount to post</span><b>{fmtInrFull(eligibleTotal)}</b></div>
          {blocked.length > 0 && <p style={{ fontSize: 12, color: "#f59e0b" }}>{blocked.length} invoice{blocked.length === 1 ? "" : "s"} stay on hold and are not posted.</p>}
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(false)} style={btn(false)}>Cancel</button>
            <button onClick={() => { eligible.forEach((l) => postToErp(l.inv)); setDlg(false); setReviewed(false); }} style={btn(true)}>Confirm and post</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
