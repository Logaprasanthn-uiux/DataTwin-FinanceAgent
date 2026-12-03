import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../components/ui/dialog";
import { getCatalogVendor } from "./catalog";
import { formatMoney, quotationTotals } from "./quotes";
import * as store from "./rfqStore";
import { PrimaryButton, SecondaryButton } from "./rfqUi";
import type { Quotation, Rfq } from "./types";

interface Props {
  rfq: Rfq;
  quotation: Quotation | null;
  onClose: () => void;
}

const th: React.CSSProperties = { padding: "6px 10px", textAlign: "left", fontSize: 10.5, fontWeight: 500, color: "var(--muted-foreground)", fontFamily: "var(--font-mono)", letterSpacing: "0.06em" };
const td: React.CSSProperties = { padding: "7px 10px", fontSize: 12.5 };

/** One confirmation used from the quotation card, detail page and comparison. */
export function ApproveDialog({ rfq, quotation, onClose }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [createdPo, setCreatedPo] = useState<string | null>(null);
  if (!quotation) return null;
  const vendor = getCatalogVendor(quotation.vendorId)?.name ?? quotation.vendorId;
  const totals = quotationTotals(rfq, quotation);
  const m = (n: number) => formatMoney(n, rfq.currency);

  const specCounts = (itemId: string) => {
    const specs = quotation.lines.find((l) => l.rfqItemId === itemId)?.specs ?? [];
    return {
      match: specs.filter((s) => s.match === "match").length,
      partial: specs.filter((s) => s.match === "partial").length,
      deviation: specs.filter((s) => s.match === "deviation").length,
    };
  };

  const run = () => {
    const res = store.approveQuotation(rfq.id, quotation.id, "user");
    if (res.ok === false) { setError(res.error); return; }
    setError(null);
    setCreatedPo(res.data.poId);
  };

  const close = () => { setError(null); setCreatedPo(null); onClose(); };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent style={{ maxWidth: 720 }}>
        {createdPo ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><CheckCircle2 size={18} style={{ color: "#10b981" }} />{vendor} approved</DialogTitle>
              <DialogDescription>
                Purchase order <strong style={{ color: "var(--foreground)", fontFamily: "var(--font-mono)" }}>{createdPo}</strong> was created as a draft from this quotation.
                Find it under Purchase Orders; it is linked to {rfq.id}.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter><PrimaryButton onClick={close}>Done</PrimaryButton></DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Approve {vendor}</DialogTitle>
              <DialogDescription>
                Review the quotation for {rfq.id}{rfq.title ? ` · ${rfq.title}` : ""}. Approving applies only to this vendor; other quotations are not affected.
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-4 gap-3 rounded-lg p-3" style={{ background: "var(--muted)" }}>
              {[
                ["Total (incl. GST)", m(totals.total)],
                ["Delivery", `${quotation.deliveryDays} days`],
                ["Warranty", quotation.warranty || "—"],
                ["Payment terms", quotation.paymentTerms || "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-col gap-0.5">
                  <span style={{ fontSize: 10.5, color: "var(--muted-foreground)" }}>{k}</span>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{v}</span>
                </div>
              ))}
            </div>

            <div className="rounded-lg overflow-x-auto" style={{ border: "1px solid var(--border)" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--border)" }}>
                    {["ITEM", "QTY", "UNIT PRICE", "GST", "AMOUNT", "SPECS"].map((h) => <th key={h} style={th}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {totals.lines.map((l) => {
                    const item = rfq.items.find((i) => i.id === l.rfqItemId);
                    const c = specCounts(l.rfqItemId);
                    return (
                      <tr key={l.rfqItemId} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ ...td, fontWeight: 500 }}>{item?.name}</td>
                        <td style={td}>{l.quantity} {item?.unit}</td>
                        <td style={td}>{m(l.unitPrice)}</td>
                        <td style={td}>{l.gstRate}%</td>
                        <td style={td}>{m(l.total)}</td>
                        <td style={{ ...td, fontSize: 11.5 }}>
                          <span style={{ color: "#10b981" }}>{c.match} match</span>
                          {c.partial > 0 && <span style={{ color: "#f59e0b" }}> · {c.partial} partial</span>}
                          {c.deviation > 0 && <span style={{ color: "#ef4444" }}> · {c.deviation} deviation</span>}
                        </td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td colSpan={4} style={{ ...td, textAlign: "right", color: "var(--muted-foreground)" }}>Subtotal {m(totals.subtotal)} · GST {m(totals.gst)}</td>
                    <td colSpan={2} style={{ ...td, fontWeight: 600 }}>{m(totals.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-1" style={{ fontSize: 12.5 }}>
              <span><span style={{ color: "var(--muted-foreground)" }}>Company: </span>{rfq.company}</span>
              <span><span style={{ color: "var(--muted-foreground)" }}>Delivery location: </span>{rfq.deliveryLocation || "—"}</span>
              {quotation.remarks && <span><span style={{ color: "var(--muted-foreground)" }}>Vendor remarks: </span>{quotation.remarks}</span>}
            </div>
            <p style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}>
              Approving raises a draft purchase order with these items, quoted specifications and terms, and links it to this RFQ.
            </p>

            {error && <p style={{ fontSize: 12.5, color: "#ef4444" }}>{error}</p>}
            <DialogFooter>
              <SecondaryButton onClick={close}>Cancel</SecondaryButton>
              <PrimaryButton onClick={run}>Approve &amp; create PO</PrimaryButton>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
