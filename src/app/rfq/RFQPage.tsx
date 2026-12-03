import { useEffect, useRef, useState } from "react";
import { ListPage, type Column, type FilterConfig } from "../components/pages/ListPage";
import { Activity, AlarmClock, CheckCircle2, Clock, FilePen, Layers, Plus } from "lucide-react";
import { useActivity } from "../contexts";
import { getCatalogVendor } from "./catalog";
import { RFQDetailPage } from "./RFQDetailPage";
import { PODetailPage } from "../components/pages/PODetailPage";
import { getRfqPo } from "./poRegistry";
import { RFQWizard } from "./RFQWizard";
import * as store from "./rfqStore";
import { StatusBadge, STATUS_COLOR } from "./rfqUi";
import type { Rfq, RfqStatus } from "./types";

type View = { name: "list" } | { name: "po"; id: string; back: View } | { name: "wizard"; id: string } | { name: "detail"; id: string; tab?: "Vendor Responses" };

type KpiId = "all" | "active" | "draft" | "awaiting" | "received" | "closing";

const daysToClose = (r: Rfq) => Math.ceil((new Date(r.closingDate).getTime() - Date.now()) / 86400000);

const linkBtn: React.CSSProperties = {
  background: "none", border: "none", cursor: "pointer", fontSize: 13, color: "#6b8cff", padding: 0, textAlign: "left", fontWeight: 500,
};

const actionBtn: React.CSSProperties = {
  background: "none", border: "1px solid var(--border)", borderRadius: 6, cursor: "pointer",
  fontSize: 11.5, fontWeight: 500, color: "var(--foreground)", padding: "3px 10px", whiteSpace: "nowrap",
};

export function RFQPage() {
  const allRfqs = store.useRfqs();
  const company = store.useActiveCompany();
  const rfqs = allRfqs.filter((r) => r.company === company);
  const [view, setView] = useState<View>({ name: "list" });
  const [kpi, setKpi] = useState<KpiId>("all");
  const { setHeaderAction } = useActivity();
  const companyRef = useRef(company);
  companyRef.current = company;

  // Keep the store aware of what is on screen so the AI agent can resolve "this RFQ".
  useEffect(() => {
    store.setFocus(view.name === "list" || view.name === "po" ? null : view.id);
    return () => store.setFocus(null);
  }, [view]);

  // Switching company returns to that company's RFQ list.
  const firstCompany = useRef(company);
  useEffect(() => {
    if (firstCompany.current === company) return;
    firstCompany.current = company;
    setView({ name: "list" });
  }, [company]);

  // Navigation requested from outside this page (e.g. the AI agent opening an RFQ).
  const nav = store.useNavRequest();
  const lastSeq = useRef(nav.seq);
  useEffect(() => {
    if (nav.seq === lastSeq.current) return;
    lastSeq.current = nav.seq;
    if (nav.view === "list" || !nav.rfqId) setView({ name: "list" });
    else if (nav.view === "wizard") setView({ name: "wizard", id: nav.rfqId });
    else setView({ name: "detail", id: nav.rfqId, tab: nav.tab === "Vendor Responses" ? "Vendor Responses" : undefined });
  }, [nav]);

  // "New RFQ" lives in the main header on every RFQ screen, not only on the list.
  useEffect(() => {
    if (!setHeaderAction) return;
    setHeaderAction(
      <button
        onClick={() => {
          const draft = store.createRfq({ company: companyRef.current });
          setView({ name: "wizard", id: draft.id });
        }}
        className="page-header-action flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 focus-visible:outline-offset-1"
        style={{ fontSize: 12, fontWeight: 500, background: "var(--foreground)", color: "var(--background)", border: "none", cursor: "pointer" }}
      >
        <Plus size={13} />
        New RFQ
      </button>,
    );
    return () => setHeaderAction(null);
  }, [setHeaderAction, view.name]);

  if (view.name === "po") {
    const back = view.back;
    return <PODetailPage poId={view.id} poStatus={getRfqPo(view.id)?.status ?? "Draft"} onClose={() => setView(back)} />;
  }

  if (view.name === "wizard") {
    return (
      <RFQWizard
        rfqId={view.id}
        onClose={() => setView({ name: "list" })}
        onSent={(id) => setView({ name: "detail", id })}
      />
    );
  }

  if (view.name === "detail") {
    return (
      <RFQDetailPage
        key={view.id + (view.tab ?? "")}
        rfqId={view.id}
        initialTab={view.tab}
        onBack={() => setView({ name: "list" })}
        onEditDraft={(id) => setView({ name: "wizard", id })}
        onOpenPo={(poId) => setView({ name: "po", id: poId, back: view })}
      />
    );
  }

  const counts = store.getDashboardCounts(rfqs);

  const KPIS: { id: KpiId; label: string; hint: string; color: string; icon: typeof Activity; value: number; match: (r: Rfq) => boolean }[] = [
    { id: "all", label: "All", hint: "Every RFQ incl. drafts", color: "#8b8fa3", icon: Layers, value: rfqs.length, match: () => true },
    { id: "active", label: "Active", hint: "Sent and still open", color: "#6b8cff", icon: Activity, value: counts.active, match: (r) => r.status !== "Draft" && r.status !== "Completed" },
    { id: "draft", label: "Draft", hint: "Not sent yet", color: "#a78bfa", icon: FilePen, value: rfqs.filter((r) => r.status === "Draft").length, match: (r) => r.status === "Draft" },
    { id: "awaiting", label: "Awaiting Quotes", hint: "Waiting on vendors", color: "#f59e0b", icon: Clock, value: counts.awaitingQuotes, match: (r) => r.status === "Awaiting Quotes" },
    { id: "received", label: "Quotes Received", hint: "Ready for review", color: "#10b981", icon: CheckCircle2, value: counts.quotesReceived, match: (r) => r.status === "Quotes Received" },
    { id: "closing", label: "Closing Soon", hint: "Closing within 7 days", color: "#ef4444", icon: AlarmClock, value: counts.closingSoon, match: (r) => store.isClosingSoon(r) },
  ];
  const activeKpi = KPIS.find((k) => k.id === kpi) ?? KPIS[0];
  const shown = rfqs.filter(activeKpi.match);
  const byId = new Map(rfqs.map((r) => [r.id, r]));
  const rfqOf = (row: Record<string, unknown>) => byId.get(String(row.id));

  // Filters follow the selected card: only what is meaningful for that slice of RFQs.
  const vendorNames = [...new Set(shown.flatMap((r) => r.vendorIds.map((v) => getCatalogVendor(v)?.name ?? v)))].sort();
  const vendorFilter: FilterConfig = {
    key: "vendor", label: "Vendor", options: vendorNames,
    match: (row, v) => !!rfqOf(row)?.vendorIds.some((id) => (getCatalogVendor(id)?.name ?? id) === v),
  };
  const statusFilter = (opts: RfqStatus[]): FilterConfig => ({ key: "status", label: "Status", options: opts });
  const closingFilter: FilterConfig = {
    key: "closingIn", label: "Closing in", options: ["Within 3 days", "Within 7 days", "Within 30 days", "Later"],
    match: (row, v) => {
      const r = rfqOf(row); if (!r || !r.closingDate) return false;
      const d = daysToClose(r);
      return v === "Within 3 days" ? d <= 3 : v === "Within 7 days" ? d <= 7 : v === "Within 30 days" ? d <= 30 : d > 30;
    },
  };
  const poFilter: FilterConfig = {
    key: "po", label: "PO", options: ["PO created", "No PO"],
    match: (row, v) => (v === "PO created" ? !!rfqOf(row)?.poId : !rfqOf(row)?.poId),
  };
  const filters: FilterConfig[] =
    kpi === "all" ? [statusFilter(["Draft", "Active", "Awaiting Quotes", "Quotes Received", "Completed"]), vendorFilter, poFilter]
    : kpi === "active" ? [statusFilter(["Active", "Awaiting Quotes", "Quotes Received"]), vendorFilter, closingFilter]
    : kpi === "draft" ? [{ key: "createdBy", label: "Created by", options: [...new Set(shown.map((r) => r.createdBy))] }]
    : kpi === "awaiting" ? [vendorFilter, closingFilter]
    : kpi === "received" ? [vendorFilter, closingFilter, {
        key: "approval", label: "Approval", options: ["Vendor approved", "Pending approval"],
        match: (row, v) => { const a = !!rfqOf(row)?.quotations.some((q) => q.approval); return v === "Vendor approved" ? a : !a; },
      }]
    : [statusFilter(["Active", "Awaiting Quotes", "Quotes Received"]), vendorFilter];

  const columns: Column[] = [
    {
      key: "id", label: "RFQ Number", mono: true,
      render: (v) => <button style={linkBtn} onClick={() => setView({ name: "detail", id: String(v) })}>{String(v)}</button>,
    },
    { key: "title", label: "RFQ Title" },
    { key: "company", label: "Company" },
    { key: "createdDate", label: "Created", mono: true },
    { key: "closingDate", label: "Closing", mono: true },
    { key: "itemCount", label: "Items", mono: true },
    { key: "vendorCount", label: "Vendors", mono: true },
    { key: "quotes", label: "Quotes", mono: true },
    {
      key: "poId", label: "PO", mono: true,
      render: (v) => (v && v !== "—"
        ? <button style={{ ...linkBtn, fontFamily: "var(--font-mono)" }} onClick={() => setView({ name: "po", id: String(v), back: { name: "list" } })}>{String(v)}</button>
        : <span>—</span>),
    },
    { key: "status", label: "Status", render: (v) => <StatusBadge status={v as Rfq["status"]} /> },
    {
      key: "actions", label: "Actions",
      render: (_, row) => {
        const id = String(row.id);
        const status = row.status as Rfq["status"];
        if (status === "Draft") return <button style={actionBtn} onClick={() => setView({ name: "wizard", id })}>Edit</button>;
        if (status === "Quotes Received") return <button style={actionBtn} onClick={() => setView({ name: "detail", id, tab: "Vendor Responses" })}>Review quotes</button>;
        return <button style={actionBtn} onClick={() => setView({ name: "detail", id })}>View</button>;
      },
    },
  ];

  const rows = shown.map((r) => ({
    id: r.id,
    title: r.title || "Untitled RFQ",
    company: r.company || "—",
    createdDate: store.formatDate(r.createdDate),
    closingDate: store.formatDate(r.closingDate),
    itemCount: r.items.length,
    vendorCount: r.vendorIds.length,
    vendors: r.vendorIds.map((v) => getCatalogVendor(v)?.name ?? v).join(", "),
    quotes: r.status === "Draft" ? "—" : `${r.quotations.length}/${r.vendorIds.length}`,
    poId: r.poId ?? "—",
    status: r.status,
  }));

  const newRfq = () => {
    const draft = store.createRfq({ company });
    setView({ name: "wizard", id: draft.id });
  };

  return (
    <ListPage
      key={kpi}
      title="RFQ"
      addLabel="New RFQ"
      columns={columns}
      rows={rows}
      filters={filters}
      tableId="rfq"
      onAdd={newRfq}
      topSlot={
        <div className="grid grid-cols-6 gap-3">
          {KPIS.map((k) => {
            const selected = kpi === k.id;
            const Icon = k.icon;
            const pick = () => setKpi(k.id);
            return (
              <div
                key={k.id}
                tabIndex={0}
                onClick={pick}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } }}
                className="rounded-xl px-4 py-2.5 transition-all duration-200 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 focus-visible:outline-offset-1"
                style={{
                  background: "var(--card)",
                  border: selected ? `1px solid ${k.color}` : "1px solid var(--border)",
                  boxShadow: selected ? `0 4px 20px ${k.color}26` : "none",
                }}
              >
                <div className="flex items-center justify-between mb-1 gap-2">
                  <span style={{ fontSize: 11, fontWeight: 600, color: k.color, textTransform: "uppercase", letterSpacing: "0.05em" }}>{k.label}</span>
                  <Icon size={16} style={{ color: k.color, flexShrink: 0 }} />
                </div>
                <div className="text-3xl font-extrabold" style={{ color: k.color }}>{k.value}</div>
                <p style={{ fontSize: 11, color: "var(--muted-foreground)", marginTop: 2 }}>{k.hint}</p>
              </div>
            );
          })}
        </div>
      }
    />
  );
}
