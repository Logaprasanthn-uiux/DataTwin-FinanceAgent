import { useEffect, useState } from "react";
import { Building2, Check, Plus, Search, Trash2 } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../components/ui/accordion";
import { NewItemPage } from "../components/pages/NewItemPage";
import { getCatalogItems, getCatalogVendors, getCompanyLocations, registerCatalogItem } from "./catalog";
import * as store from "./rfqStore";
import { Field, Pill, SecondaryButton, SectionCard, SelectInput, TextArea, TextInput } from "./rfqUi";
import { SpecGroups } from "./SpecGroups";
import { SpecTools } from "./SpecTools";
import { COMPANIES, CURRENCIES, PAYMENT_TERMS, UNITS, type Rfq } from "./types";

interface StepProps { rfq: Rfq }

// ── Step 1 · Company ───────────────────────────────────────────────────────
export function StepCompany({ rfq }: StepProps) {
  return (
    <SectionCard title="Select company">
      <p style={{ fontSize: 12.5, color: "var(--muted-foreground)", marginBottom: 14 }}>
        Choose the legal entity raising this RFQ. It stays on every step.
      </p>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
        {COMPANIES.map((c) => {
          const selected = rfq.company === c;
          return (
            <button
              key={c}
              onClick={() => store.updateDetails(rfq.id, {
                company: c,
                deliveryLocation: getCompanyLocations(c).includes(rfq.deliveryLocation) ? rfq.deliveryLocation : "",
              })}
              className="flex items-center gap-3 rounded-lg p-4 text-left"
              style={{
                background: "var(--card)", cursor: "pointer",
                border: `1px solid ${selected ? "var(--foreground)" : "var(--border)"}`,
              }}
            >
              <span className="flex items-center justify-center rounded" style={{ width: 32, height: 32, background: "var(--accent)" }}>
                <Building2 size={15} />
              </span>
              <span className="flex-1" style={{ fontSize: 13, fontWeight: 500 }}>{c}</span>
              {selected && <Check size={14} />}
            </button>
          );
        })}
      </div>
    </SectionCard>
  );
}

// ── Step 2 · Details ───────────────────────────────────────────────────────
export function StepDetails({ rfq }: StepProps) {
  const set = (patch: Parameters<typeof store.updateDetails>[1]) => store.updateDetails(rfq.id, patch);
  const locations = getCompanyLocations(rfq.company);
  // A company with a single site is pre-selected.
  useEffect(() => {
    if (!rfq.deliveryLocation && locations.length === 1) set({ deliveryLocation: locations[0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rfq.company]);
  const locationOptions = rfq.deliveryLocation && !locations.includes(rfq.deliveryLocation) ? [rfq.deliveryLocation, ...locations] : locations;
  return (
    <div className="flex flex-col gap-4">
      <SectionCard title="RFQ details">
        <div className="grid grid-cols-2 gap-x-8 gap-y-4">
          <Field label="RFQ number"><TextInput value={rfq.id} onChange={() => {}} disabled /></Field>
          <Field label="Created date"><TextInput value={rfq.createdDate} onChange={() => {}} type="date" disabled /></Field>
          <div className="col-span-2">
            <Field label="RFQ title" required>
              <TextInput value={rfq.title} onChange={(v) => set({ title: v })} placeholder="e.g. Office equipment – Q1" />
            </Field>
          </div>
          <div className="col-span-2">
            <Field label="Description">
              <TextArea value={rfq.description} onChange={(v) => set({ description: v })} placeholder="What are you sourcing and why?" />
            </Field>
          </div>
          <Field label="Reference number">
            <TextInput value={rfq.referenceNo} onChange={(v) => set({ referenceNo: v })} placeholder="Internal reference" />
          </Field>
          <Field label="Closing date" required>
            <TextInput type="date" value={rfq.closingDate} onChange={(v) => set({ closingDate: v })} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Delivery & commercial terms">
        <div className="grid grid-cols-2 gap-x-8 gap-y-4">
          <Field label="Delivery location" required>
            {locationOptions.length > 1 ? (
              <SelectInput value={rfq.deliveryLocation} onChange={(v) => set({ deliveryLocation: v })} options={locationOptions} placeholder="Select delivery location" />
            ) : locationOptions.length === 1 ? (
              <TextInput value={locationOptions[0]} onChange={() => {}} disabled />
            ) : (
              <TextInput value={rfq.deliveryLocation} onChange={(v) => set({ deliveryLocation: v })} placeholder="Address or site" />
            )}
          </Field>
          <Field label="Expected delivery date" required>
            <TextInput type="date" value={rfq.expectedDeliveryDate} onChange={(v) => set({ expectedDeliveryDate: v })} />
          </Field>
          <Field label="Currency">
            <SelectInput value={rfq.currency} onChange={(v) => set({ currency: v })} options={CURRENCIES} />
          </Field>
          <Field label="Payment terms">
            <SelectInput value={rfq.paymentTerms} onChange={(v) => set({ paymentTerms: v })} options={PAYMENT_TERMS} />
          </Field>
          <div className="col-span-2">
            <Field label="General terms & conditions">
              <TextArea rows={4} value={rfq.terms} onChange={(v) => set({ terms: v })} />
            </Field>
          </div>
          <div className="col-span-2">
            <Field label="Other requirements">
              <TextArea value={rfq.otherRequirements} onChange={(v) => set({ otherRequirements: v })} placeholder="Installation, training, samples…" />
            </Field>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}

// ── Step 3 · Items ─────────────────────────────────────────────────────────
export function StepItems({ rfq }: StepProps) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [, bump] = useState(0);
  const catalog = getCatalogItems().filter(
    (i) => i.status === "Active" && `${i.id} ${i.name}`.toLowerCase().includes(query.toLowerCase()),
  );
  const selectedIds = new Set(rfq.items.map((i) => i.itemId));

  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: "minmax(0, 5fr) minmax(0, 7fr)" }}>
      <SectionCard title="Item master">
        <button
          onClick={() => { setCreating(true); setCreateError(null); }}
          className="flex items-center justify-center gap-1.5 w-full rounded-lg mb-3"
          style={{ height: 34, fontSize: 12.5, fontWeight: 500, background: creating ? "var(--accent)" : "var(--card)", border: "1px dashed var(--border)", cursor: "pointer", color: "var(--foreground)" }}
        >
          <Plus size={13} /> Add a new item
        </button>
        <div className="flex items-center gap-2 rounded-lg px-3 mb-3" style={{ height: 34, background: "var(--secondary)", border: "1px solid var(--border)" }}>
          <Search size={13} style={{ color: "var(--muted-foreground)" }} />
          <input
            value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search items…"
            style={{ background: "none", border: "none", outline: "none", fontSize: 13, width: "100%", color: "var(--foreground)" }}
          />
        </div>
        <div className="flex flex-col overflow-y-auto" style={{ maxHeight: 420 }}>
          {catalog.length === 0 && <p style={{ fontSize: 12.5, color: "var(--muted-foreground)", padding: 8 }}>No matching items.</p>}
          {catalog.map((i) => (
            <div key={i.id} className="flex items-center gap-3 py-2" style={{ borderBottom: "1px solid var(--border)" }}>
              <div className="flex-1 min-w-0">
                <p style={{ fontSize: 13, fontWeight: 500 }} className="truncate">{i.name}</p>
                <p style={{ fontSize: 11, color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>{i.id} · {i.rate}</p>
              </div>
              {selectedIds.has(i.id) ? <Pill>Added</Pill> : (
                <SecondaryButton icon={<Plus size={12} />} onClick={() => store.addItem(rfq.id, i.id, 1)}>Add</SecondaryButton>
              )}
            </div>
          ))}
        </div>
      </SectionCard>

      {creating ? (
        <div className="rounded-xl overflow-hidden self-start" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
          {createError && <p style={{ fontSize: 12.5, color: "#ef4444", padding: "10px 20px 0" }}>{createError}</p>}
          <NewItemPage
            embedded
            onClose={() => setCreating(false)}
            onCreate={(item) => {
              const res = registerCatalogItem(item);
              if (res.ok === false) { setCreateError(res.error); return; }
              store.addItem(rfq.id, item.id, 1);
              setCreating(false);
              bump((n) => n + 1);
            }}
          />
        </div>
      ) : (
      <SectionCard title={`Selected items (${rfq.items.length})`}>
        {rfq.items.length === 0 ? (
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>No items yet. Add items from the item master.</p>
        ) : (
          <div className="flex flex-col overflow-y-auto" style={{ maxHeight: 460 }}>
            {rfq.items.map((i) => (
              <div key={i.id} className="flex items-center gap-3 py-2.5" style={{ borderBottom: "1px solid var(--border)" }}>
                <div className="flex-1 min-w-0">
                  <p style={{ fontSize: 13, fontWeight: 500 }} className="truncate">{i.name}</p>
                  <p style={{ fontSize: 11, color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>{i.itemId}</p>
                </div>
                <input
                  type="number" min={1} value={i.quantity}
                  onChange={(e) => store.updateItem(rfq.id, i.id, { quantity: Number(e.target.value) })}
                  style={{ width: 80, height: 30, background: "var(--secondary)", border: "1px solid var(--border)", borderRadius: 6, padding: "0 8px", fontSize: 12.5, color: "var(--foreground)" }}
                />
                <select
                  value={i.unit} onChange={(e) => store.updateItem(rfq.id, i.id, { unit: e.target.value })}
                  style={{ width: 80, height: 30, background: "var(--secondary)", border: "1px solid var(--border)", borderRadius: 6, padding: "0 6px", fontSize: 12.5, color: "var(--foreground)" }}
                >
                  {UNITS.map((u) => <option key={u}>{u}</option>)}
                </select>
                <button
                  onClick={() => store.removeItem(rfq.id, i.id)} title="Remove item"
                  style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
      )}
    </div>
  );
}

// ── Step 4 · Specifications ────────────────────────────────────────────────
export function StepSpecs({ rfq }: StepProps) {
  if (rfq.items.length === 0) {
    return <SectionCard title="Product specifications"><p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>Add items first to configure their specifications.</p></SectionCard>;
  }
  return (
    <Accordion type="multiple" defaultValue={[rfq.items[0].id]} className="flex flex-col gap-3">
      {rfq.items.map((item) => {
        const p = store.specProgress(item);
        return (
          <AccordionItem key={item.id} value={item.id} className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
            <AccordionTrigger className="px-5 py-3 items-center hover:no-underline">
              <span className="flex items-center gap-3">
                <span style={{ fontSize: 13, fontWeight: 600 }}>{item.name}</span>
                <span style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{item.quantity} {item.unit}</span>
                <Pill>{p.filled}/{p.total} specs{p.filled === p.total ? " ✓" : ""}</Pill>
              </span>
            </AccordionTrigger>
            <AccordionContent>
              <div className="px-5 pb-4 pt-1">
                <SpecGroups item={item} editable onChange={(specId, v) => store.setSpecValue(rfq.id, item.id, specId, v)} onRemove={(specId) => store.removeSpec(rfq.id, item.id, specId)} />
                <SpecTools rfq={rfq} item={item} />
              </div>
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}

// ── Step 5 · Vendors ───────────────────────────────────────────────────────
export function StepVendors({ rfq }: StepProps) {
  const [query, setQuery] = useState("");
  const vendors = getCatalogVendors().filter((v) => `${v.id} ${v.name} ${v.state}`.toLowerCase().includes(query.toLowerCase()));
  const selected = new Set(rfq.vendorIds);

  const toggle = (id: string) => {
    const next = selected.has(id) ? rfq.vendorIds.filter((v) => v !== id) : [...rfq.vendorIds, id];
    store.setVendors(rfq.id, next);
  };

  return (
    <SectionCard title={`Select vendors (${rfq.vendorIds.length} selected)`}>
      <div className="flex items-center gap-2 rounded-lg px-3 mb-3" style={{ height: 34, background: "var(--secondary)", border: "1px solid var(--border)", maxWidth: 320 }}>
        <Search size={13} style={{ color: "var(--muted-foreground)" }} />
        <input
          value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search vendors…"
          style={{ background: "none", border: "none", outline: "none", fontSize: 13, width: "100%", color: "var(--foreground)" }}
        />
      </div>
      <div className="rounded-lg overflow-x-auto" style={{ border: "1px solid var(--border)" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border)" }}>
              {["", "Vendor", "Type", "State", "GST", "Status"].map((h) => (
                <th key={h} style={{ padding: "8px 14px", textAlign: "left", fontSize: 11, fontWeight: 500, color: "var(--muted-foreground)", fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}>{h.toUpperCase()}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {vendors.map((v) => {
              const eligible = v.status === "Active";
              const isSel = selected.has(v.id);
              return (
                <tr key={v.id} style={{ borderBottom: "1px solid var(--border)", opacity: eligible ? 1 : 0.5, background: isSel ? "var(--accent)" : "transparent" }}>
                  <td style={{ padding: "8px 14px", width: 36 }}>
                    <input type="checkbox" checked={isSel} disabled={!eligible} onChange={() => toggle(v.id)} style={{ cursor: eligible ? "pointer" : "not-allowed" }} />
                  </td>
                  <td style={{ padding: "8px 14px", fontSize: 13, fontWeight: 500 }}>
                    {v.name} <span style={{ fontSize: 11, color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>{v.id}</span>
                  </td>
                  <td style={{ padding: "8px 14px", fontSize: 12.5 }}>{v.memberType}</td>
                  <td style={{ padding: "8px 14px", fontSize: 12.5 }}>{v.state}</td>
                  <td style={{ padding: "8px 14px", fontSize: 12.5 }}>{v.gstTreatment}</td>
                  <td style={{ padding: "8px 14px", fontSize: 12.5 }}>{eligible ? "Active" : `${v.status} · not eligible`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
