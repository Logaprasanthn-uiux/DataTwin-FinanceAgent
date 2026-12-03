import { Pencil } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../components/ui/accordion";
import { getCatalogVendor } from "./catalog";
import { formatDate, specProgress } from "./rfqStore";
import { Pill, SecondaryButton, SectionCard } from "./rfqUi";
import { SpecGroups } from "./SpecGroups";
import type { Rfq } from "./types";

function KV({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span style={{ fontSize: 10, fontWeight: 600, color: "var(--muted-foreground)", letterSpacing: "0.07em" }}>{label.toUpperCase()}</span>
      <span style={{ fontSize: 13 }}>{value || "—"}</span>
    </div>
  );
}

type EditFn = (step: number) => void;

function EditBtn({ onEdit, step }: { onEdit?: EditFn; step: number }) {
  return onEdit ? <SecondaryButton icon={<Pencil size={11} />} onClick={() => onEdit(step)}>Edit</SecondaryButton> : null;
}

export function RFQHeaderSection({ rfq, onEdit }: { rfq: Rfq; onEdit?: EditFn }) {
  return (
    <SectionCard title="Company & details" action={<EditBtn onEdit={onEdit} step={1} />}>
      <div className="grid grid-cols-3 gap-x-8 gap-y-4">
        <KV label="Company" value={rfq.company} />
        <KV label="Title" value={rfq.title} />
        <KV label="Reference no." value={rfq.referenceNo} />
        <KV label="Created" value={formatDate(rfq.createdDate)} />
        <KV label="Closing date" value={formatDate(rfq.closingDate)} />
        <KV label="Expected delivery" value={formatDate(rfq.expectedDeliveryDate)} />
        <KV label="Delivery location" value={rfq.deliveryLocation} />
        <KV label="Currency" value={rfq.currency} />
        <KV label="Payment terms" value={rfq.paymentTerms} />
        <div className="col-span-3"><KV label="Description" value={rfq.description} /></div>
        <div className="col-span-3"><KV label="General terms & conditions" value={rfq.terms} /></div>
        {rfq.otherRequirements && <div className="col-span-3"><KV label="Other requirements" value={rfq.otherRequirements} /></div>}
      </div>
    </SectionCard>
  );
}

export function RFQItemsSection({ rfq, onEdit }: { rfq: Rfq; onEdit?: EditFn }) {
  return (
    <SectionCard title={`Items & specifications (${rfq.items.length})`} action={<EditBtn onEdit={onEdit} step={2} />}>
      {rfq.items.length === 0 ? <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>No items.</p> : (
        <Accordion type="multiple" className="flex flex-col gap-2">
          {rfq.items.map((i) => {
            const p = specProgress(i);
            return (
              <AccordionItem key={i.id} value={i.id} className="rounded-lg overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                <AccordionTrigger className="px-4 py-2.5 items-center hover:no-underline">
                  <span className="flex items-center gap-3">
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{i.name}</span>
                    <span style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{i.quantity} {i.unit}</span>
                    <Pill>{p.filled}/{p.total} specs</Pill>
                  </span>
                </AccordionTrigger>
                <AccordionContent><div className="px-4 pb-3"><SpecGroups item={i} editable={false} /></div></AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      )}
    </SectionCard>
  );
}

export function RFQVendorsSection({ rfq, onEdit }: { rfq: Rfq; onEdit?: EditFn }) {
  return (
    <SectionCard title={`Vendors (${rfq.vendorIds.length})`} action={<EditBtn onEdit={onEdit} step={4} />}>
      {rfq.vendorIds.length === 0 ? <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>No vendors selected.</p> : (
        <div className="flex flex-wrap gap-2">
          {rfq.vendorIds.map((id) => <Pill key={id}>{getCatalogVendor(id)?.name ?? id}</Pill>)}
        </div>
      )}
    </SectionCard>
  );
}

/** Read-only RFQ summary used by Review & Send in the wizard. */
export function RFQSummary({ rfq, onEdit }: { rfq: Rfq; onEdit?: EditFn }) {
  return (
    <div className="flex flex-col gap-4">
      <RFQHeaderSection rfq={rfq} onEdit={onEdit} />
      <RFQItemsSection rfq={rfq} onEdit={onEdit} />
      <RFQVendorsSection rfq={rfq} onEdit={onEdit} />
    </div>
  );
}
