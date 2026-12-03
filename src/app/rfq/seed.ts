import { buildSpecGroups, getCatalogItem } from "./catalog";
import { buildQuotations } from "./seedQuotes";
import type { Rfq, RfqItem, RfqStatus } from "./types";

const DAY = 24 * 60 * 60 * 1000;

export function isoDate(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);
}

let lineSeq = 0;

/** Build an RFQ line from the Item master. `fill` = share of specs to pre-fill (0..1). */
export function buildItem(itemId: string, quantity: number, fill = 0, unit = "Nos"): RfqItem {
  const cat = getCatalogItem(itemId);
  const specGroups = buildSpecGroups(itemId);
  const all = specGroups.flatMap((g) => g.specs);
  const upTo = Math.round(all.length * fill);
  all.forEach((s, i) => {
    if (i < upTo) s.value = sampleValue(s.name);
  });
  return { id: `line-${++lineSeq}`, itemId, name: cat?.name ?? itemId, quantity, unit, specGroups };
}

function sampleValue(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("warranty")) return "Minimum 12 months";
  if (n.includes("certif") || n.includes("standard")) return "ISO 9001 / BIS";
  if (n.includes("packag")) return "Standard export packing";
  if (n.includes("brand")) return "Any reputed brand";
  if (n.includes("colour") || n.includes("color")) return "Black / Grey";
  if (n.includes("port")) return "24";
  if (n.includes("origin")) return "India";
  return "As per standard";
}

interface SeedArgs {
  n: number;
  title: string;
  description: string;
  company: string;
  status: RfqStatus;
  created: number; // days offset
  closing: number; // days offset
  items: RfqItem[];
  vendorIds: string[];
  receivedQuotes?: number;
  location?: string;
}

function seed(a: SeedArgs): Rfq {
  const rfq = seedBase(a);
  rfq.quotations = buildQuotations(rfq, a.receivedQuotes ?? 0);
  if (a.status === "Completed" && rfq.quotations[0]) {
    rfq.quotations[0].approval = { approvedAt: isoDate(a.closing + 1), approvedBy: "Alex Johnson" };
  }
  return rfq;
}

function seedBase(a: SeedArgs): Rfq {
  const id = `RFQ-2026-${String(a.n).padStart(4, "0")}`;
  return {
    id,
    title: a.title,
    description: a.description,
    referenceNo: `REF-${a.company.slice(0, 3).toUpperCase()}-${String(a.n).padStart(3, "0")}`,
    company: a.company,
    createdDate: isoDate(a.created),
    closingDate: isoDate(a.closing),
    deliveryLocation: a.location ?? "Head Office, Chennai",
    expectedDeliveryDate: isoDate(a.closing + 30),
    currency: "INR",
    paymentTerms: "Net 30",
    terms:
      "Prices must be inclusive of freight and exclusive of GST. Quotes remain valid for 60 days. Delivery to the stated location; damaged goods to be replaced at vendor cost.",
    otherRequirements: "",
    status: a.status,
    items: a.items,
    vendorIds: a.vendorIds,
    quotations: [],
    createdBy: "Alex Johnson",
    log: [{ at: new Date(Date.now() + a.created * DAY).toISOString(), actor: "user", action: "RFQ created" }],
  };
}

export function buildSeedRfqs(): Rfq[] {
  return [...seedCore(), ...seedMore()];
}

function seedCore(): Rfq[] {
  return [
    seed({
      n: 1, title: "Office Stationery – Q1 Replenishment", company: "Acme Corp", status: "Draft",
      description: "Quarterly replenishment of office stationery for all floors.",
      created: -1, closing: 14,
      items: [buildItem("EX-880001", 200, 0.5, "Box"), buildItem("EX-880011", 150, 0, "Ream")],
      vendorIds: [],
    }),
    seed({
      n: 2, title: "Network Infrastructure Refresh", company: "Acme Corp", status: "Active",
      description: "Access-layer switches and peripherals for the new floor expansion.",
      created: -2, closing: 10,
      items: [buildItem("EX-880010", 12, 1), buildItem("EX-880005", 60, 1), buildItem("EX-880013", 10, 1)],
      vendorIds: ["VND-001", "VND-004", "VND-008", "VND-010"],
    }),
    seed({
      n: 3, title: "Annual Housekeeping Supplies", company: "Globex Ltd", status: "Awaiting Quotes",
      description: "Annual rate contract for housekeeping and cleaning consumables.",
      created: -6, closing: 5,
      items: [buildItem("EX-880007", 400, 1), buildItem("EX-880002", 120, 1, "Ltr"), buildItem("EX-880014", 25, 1)],
      vendorIds: ["VND-004", "VND-005", "VND-008", "VND-001", "VND-010"],
      receivedQuotes: 2,
    }),
    seed({
      n: 4, title: "Ergonomic Furniture – HQ", company: "Acme Corp", status: "Quotes Received",
      description: "Ergonomic chairs for the engineering floor.",
      created: -12, closing: 3,
      items: [buildItem("EX-880009", 80, 1)],
      vendorIds: ["VND-001", "VND-002", "VND-004", "VND-005", "VND-007", "VND-008", "VND-010", "VND-011"],
      receivedQuotes: 8,
    }),
    seed({
      n: 5, title: "Printer Consumables – FY26", company: "Initech Inc", status: "Quotes Received",
      description: "Toner and ink supply for the shared print fleet.",
      created: -9, closing: 15,
      items: [buildItem("EX-880004", 40, 1), buildItem("EX-880011", 300, 1, "Ream")],
      vendorIds: ["VND-002", "VND-007", "VND-011"],
      receivedQuotes: 3,
    }),
    seed({
      n: 6, title: "PPE & Safety Kits", company: "Globex Ltd", status: "Completed",
      description: "Annual PPE and first-aid replenishment for plant operations.",
      created: -40, closing: -12,
      items: [buildItem("EX-880003", 300, 1, "Set"), buildItem("EX-880015", 60, 1)],
      vendorIds: ["VND-005", "VND-008", "VND-010"],
      receivedQuotes: 3,
    }),
    seed({
      n: 7, title: "Pantry & Refreshments", company: "Acme Corp", status: "Draft",
      description: "", created: 0, closing: 21,
      items: [buildItem("EX-880006", 100, 0)],
      vendorIds: [],
    }),
    seed({
      n: 8, title: "Courier Packaging Material", company: "Initech Inc", status: "Awaiting Quotes",
      description: "Heavy duty courier boxes for the dispatch team.",
      created: -5, closing: 2,
      items: [buildItem("EX-880008", 1000, 1)],
      vendorIds: ["VND-010", "VND-005", "VND-001"],
      receivedQuotes: 1,
    }),
  ];
}

type Row = [title: string, company: string, status: RfqStatus, created: number, closing: number, items: [string, number, string?][], vendors: string[], received: number];

const MORE: Row[] = [
  // Acme Corp
  ["Laptop Accessories – Engineering", "Acme Corp", "Draft", -2, 18, [["EX-880005", 80], ["EX-880013", 40]], [], 0],
  ["Conference Room Furniture", "Acme Corp", "Draft", -1, 25, [["EX-880009", 20]], [], 0],
  ["Whiteboards & Markers", "Acme Corp", "Draft", 0, 20, [["EX-880001", 60, "Box"]], [], 0],
  ["Wi-Fi Access Points – Floor 3", "Acme Corp", "Active", -3, 12, [["EX-880010", 8]], ["VND-001", "VND-004", "VND-008"], 0],
  ["Security & Access Control Items", "Acme Corp", "Active", -4, 9, [["EX-880015", 30], ["EX-880014", 15]], ["VND-005", "VND-010", "VND-001", "VND-002"], 0],
  ["Office Cleaning Consumables", "Acme Corp", "Active", -2, 16, [["EX-880007", 250], ["EX-880002", 80, "Ltr"]], ["VND-004", "VND-008", "VND-011"], 0],
  ["Safety Signage & PPE", "Acme Corp", "Active", -1, 14, [["EX-880003", 120, "Set"]], ["VND-005", "VND-007", "VND-010"], 0],
  ["Stationery – Mid-year Top-up", "Acme Corp", "Awaiting Quotes", -7, 4, [["EX-880001", 150, "Box"], ["EX-880011", 100, "Ream"]], ["VND-001", "VND-002", "VND-004", "VND-007"], 1],
  ["Pantry Appliances", "Acme Corp", "Awaiting Quotes", -6, 6, [["EX-880006", 60]], ["VND-004", "VND-005", "VND-010"], 2],
  ["Server Room Cabling", "Acme Corp", "Awaiting Quotes", -8, 11, [["EX-880010", 30], ["EX-880005", 40]], ["VND-001", "VND-008", "VND-011", "VND-002"], 1],
  ["Packing Material – Dispatch", "Acme Corp", "Awaiting Quotes", -5, 3, [["EX-880008", 600]], ["VND-010", "VND-005", "VND-001"], 0],
  ["Printer Toner – Q3", "Acme Corp", "Awaiting Quotes", -4, 19, [["EX-880004", 25]], ["VND-002", "VND-007", "VND-011"], 2],
  ["Ergonomic Keyboards & Mice", "Acme Corp", "Quotes Received", -10, 5, [["EX-880005", 120]], ["VND-001", "VND-002", "VND-007", "VND-011"], 4],
  ["Visitor Lounge Furniture", "Acme Corp", "Quotes Received", -11, 8, [["EX-880009", 12]], ["VND-001", "VND-004", "VND-005"], 3],
  ["Housekeeping Equipment", "Acme Corp", "Quotes Received", -13, 22, [["EX-880007", 100], ["EX-880014", 10]], ["VND-004", "VND-008", "VND-010", "VND-005", "VND-001"], 5],
  ["Laser Printer Fleet Refresh", "Acme Corp", "Quotes Received", -9, 2, [["EX-880004", 18], ["EX-880011", 200, "Ream"]], ["VND-002", "VND-007", "VND-011", "VND-001"], 4],
  ["Annual Stationery Contract FY25", "Acme Corp", "Completed", -60, -30, [["EX-880001", 300, "Box"], ["EX-880011", 400, "Ream"]], ["VND-001", "VND-002", "VND-007"], 3],
  ["Network Cabling – Annex", "Acme Corp", "Completed", -45, -18, [["EX-880010", 20]], ["VND-001", "VND-004", "VND-008"], 3],
  ["Fire Safety Equipment", "Acme Corp", "Completed", -35, -9, [["EX-880003", 80, "Set"], ["EX-880015", 25]], ["VND-005", "VND-008", "VND-010"], 3],
  // Globex Ltd
  ["Plant Floor Cleaning Supplies", "Globex Ltd", "Active", -3, 11, [["EX-880007", 300]], ["VND-004", "VND-008", "VND-010"], 0],
  ["Office Chairs – Bengaluru", "Globex Ltd", "Awaiting Quotes", -6, 4, [["EX-880009", 40]], ["VND-001", "VND-004", "VND-005"], 1],
  ["IT Peripherals", "Globex Ltd", "Quotes Received", -10, 6, [["EX-880005", 90]], ["VND-001", "VND-002", "VND-007"], 3],
  ["Canteen Supplies", "Globex Ltd", "Draft", -1, 15, [["EX-880006", 50]], [], 0],
  // Initech Inc
  ["Warehouse Packing Tape & Boxes", "Initech Inc", "Active", -2, 13, [["EX-880008", 1500]], ["VND-010", "VND-005", "VND-001"], 0],
  ["Pune Plant PPE", "Initech Inc", "Awaiting Quotes", -5, 5, [["EX-880003", 150, "Set"]], ["VND-005", "VND-008", "VND-010"], 2],
  ["Switches – Mumbai Office", "Initech Inc", "Quotes Received", -12, 4, [["EX-880010", 16]], ["VND-001", "VND-004", "VND-008"], 3],
];

function seedMore(): Rfq[] {
  return MORE.map((r, i) =>
    seed({
      n: 9 + i, title: r[0], company: r[1], status: r[2], created: r[3], closing: r[4],
      description: `${r[0]} — sample requirement.`,
      items: r[5].map(([id, qty, unit]) => buildItem(id, qty, r[2] === "Draft" ? 0.3 : 1, unit ?? "Nos")),
      vendorIds: r[6], receivedQuotes: r[7],
      location: r[1] === "Globex Ltd" ? "Registered Office, Bengaluru" : r[1] === "Initech Inc" ? "Corporate Office, Mumbai" : undefined,
    }),
  );
}
