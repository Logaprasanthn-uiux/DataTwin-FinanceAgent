import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUp, ArrowUpFromLine, CheckCircle2, FileSearch, FileText, Hand, Landmark, Lock, Mail, Search, Send, ShieldCheck, Undo2 } from "lucide-react";
import { arVersion, canPost, customerOpenInvoices, fmtDate, fmtInrFull, getCustomer, getInvoices, getReconciliation, outstandingNow, postToErp, subscribeAr, toOpenInvoice } from "./arStore";
import { a26ByTds, accountBankReceipt, adjustOnAccount, bankByContext, bankUnapplied, bookTax, certByA26, clearBankReceipt, isNoPo, linkedPo, linkPo, onAccBySap, onAccUnadjusted, poCandidates, taxByContext, type A26Row, type TdsRow } from "./openItems";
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
  const noPo = isNoPo(inv);
  const poDone = linkedPo(inv);
  const cands = useMemo(() => poCandidates(inv), [inv]);
  const [poPick, setPoPick] = useState(cands[0].po);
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
  if (noPo) pills.unshift({ id: "po", label: "Find purchase order", icon: Search, run: () => ask("Find purchase order", `${cands.length} purchase orders from ${cname} are close to ${inv.invoiceNo}. ${cands[0].po} matches on value and date, so I suggest linking it (see the Purchase order card below).`) });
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

        {(noPo || poDone) && (
          <div className="rounded-xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
            <p style={lbl}>Purchase order</p>
            {poDone ? (
              <p className="flex items-center gap-1.5 mt-2" style={{ fontSize: 12.5, color: "#16a34a" }}><CheckCircle2 size={14} /> {poDone === "EXCEPTION" ? "Approved without a purchase order" : `Linked to ${poDone}`}. This invoice has left the Open Items invoice list.</p>
            ) : (
              <>
                <p style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 6 }}>No purchase order is linked, so this invoice sits under Open Items. Pick the PO it belongs to.</p>
                <div className="mt-2 flex flex-col">
                  {cands.map((c) => (
                    <label key={c.po} className="flex items-start gap-2" style={{ padding: "7px 0", borderBottom: "1px solid var(--border)", cursor: "pointer", fontSize: 12 }}>
                      <input type="radio" name="po" checked={poPick === c.po} onChange={() => setPoPick(c.po)} style={{ marginTop: 3 }} />
                      <span className="flex-1 min-w-0">
                        <span className="flex justify-between gap-2"><span style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>{c.po}</span><span style={{ fontWeight: 600, color: c.match === "Exact" ? "#16a34a" : c.match === "Close" ? "#f59e0b" : "#888896" }}>{c.match} match</span></span>
                        <span className="flex justify-between gap-2" style={{ color: "var(--muted-foreground)", fontSize: 11.5 }}><span>{fmtDate(c.date)}</span><span>{fmtInrFull(c.amount)}</span></span>
                        <span style={{ color: "var(--muted-foreground)", fontSize: 11.5 }}>{c.note}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="flex items-center gap-2 mt-3 flex-wrap">
                  <button onClick={() => linkPo(inv.id, poPick)} className="flex items-center gap-1.5" style={btn(true)}>Link {poPick}</button>
                  <button onClick={() => linkPo(inv.id, "EXCEPTION")} style={btn(false)} title="Use for services or one-off sales that never had a PO">Approve without PO</button>
                </div>
              </>
            )}
          </div>
        )}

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

// ---------- Workbench for a receipt from Open Items (Bank or On Account) ----------

type ReceiptView = {
  kind: "Bank" | "On Account";
  id: string;
  title: string;
  customerId: string;
  reference: string;
  source: string;
  amount: number; // what is left to clear
  total: number;
  accounted: boolean;
  chips: string[];
};

function receiptView(key: string): ReceiptView | undefined {
  const b = bankByContext(key);
  if (b) {
    const c = getCustomer(b.customerId);
    return { kind: "Bank", id: b.id, title: c?.name ?? b.description, customerId: b.customerId, reference: b.ref, source: "Bank statement", amount: bankUnapplied(b), total: b.credit, accounted: b.accounted, chips: [b.accounted ? "Accounted" : "Not accounted", b.applied >= b.credit ? "Cash applied" : b.applied > 0 ? "Partly applied" : "Not applied"] };
  }
  const o = onAccBySap(key);
  if (o) return { kind: "On Account", id: o.id, title: o.customer, customerId: o.customerId, reference: o.sapDoc, source: o.source, amount: onAccUnadjusted(o), total: o.gross, accounted: true, chips: ["On Account", onAccUnadjusted(o) === 0 ? "Fully adjusted" : "Unadjusted"] };
  return undefined;
}

export function ARReceiptWorkbench({ receiptKey }: { receiptKey: string }) {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const r = receiptView(receiptKey);
  if (!r) return <div className="p-4" style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>Receipt {receiptKey} was not found.</div>;
  return <ReceiptWorkbench key={r.id} r={r} />;
}

function ReceiptWorkbench({ r }: { r: ReceiptView }) {
  const cands = customerOpenInvoices(r.customerId).sort((a, b) => a.dueDate.localeCompare(b.dueDate)); // oldest due first
  const [picked, setPicked] = useState<string[]>(() => cands.map((c) => c.id));
  const [reviewed, setReviewed] = useState(false);
  const [dlg, setDlg] = useState<"clear" | "account" | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (msgs.length) endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  // allocate oldest-first across the ticked invoices, up to what is left on the receipt
  let left = r.amount;
  const allocs = cands.filter((c) => picked.includes(c.id)).flatMap((c) => {
    const take = Math.min(left, outstandingNow(c));
    if (take <= 0) return [];
    left -= take;
    return [{ invoiceId: c.id, amount: take, inv: c }];
  });
  const allocTotal = allocs.reduce((s, a) => s + a.amount, 0);
  const name = r.title;
  const done = r.amount === 0 && r.accounted;
  const canClear = allocs.length > 0 && reviewed && r.amount > 0;
  const canAccount = !r.accounted && reviewed;

  const advice = (() => {
    if (done) return { tone: "ok", text: "This receipt is fully accounted and cash-applied. Nothing left to do." };
    if (cands.length === 0) return { tone: "warn", text: r.accounted ? `No open invoice for ${name}. The receipt stays On Account until one is raised or the customer says what it covers.` : `No open invoice for ${name}. Post the receipt accounting only, so it is booked in SAP and waits On Account.` };
    const rest = r.amount - Math.min(r.amount, cands.reduce((s, c) => s + outstandingNow(c), 0));
    return { tone: "ok", text: `Recommended: post with clearing. ${fmtInrFull(allocTotal)} clears ${allocs.length} invoice${allocs.length === 1 ? "" : "s"} for ${name}, oldest due first${rest > 0 ? `; ${fmtInrFull(rest)} stays On Account` : ""}.${r.accounted ? "" : " The receipt is not accounted yet, and clearing does both in one step."}` };
  })();
  const toneColor = advice.tone === "ok" ? "#16a34a" : "#f59e0b";

  const ask = (label: string, reply: string) => setMsgs((m) => [...m, { role: "user", text: label }, { role: "ai", text: reply }]);
  const pills: Pill[] = [];
  if (!done && cands.length > 0) pills.push({ id: "clear", label: "Post with clearing", icon: ArrowUpFromLine, run: () => (canClear ? setDlg("clear") : ask("Post with clearing", reviewed ? "Tick at least one invoice first." : "Review the invoices below and tick the confirmation first.")) });
  if (!r.accounted) pills.push({ id: "acc", label: "Account receipt only", icon: Landmark, run: () => (canAccount ? setDlg("account") : ask("Account receipt only", "Tick the confirmation first. This books the receipt in SAP and leaves it On Account.")) });
  pills.push({ id: "find", label: "Search AR Inbox", icon: Search, run: () => ask("Search AR Inbox", `Looking in the AR Inbox for a payment notice from ${name} that matches ${r.reference} (${fmtInrFull(r.total)}). The inbox only holds notices, so no email matched (mock).`) });
  pills.push({ id: "why", label: r.source === "Bank statement" ? "Explain this receipt" : `Explain ${r.source}`, icon: FileText, run: () => ask("Explain this receipt", `${fmtInrFull(r.total)} from ${name}, source: ${r.source}. ${r.source === "Bank statement" ? "It is a bank credit." : "It was reported without an email, so it can be linked straight to an invoice here."} ${fmtInrFull(r.amount)} is still to clear.`) });
  pills.push({ id: "mail", label: `Draft email to ${name.split(" ")[0]}`, icon: Mail, run: () => ask(`Draft email to ${name}`, `Subject: Payment ${r.reference} · ${fmtInrFull(r.total)}\n\nHello, we received ${fmtInrFull(r.total)} (${r.reference}). Please confirm which invoices it covers so we can allocate it. Thank you.`) });

  const submit = () => {
    const q = input.trim();
    if (!q) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", text: q }, { role: "ai", text: /post|clear|erp/i.test(q) ? advice.text : `${name}: ${fmtInrFull(r.total)}, ${r.chips.join(", ")}. ${advice.text}` }]);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
        <div className="rounded-xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
          <div className="flex items-start justify-between gap-2">
            <p style={{ fontSize: 13, fontWeight: 600 }}>{name}</p>
            <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.08em", color: "#a16207", background: "#fef3c7", border: "1px solid #fde68a", borderRadius: 4, padding: "1px 6px" }}>PROTOTYPE</span>
          </div>
          <p style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 2 }}>{r.kind} receipt {r.reference} · {r.source}</p>
          <div className="flex gap-1.5 flex-wrap mt-2">{r.chips.map((c) => <span key={c} className="rounded-full px-2 py-0.5" style={{ fontSize: 11, fontWeight: 600, background: "var(--secondary)", color: "var(--foreground)" }}>{c}</span>)}</div>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <div><p style={lbl}>Receipt</p><p style={{ fontSize: 12.5, fontWeight: 600, marginTop: 2 }}>{fmtInrFull(r.total)}</p></div>
            <div><p style={lbl}>Left to clear</p><p style={{ fontSize: 12.5, fontWeight: 600, marginTop: 2 }}>{fmtInrFull(r.amount)}</p></div>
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

        {!done && (
          <div className="rounded-xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
            <p style={lbl}>Clear against open invoices</p>
            {cands.length === 0 ? (
              <p style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 8 }}>No open invoice for this customer.</p>
            ) : (
              <div className="mt-2 flex flex-col">
                {cands.map((c) => {
                  const on = picked.includes(c.id);
                  const a = allocs.find((x) => x.invoiceId === c.id);
                  return (
                    <label key={c.id} className="flex items-start gap-2" style={{ padding: "7px 0", borderBottom: "1px solid var(--border)", cursor: "pointer", fontSize: 12 }}>
                      <input type="checkbox" checked={on} onChange={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))} style={{ marginTop: 2 }} />
                      <span className="flex-1 min-w-0">
                        <span className="flex justify-between gap-2"><span style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>{c.invoiceNo}</span><span>Open {fmtInrFull(outstandingNow(c))}</span></span>
                        <span className="flex justify-between gap-2" style={{ color: "var(--muted-foreground)", fontSize: 11.5 }}><span>Due {fmtDate(c.dueDate)}</span><span style={{ color: a ? "#16a34a" : undefined, fontWeight: a ? 600 : 400 }}>{a ? `Clears ${fmtInrFull(a.amount)}` : on ? "Receipt used up" : "Not selected"}</span></span>
                      </span>
                    </label>
                  );
                })}
                <p className="flex justify-between" style={{ fontSize: 12, marginTop: 8 }}><span style={{ color: "var(--muted-foreground)" }}>Allocated</span><b>{fmtInrFull(allocTotal)} of {fmtInrFull(r.amount)}</b></p>
              </div>
            )}
            <label className="flex items-start gap-2 mt-3" style={{ fontSize: 12, cursor: "pointer" }}>
              <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} style={{ marginTop: 2 }} />
              <span>I have reviewed the receipt and the invoices it will clear.</span>
            </label>
            <div className="flex items-center gap-2 mt-3 flex-wrap">
              {cands.length > 0 && (
                <button onClick={() => setDlg("clear")} disabled={!canClear} className="flex items-center gap-1.5" style={{ ...btn(true), opacity: canClear ? 1 : 0.4, cursor: canClear ? "pointer" : "not-allowed" }}>
                  <ArrowUpFromLine size={13} /> Post with clearing
                </button>
              )}
              {!r.accounted && (
                <button onClick={() => setDlg("account")} disabled={!canAccount} className="flex items-center gap-1.5" style={{ ...btn(false), opacity: canAccount ? 1 : 0.4, cursor: canAccount ? "pointer" : "not-allowed" }}>
                  <Landmark size={13} /> Account receipt only
                </button>
              )}
            </div>
          </div>
        )}
        {done && <p className="flex items-center gap-1.5" style={{ fontSize: 12.5, color: "#16a34a" }}><CheckCircle2 size={14} /> Accounted and fully applied</p>}

        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "self-end" : "self-start"} style={{ maxWidth: "88%" }}>
            <p className="rounded-xl px-3 py-2" style={{ fontSize: 12.5, lineHeight: 1.5, whiteSpace: "pre-wrap", background: m.role === "user" ? "var(--foreground)" : "var(--secondary)", color: m.role === "user" ? "var(--background)" : "var(--foreground)" }}>{m.text}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="flex items-center gap-2 px-4 py-3" style={{ borderTop: "1px solid var(--border)" }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} placeholder="Ask about this receipt…" className="flex-1 rounded-lg px-3 py-2" style={{ fontSize: 13, border: "1px solid var(--border)", background: "var(--input-background)", color: "var(--foreground)" }} />
        <button onClick={submit} aria-label="Send" className="flex items-center justify-center rounded-lg" style={{ width: 36, height: 36, border: "none", background: input.trim() ? "var(--foreground)" : "var(--secondary)", color: input.trim() ? "var(--background)" : "var(--muted-foreground)", cursor: "pointer" }}><ArrowUp size={15} /></button>
      </div>

      {dlg === "clear" && (
        <Modal title="Post with clearing" onClose={() => setDlg(null)}>
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>{r.reference} is {r.accounted ? "already accounted; it will now be cleared" : "accounted in SAP and cleared"} against these invoices.</p>
          <div>
            {allocs.map((a) => (
              <div key={a.invoiceId} className="flex justify-between" style={{ fontSize: 12.5, padding: "5px 0", borderBottom: "1px solid var(--border)" }}>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.5 }}>{a.inv.invoiceNo}</span><b>{fmtInrFull(a.amount)}</b>
              </div>
            ))}
          </div>
          <div className="flex justify-between" style={{ fontSize: 13 }}><span>Total cleared</span><b>{fmtInrFull(allocTotal)}</b></div>
          {r.amount - allocTotal > 0 && <p style={{ fontSize: 12, color: "#f59e0b" }}>{fmtInrFull(r.amount - allocTotal)} stays {r.kind === "Bank" ? "on the receipt (not cash-applied)" : "unadjusted"}.</p>}
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(null)} style={btn(false)}>Cancel</button>
            <button onClick={() => { const al = allocs.map((a) => ({ invoiceId: a.invoiceId, amount: a.amount })); if (r.kind === "Bank") clearBankReceipt(r.id, al); else adjustOnAccount(r.id, al); setDlg(null); setReviewed(false); }} style={btn(true)}>Confirm and post</button>
          </div>
        </Modal>
      )}
      {dlg === "account" && (
        <Modal title="Account receipt only" onClose={() => setDlg(null)}>
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>{r.reference} ({fmtInrFull(r.total)}) is booked in SAP and waits On Account. No invoice is cleared.</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(null)} style={btn(false)}>Cancel</button>
            <button onClick={() => { accountBankReceipt(r.id); setDlg(null); setReviewed(false); }} style={btn(true)}>Confirm and post</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---------- Workbench for a 26AS entry or a TDS certificate (Open Items) ----------

export function ARTaxWorkbench({ ctx }: { ctx: string }) {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const t = taxByContext(ctx);
  if (!t) return <div className="p-4" style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>Tax record {ctx} was not found.</div>;
  return <TaxWorkbench key={ctx} t={t} />;
}

function TaxWorkbench({ t }: { t: NonNullable<ReturnType<typeof taxByContext>> }) {
  const is26 = t.kind === "26AS";
  const a26 = is26 ? (t.row as A26Row) : a26ByTds(t.row as TdsRow);
  const cert = is26 ? certByA26(t.row as A26Row) : (t.row as TdsRow);
  const deductor = (t.row as A26Row | TdsRow).deductor;
  const tan = (t.row as A26Row | TdsRow).tan;
  const section = (t.row as A26Row | TdsRow).section;
  const customer = getCustomer((t.row as A26Row | TdsRow).customerId);
  const credited = a26?.amount; // what 26AS shows as credited
  const deducted = cert?.deducted;
  const bookable = credited !== undefined ? Math.min(credited, deducted ?? credited) : 0;
  const shortfall = credited !== undefined && deducted !== undefined ? Math.max(0, deducted - credited) : 0;
  const booked = (t.row as A26Row | TdsRow).booked;
  const [reviewed, setReviewed] = useState(false);
  const [dlg, setDlg] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (msgs.length) endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);
  const canRun = bookable > 0 && reviewed && !booked;
  const who = customer?.name ?? deductor;

  const advice = (() => {
    if (booked) return { tone: "ok", text: "This TDS credit is already booked as receivable. Nothing left to do." };
    if (credited === undefined) return { tone: "bad", text: `Do not book yet. Certificate ${cert?.certNo} is not credited in 26AS, so the department does not show ${fmtInrFull(deducted ?? 0)} as deposited. Ask ${deductor} for proof of deposit, or check again after their next quarterly filing.` };
    if (!cert) return { tone: "ok", text: `Recommended: book ${fmtInrFull(bookable)} from 26AS. It is the department's own record, so it is safe to book now. Request the Form 16A from ${who} in parallel to complete the file.` };
    if (shortfall > 0) return { tone: "warn", text: `Recommended: book the credited ${fmtInrFull(bookable)} only. The certificate says ${fmtInrFull(deducted ?? 0)} was deducted, but 26AS credits ${fmtInrFull(credited)}. The ${fmtInrFull(shortfall)} shortfall is for ${deductor} to deposit or correct; claim it from them, not from the books.` };
    return { tone: "ok", text: `Recommended: book ${fmtInrFull(bookable)} as TDS receivable. Certificate ${cert.certNo} matches the 26AS credit exactly.` };
  })();
  const toneColor = advice.tone === "ok" ? "#16a34a" : advice.tone === "warn" ? "#f59e0b" : "#e54d4d";

  const ask = (label: string, reply: string) => setMsgs((m) => [...m, { role: "user", text: label }, { role: "ai", text: reply }]);
  const pills: Pill[] = [];
  if (!booked && bookable > 0) pills.push({ id: "book", label: `Book TDS receivable ${fmtInrFull(bookable)}`, icon: ArrowUpFromLine, run: () => (canRun ? setDlg(true) : ask("Book TDS receivable", "Tick the confirmation below first.")) });
  if (!cert) pills.push({ id: "16a", label: "Request Form 16A", icon: FileSearch, run: () => ask("Request Form 16A", `Drafted a request to ${who} for the Form 16A covering ${fmtInrFull(bookable)} (${section}, ${tan}). Logged in the activity trail (mock, not sent).`) });
  if (shortfall > 0) pills.push({ id: "fix", label: "Ask deductor to correct", icon: Send, run: () => ask("Ask deductor to correct", `Drafted a note to ${deductor}: the certificate shows ${fmtInrFull(deducted ?? 0)} but 26AS credits ${fmtInrFull(credited ?? 0)}. Please deposit the ${fmtInrFull(shortfall)} difference or reissue the certificate (mock, not sent).`) });
  if (credited === undefined) pills.push({ id: "q", label: "Query deductor", icon: Mail, run: () => ask("Query deductor", `Drafted a query to ${deductor} (${tan}) asking for the challan details for ${cert?.certNo} (mock, not sent).`) });
  pills.push({ id: "why", label: "Explain difference", icon: FileText, run: () => ask("Explain difference", credited === undefined ? "There is no 26AS entry for this certificate yet." : deducted === undefined ? "There is no certificate for this 26AS credit yet." : shortfall > 0 ? `Certificate: ${fmtInrFull(deducted)} deducted. 26AS: ${fmtInrFull(credited)} credited. Difference ${fmtInrFull(shortfall)}.` : "Certificate and 26AS agree: no difference.") });

  const submit = () => {
    const q = input.trim();
    if (!q) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", text: q }, { role: "ai", text: /book|post|erp/i.test(q) ? advice.text : `${deductor} · ${section}: ${advice.text}` }]);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
        <div className="rounded-xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
          <div className="flex items-start justify-between gap-2">
            <p style={{ fontSize: 13, fontWeight: 600 }}>{deductor}</p>
            <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.08em", color: "#a16207", background: "#fef3c7", border: "1px solid #fde68a", borderRadius: 4, padding: "1px 6px" }}>PROTOTYPE</span>
          </div>
          <p style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 2 }}>{is26 ? "26AS entry" : "TDS certificate"} · {section} · {tan}</p>
          <div className="flex gap-1.5 flex-wrap mt-2">
            {[booked ? "Booked" : "Not booked", cert ? "Certificate on file" : "No certificate", credited !== undefined ? "In 26AS" : "Not in 26AS"].map((c) => <span key={c} className="rounded-full px-2 py-0.5" style={{ fontSize: 11, fontWeight: 600, background: "var(--secondary)" }}>{c}</span>)}
          </div>
          <div className="grid grid-cols-3 gap-2 mt-3">
            {[["Deducted", deducted], ["26AS credit", credited], ["To book", booked ? 0 : bookable]].map(([k, v]) => (
              <div key={k as string}><p style={lbl}>{k}</p><p style={{ fontSize: 12.5, fontWeight: 600, marginTop: 2 }}>{v === undefined ? "—" : fmtInrFull(v as number)}</p></div>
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

        <div className="rounded-xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
          <p style={lbl}>Certificate vs 26AS</p>
          <div className="mt-2 flex flex-col">
            {[
              ["Certificate", cert ? cert.certNo : "None on file", deducted],
              ["26AS credit", a26 ? a26.ref : "Not credited", credited],
            ].map(([k, ref, v]) => (
              <div key={k as string} className="flex items-center justify-between gap-2" style={{ fontSize: 12, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                <span><b>{k as string}</b> · <span style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{ref as string}</span></span>
                <b>{v === undefined ? "—" : fmtInrFull(v as number)}</b>
              </div>
            ))}
            <div className="flex justify-between" style={{ fontSize: 12, padding: "6px 0" }}>
              <span style={{ color: "var(--muted-foreground)" }}>Difference</span>
              <b style={{ color: shortfall > 0 ? "#e54d4d" : "#16a34a" }}>{credited === undefined || deducted === undefined ? "—" : shortfall > 0 ? `${fmtInrFull(shortfall)} short` : "None"}</b>
            </div>
          </div>
          {!booked && (
            <label className="flex items-start gap-2 mt-3" style={{ fontSize: 12, cursor: "pointer" }}>
              <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} style={{ marginTop: 2 }} disabled={bookable === 0} />
              <span>I have reviewed the certificate, the 26AS credit and the amount to book.</span>
            </label>
          )}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <button onClick={() => setDlg(true)} disabled={!canRun} className="flex items-center gap-1.5" style={{ ...btn(true), opacity: canRun ? 1 : 0.4, cursor: canRun ? "pointer" : "not-allowed" }}>
              <ArrowUpFromLine size={13} /> Book TDS receivable
            </button>
            {booked && <span className="flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a" }}><CheckCircle2 size={13} /> Booked</span>}
            {!booked && bookable === 0 && <span style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}>Nothing can be booked until 26AS credits it.</span>}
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
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} placeholder="Ask about this TDS record…" className="flex-1 rounded-lg px-3 py-2" style={{ fontSize: 13, border: "1px solid var(--border)", background: "var(--input-background)", color: "var(--foreground)" }} />
        <button onClick={submit} aria-label="Send" className="flex items-center justify-center rounded-lg" style={{ width: 36, height: 36, border: "none", background: input.trim() ? "var(--foreground)" : "var(--secondary)", color: input.trim() ? "var(--background)" : "var(--muted-foreground)", cursor: "pointer" }}><ArrowUp size={15} /></button>
      </div>

      {dlg && (
        <Modal title="Book TDS receivable" onClose={() => setDlg(false)}>
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>{fmtInrFull(bookable)} of TDS deducted by {deductor} ({section}) is booked as receivable against {who}.</p>
          {shortfall > 0 && <p style={{ fontSize: 12, color: "#f59e0b" }}>The {fmtInrFull(shortfall)} shortfall is not booked; it stays a claim on the deductor.</p>}
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(false)} style={btn(false)}>Cancel</button>
            <button onClick={() => { bookTax(t.row.id); setDlg(false); setReviewed(false); }} style={btn(true)}>Confirm and book</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
