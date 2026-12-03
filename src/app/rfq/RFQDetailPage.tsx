import { useMemo, useState } from "react";
import { ArrowLeft, Building2, Pencil } from "lucide-react";
import { ApproveDialog } from "./ApproveDialog";
import { ComparativeView } from "./ComparativeView";
import { evaluateQuotations } from "./evaluation";
import { QuotationDetail } from "./QuotationDetail";
import { RFQHeaderSection, RFQItemsSection, RFQVendorsSection } from "./RFQReview";
import * as store from "./rfqStore";
import { LockedBadge, PrimaryButton, SectionCard, StatusBadge } from "./rfqUi";
import { VendorResponses } from "./VendorResponses";

interface Props {
  rfqId: string;
  initialTab?: Tab;
  onBack: () => void;
  onEditDraft: (id: string) => void;
  onOpenPo?: (poId: string) => void;
}

type Tab = "RFQ Header" | "Items & Specifications" | "Vendors" | "Vendor Responses" | "Comparative View" | "Activity";

export function RFQDetailPage({ rfqId, initialTab, onBack, onEditDraft, onOpenPo }: Props) {
  const rfq = store.useRfq(rfqId);
  const [tab, setTab] = useState<Tab>(initialTab ?? "RFQ Header");
  const [openQuote, setOpenQuote] = useState<string | null>(null);
  const [approving, setApproving] = useState<string | null>(null);

  const evaluation = useMemo(() => (rfq ? evaluateQuotations(rfq) : null), [rfq]);
  if (!rfq || !evaluation) return null;

  const locked = store.isLocked(rfq);
  const completed = rfq.status === "Completed";
  const canDecide = locked && !completed && !rfq.poId;
  const tabs: Tab[] = locked
    ? ["RFQ Header", "Items & Specifications", "Vendors", "Vendor Responses", "Comparative View", "Activity"]
    : ["RFQ Header", "Items & Specifications", "Vendors", "Activity"];
  const quotation = openQuote ? rfq.quotations.find((q) => q.id === openQuote) : undefined;
  const approvedCount = rfq.quotations.filter((q) => q.approval).length;

  const goTab = (t: Tab) => { setTab(t); setOpenQuote(null); };
  const open = (id: string) => { setTab("Vendor Responses"); setOpenQuote(id); };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-8 py-3 flex-shrink-0" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} title="Back to RFQs" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}>
            <ArrowLeft size={16} />
          </button>
          <span style={{ fontSize: 14, fontWeight: 600 }}>{rfq.title || "Untitled RFQ"}</span>
          <span style={{ fontSize: 12, color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>{rfq.id}</span>
          <StatusBadge status={rfq.status} />
          {rfq.company && <span className="inline-flex items-center gap-1.5 rounded-full" style={{ padding: "2px 10px", fontSize: 11, background: "var(--muted)" }}><Building2 size={11} />{rfq.company}</span>}
          {rfq.poId && <button onClick={() => onOpenPo?.(rfq.poId!)} title="Open purchase order" className="inline-flex items-center gap-1.5 rounded-full" style={{ border: "none", cursor: "pointer", padding: "2px 10px", fontSize: 11, background: "rgba(74,222,128,0.15)", color: "#16a34a", fontFamily: "var(--font-mono)" }}>PO {rfq.poId}</button>}
          {locked && <LockedBadge />}
        </div>
        {!locked && <PrimaryButton icon={<Pencil size={12} />} onClick={() => onEditDraft(rfq.id)}>Edit draft</PrimaryButton>}
      </div>

      <div className="flex px-8 overflow-x-auto" style={{ borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
        {tabs.map((t) => (
          <button
            key={t} onClick={() => goTab(t)}
            style={{
              padding: "11px 16px", fontSize: 13,
              fontWeight: tab === t ? 600 : 400,
              color: tab === t ? "var(--foreground)" : "var(--muted-foreground)",
              background: "none", border: "none", cursor: "pointer",
              borderBottom: tab === t ? "2px solid var(--foreground)" : "2px solid transparent",
              marginBottom: -1, whiteSpace: "nowrap", transition: "color 0.15s",
            }}
          >
            {t}{t === "Vendor Responses" ? ` (${rfq.quotations.length})` : ""}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-8 py-6">
        <div className="flex flex-col gap-4">
          {locked && tab !== "Vendor Responses" && tab !== "Comparative View" && (
            <div className="rounded-lg px-4 py-3" style={{ background: "var(--muted)", fontSize: 12.5 }}>
              This RFQ has been sent to vendors and can no longer be edited.
              {!completed && ` ${rfq.quotations.length} of ${rfq.vendorIds.length} quotation(s) received.`}
            </div>
          )}
          {tab === "RFQ Header" && <RFQHeaderSection rfq={rfq} />}
          {tab === "Items & Specifications" && <RFQItemsSection rfq={rfq} />}
          {tab === "Vendors" && <RFQVendorsSection rfq={rfq} />}
          {tab === "Activity" && (
            <SectionCard title="Activity">
              <div className="flex flex-col gap-2">
                {[...rfq.log].reverse().map((l, i) => (
                  <div key={i} className="flex items-center gap-3" style={{ fontSize: 12.5 }}>
                    <span style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)", fontSize: 11, width: 150 }}>
                      {new Date(l.at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <span>{l.action}{l.detail ? ` — ${l.detail}` : ""}</span>
                    <span style={{ color: "var(--muted-foreground)", marginLeft: "auto" }}>{l.actor === "agent" ? "AI Agent" : rfq.createdBy}</span>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {tab === "Vendor Responses" && (
            quotation ? (
              <QuotationDetail rfq={rfq} quotation={quotation} evaluation={evaluation} canDecide={canDecide} onBack={() => setOpenQuote(null)} onApprove={() => setApproving(quotation.id)} />
            ) : (
              <VendorResponses rfq={rfq} evaluation={evaluation} canDecide={canDecide} onOpen={setOpenQuote} onApprove={setApproving} />
            )
          )}

          {tab === "Comparative View" && (
            <ComparativeView rfq={rfq} evaluation={evaluation} canDecide={canDecide} onOpen={open} onApprove={setApproving} />
          )}
        </div>
      </div>

      <ApproveDialog rfq={rfq} quotation={approving ? rfq.quotations.find((q) => q.id === approving) ?? null : null} onClose={() => setApproving(null)} />
    </div>
  );
}
