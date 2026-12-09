import { useSyncExternalStore } from "react";
import { ListPage } from "../components/pages/ListPage";
import { arVersion, customerOpenInvoices, fmtDate, fmtInrFull, getCustomers, openForm, outstandingNow, subscribeAr } from "./arStore";
import { ARFormHost } from "./ARForms";

const statusColor: Record<string, string> = { Active: "#16a34a", Hold: "#f59e0b", Inactive: "#888896" };

export function ARCustomersPage() {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const rows = getCustomers().map((c) => {
    const open = customerOpenInvoices(c.id);
    return {
      id: c.id, name: c.name, gstin: c.gstin, state: c.state ?? "—", terms: `${c.termDays ?? 30} days`,
      openInvoices: open.length, outstanding: open.reduce((s, i) => s + outstandingNow(i), 0),
      status: c.status ?? "Active", createdAt: c.createdAt ? fmtDate(c.createdAt) : "—",
    };
  });
  return (
    <>
      <ListPage
        title="Customer"
        addLabel="New Customer"
        onAdd={() => openForm("customer")}
        rows={rows}
        filters={[{ key: "status", label: "Status", options: ["Active", "Hold", "Inactive"] }, { key: "state", label: "State", options: [...new Set(rows.map((r) => r.state))] }]}
        columns={[
          { key: "id", label: "Customer ID", mono: true },
          { key: "name", label: "Customer Name" },
          { key: "gstin", label: "GST No.", mono: true },
          { key: "state", label: "State" },
          { key: "terms", label: "Payment Terms" },
          { key: "openInvoices", label: "Open Invoices" },
          { key: "outstanding", label: "Outstanding", render: (v) => <b>{fmtInrFull(Number(v))}</b> },
          { key: "status", label: "Status", render: (v) => <span style={{ color: statusColor[String(v)], fontWeight: 600 }}>{String(v)}</span> },
        ]}
      />
      <ARFormHost />
    </>
  );
}
