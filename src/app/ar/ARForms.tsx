import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { FilePlus2, FileMinus2, Plus, Trash2, X } from "lucide-react";
import { useActivity } from "../contexts";
import {
  addCreditNote, addCustomer, addInvoice, arVersion, customerOpenInvoices, fmtInrFull, getActiveForm, getCustomer, getCustomers, lineTotal,
  openForm, outstandingNow, subscribeAr, type InvoiceLine,
} from "./arStore";
import { iso, today } from "./seed";

const input: React.CSSProperties = {
  fontSize: 13, border: "1px solid var(--border)", background: "var(--input-background)", color: "var(--foreground)", borderRadius: 8, padding: "7px 10px", width: "100%",
};
const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4, display: "block" };
const primary = (on = true): React.CSSProperties => ({ fontSize: 12, fontWeight: 500, borderRadius: 8, padding: "7px 14px", border: "none", background: "var(--foreground)", color: "var(--background)", cursor: on ? "pointer" : "not-allowed", opacity: on ? 1 : 0.4 });
const ghost: React.CSSProperties = { fontSize: 12, fontWeight: 500, borderRadius: 8, padding: "7px 14px", border: "1px solid var(--border)", background: "none", color: "var(--foreground)", cursor: "pointer" };

function Modal({ title, width = 640, onClose, children }: { title: string; width?: number; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.35)", zIndex: 1100 }} onClick={onClose}>
      <div className="rounded-xl flex flex-col" style={{ background: "var(--card)", border: "1px solid var(--border)", width, maxWidth: "94vw", maxHeight: "90vh" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5" style={{ height: 52, borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}><X size={16} /></button>
        </div>
        <div className="p-5 overflow-auto flex flex-col gap-4">{children}</div>
      </div>
    </div>
  );
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <div><span style={lbl}>{label}</span>{children}</div>;

const STATES = ["Tamil Nadu", "Maharashtra", "Karnataka", "Delhi", "Gujarat", "Telangana", "West Bengal"];

function CustomerForm({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [gstin, setGstin] = useState("");
  const [state, setState] = useState(STATES[0]);
  const [terms, setTerms] = useState(30);
  const gstOk = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstin.trim().toUpperCase());
  const ok = name.trim().length > 1 && gstOk;
  return (
    <Modal title="New customer" width={480} onClose={onClose}>
      <Field label="Customer name"><input style={input} value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      <Field label="GST number">
        <input style={{ ...input, fontFamily: "var(--font-mono)", borderColor: gstin && !gstOk ? "#e54d4d" : "var(--border)" }} value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="33AABCA1234F1Z5" />
        {gstin && !gstOk && <span style={{ fontSize: 11, color: "#e54d4d" }}>Enter a valid 15-character GSTIN.</span>}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="State"><select style={input} value={state} onChange={(e) => setState(e.target.value)}>{STATES.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Payment terms (days)"><input style={input} type="number" min={0} value={terms} onChange={(e) => setTerms(Number(e.target.value))} /></Field>
      </div>
      <div className="flex justify-end gap-2">
        <button style={ghost} onClick={onClose}>Cancel</button>
        <button style={primary(ok)} disabled={!ok} onClick={() => { addCustomer({ name, gstin, state, termDays: terms }); onClose(); }}>Create customer</button>
      </div>
    </Modal>
  );
}

function InvoiceForm({ onClose }: { onClose: () => void }) {
  const customers = getCustomers();
  const [customerId, setCustomerId] = useState(customers[0].id);
  const customer = getCustomer(customerId);
  const [date, setDate] = useState(iso(today()));
  const [terms, setTerms] = useState(customer?.termDays ?? 30);
  useEffect(() => { setTerms(customer?.termDays ?? 30); }, [customerId]); // terms follow the customer
  const [lines, setLines] = useState<InvoiceLine[]>([{ description: "", qty: 1, rate: 0, gstPct: 18 }]);
  const due = iso(new Date(Date.parse(date) + terms * 86400000));
  const set = (i: number, patch: Partial<InvoiceLine>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const sub = lines.reduce((s, l) => s + l.qty * l.rate, 0);
  const total = lines.reduce((s, l) => s + lineTotal(l), 0);
  const ok = lines.length > 0 && lines.every((l) => l.description.trim() && l.qty > 0 && l.rate > 0);

  return (
    <Modal title="New invoice" width={760} onClose={onClose}>
      <div className="grid grid-cols-4 gap-3">
        <div style={{ gridColumn: "span 2" }}>
          <Field label="Customer"><select style={input} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <p style={{ fontSize: 11, color: "var(--muted-foreground)", marginTop: 4, fontFamily: "var(--font-mono)" }}>{customer?.gstin}</p>
        </div>
        <Field label="Invoice date"><input style={input} type="date" value={date} max={iso(today())} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
        <Field label="Terms (days)"><input style={input} type="number" min={0} value={terms} onChange={(e) => setTerms(Number(e.target.value))} /></Field>
      </div>
      <p style={{ fontSize: 12, color: "var(--muted-foreground)" }}>Due date <b style={{ color: "var(--foreground)" }}>{due}</b></p>

      <div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 70px 100px 80px 100px 28px", ...{ marginBottom: 4 } }}>
          {["Description", "Qty", "Rate", "GST %", "Amount", ""].map((h) => <span key={h} style={lbl}>{h}</span>)}
        </div>
        {lines.map((l, i) => (
          <div key={i} className="grid gap-2 items-center" style={{ gridTemplateColumns: "1fr 70px 100px 80px 100px 28px", marginBottom: 6 }}>
            <input style={input} value={l.description} placeholder="Item or service" onChange={(e) => set(i, { description: e.target.value })} />
            <input style={input} type="number" min={1} value={l.qty} onChange={(e) => set(i, { qty: Number(e.target.value) })} />
            <input style={input} type="number" min={0} value={l.rate || ""} onChange={(e) => set(i, { rate: Number(e.target.value) })} />
            <select style={input} value={l.gstPct} onChange={(e) => set(i, { gstPct: Number(e.target.value) })}>{[0, 5, 12, 18, 28].map((g) => <option key={g} value={g}>{g}%</option>)}</select>
            <span style={{ fontSize: 13, textAlign: "right" }}>{fmtInrFull(Math.round(lineTotal(l)))}</span>
            <button disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))} title="Remove line" style={{ background: "none", border: "none", cursor: lines.length === 1 ? "not-allowed" : "pointer", color: "var(--muted-foreground)", opacity: lines.length === 1 ? 0.3 : 1 }}><Trash2 size={14} /></button>
          </div>
        ))}
        <button onClick={() => setLines((ls) => [...ls, { description: "", qty: 1, rate: 0, gstPct: 18 }])} className="flex items-center gap-1" style={{ background: "none", border: "none", color: "#6b8cff", fontSize: 12, cursor: "pointer", padding: 0 }}><Plus size={13} /> Add line</button>
      </div>

      <div className="flex flex-col items-end gap-1" style={{ fontSize: 13 }}>
        <span style={{ color: "var(--muted-foreground)" }}>Subtotal {fmtInrFull(Math.round(sub))}</span>
        <span style={{ color: "var(--muted-foreground)" }}>GST {fmtInrFull(Math.round(total - sub))}</span>
        <b style={{ fontSize: 15 }}>Total {fmtInrFull(Math.round(total))}</b>
      </div>
      <div className="flex justify-end gap-2">
        <button style={ghost} onClick={onClose}>Cancel</button>
        <button style={primary(ok)} disabled={!ok} onClick={() => { addInvoice({ customerId, invoiceDate: date, termDays: terms, lines }); onClose(); }}>Create invoice</button>
      </div>
    </Modal>
  );
}

const REASONS = ["Goods returned", "Price difference", "Quality issue", "Discount allowed", "Billing error"];

function CreditNoteForm({ onClose }: { onClose: () => void }) {
  const customers = useMemo(() => getCustomers().filter((c) => customerOpenInvoices(c.id).length > 0), []);
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const invoices = customerOpenInvoices(customerId);
  const [invoiceId, setInvoiceId] = useState(invoices[0]?.id ?? "");
  useEffect(() => { setInvoiceId(customerOpenInvoices(customerId)[0]?.id ?? ""); }, [customerId]);
  const inv = invoices.find((i) => i.id === invoiceId);
  const max = inv ? outstandingNow(inv) : 0;
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState(REASONS[0]);
  const ok = !!inv && amount > 0 && amount <= max;

  return (
    <Modal title="New credit note" width={520} onClose={onClose}>
      <Field label="Customer"><select style={input} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Against invoice">
        <select style={input} value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)}>
          {invoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNo} · open {fmtInrFull(outstandingNow(i))}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Reason"><select style={input} value={reason} onChange={(e) => setReason(e.target.value)}>{REASONS.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Credit amount">
          <input style={{ ...input, borderColor: amount > max ? "#e54d4d" : "var(--border)" }} type="number" min={0} value={amount || ""} onChange={(e) => setAmount(Number(e.target.value))} />
          <span style={{ fontSize: 11, color: amount > max ? "#e54d4d" : "var(--muted-foreground)" }}>Up to {fmtInrFull(max)}</span>
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <button style={ghost} onClick={onClose}>Cancel</button>
        <button style={primary(ok)} disabled={!ok} onClick={() => { addCreditNote(invoiceId, amount, reason); onClose(); }}>Issue credit note</button>
      </div>
    </Modal>
  );
}

/** Mount once per page: renders whichever form is requested. */
export function ARFormHost() {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const kind = getActiveForm();
  const close = () => openForm(null);
  if (kind === "customer") return <CustomerForm onClose={close} />;
  if (kind === "invoice") return <InvoiceForm onClose={close} />;
  if (kind === "creditNote") return <CreditNoteForm onClose={close} />;
  return null;
}

/** Header buttons for the AR pages. */
export function useArHeaderActions() {
  const { setHeaderAction } = useActivity();
  useEffect(() => {
    if (!setHeaderAction) return;
    const b: React.CSSProperties = { fontSize: 12, fontWeight: 500, borderRadius: 8, padding: "6px 12px", cursor: "pointer", whiteSpace: "nowrap" };
    setHeaderAction(
      <div className="flex items-center gap-2">
        <button onClick={() => openForm("creditNote")} className="flex items-center gap-1.5" style={{ ...b, border: "1px solid var(--border)", background: "none", color: "var(--foreground)" }}><FileMinus2 size={13} /> New Credit Note</button>
        <button onClick={() => openForm("invoice")} className="flex items-center gap-1.5" style={{ ...b, border: "none", background: "var(--foreground)", color: "var(--background)" }}><FilePlus2 size={13} /> New Invoice</button>
      </div>,
    );
    return () => setHeaderAction(null);
  }, [setHeaderAction]);
}
