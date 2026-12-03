import { rows as itemRows } from "../components/pages/ItemPage";
import { vendorRows } from "../components/pages/VendorPage";
import type { RfqSpecGroup } from "./types";

/** Items come straight from the Item master so RFQs and Items never diverge. */
export interface CatalogItem {
  id: string;
  name: string;
  rate: string;
  preferredVendor: string;
  status: string;
}

export function getCatalogItems(): CatalogItem[] {
  return itemRows.map((r) => ({
    id: r.id,
    name: r.name,
    rate: r.rate,
    preferredVendor: r.preferredVendor,
    status: r.status,
  }));
}

/** Adds an item to the shared Item master (same list the Item page shows). */
export function registerCatalogItem(item: (typeof itemRows)[number]): { ok: true } | { ok: false; error: string } {
  if (itemRows.some((r) => r.id.toLowerCase() === item.id.toLowerCase())) {
    return { ok: false, error: `An item with ID ${item.id} already exists in the item master.` };
  }
  itemRows.unshift(item);
  return { ok: true };
}

export function getCatalogItem(id: string): CatalogItem | undefined {
  return getCatalogItems().find((i) => i.id === id);
}

export interface CatalogVendor {
  id: string;
  name: string;
  memberType: string;
  gstTreatment: string;
  state: string;
  status: string;
}

export function getCatalogVendors(): CatalogVendor[] {
  return vendorRows.map((v) => ({
    id: v.id,
    name: v.name,
    memberType: v.memberType,
    gstTreatment: v.gstTreatment,
    state: v.state,
    status: v.status,
  }));
}

export function getCatalogVendor(id: string): CatalogVendor | undefined {
  return getCatalogVendors().find((v) => v.id === id);
}

// ── Sample specification catalogue ──────────────────────────────────────────
// Sample data until the grouped Excel is available. Shape: group -> spec names.
// Only the spec names are quotable; the group is purely for organisation.
type SpecTemplate = Record<string, string[]>;

const GENERIC: SpecTemplate = {
  "General": ["Brand / Make", "Model / Part Number", "Grade / Quality"],
  "Technical": ["Material / Composition", "Dimensions / Size", "Standards / Certification"],
  "Commercial & Delivery": ["Packaging", "Shelf Life", "Warranty"],
};

const TEMPLATES: Record<string, SpecTemplate> = {
  // IT Consumables (Mouse, Keyboard)
  "EX-880005": {
    "General": ["Brand / Make", "Model / Part Number", "Product Type", "Colour"],
    "Connectivity": ["Interface (USB / Bluetooth)", "Wireless Range", "Receiver Type", "Operating System Compatibility"],
    "Performance": ["Sensor / Switch Type", "DPI / Key Travel", "Battery Type", "Battery Life"],
    "Compliance & Warranty": ["Certifications", "Warranty Period", "Country of Origin"],
  },
  // Network Switches & Cables
  "EX-880010": {
    "Hardware": ["Number of Ports", "Port Speed", "Uplink Ports", "PoE Budget", "Form Factor"],
    "Performance": ["Switching Capacity", "Forwarding Rate", "MAC Address Table Size", "Latency"],
    "Management": ["Layer Support (L2 / L3)", "Management Interface", "Supported Protocols", "VLAN Support"],
    "Power & Environment": ["Power Supply", "Operating Temperature", "Rack Mount Kit"],
    "Cabling": ["Cable Category", "Cable Length", "Shielding"],
    "Compliance & Warranty": ["Certifications", "Warranty Period", "Support SLA"],
  },
  // Ergonomic Office Chairs
  "EX-880009": {
    "General": ["Brand / Make", "Model", "Colour / Upholstery"],
    "Dimensions": ["Seat Width", "Seat Depth", "Backrest Height", "Overall Height Range"],
    "Ergonomics": ["Lumbar Support", "Armrest Type", "Headrest", "Seat Tilt Mechanism"],
    "Materials": ["Frame Material", "Seat Foam Density", "Base Material", "Castor Type"],
    "Compliance & Warranty": ["Load Capacity", "Certifications", "Warranty Period"],
  },
  // Printer Ink & Toner
  "EX-880004": {
    "General": ["Brand / Make", "Cartridge Model", "Colour"],
    "Compatibility": ["Compatible Printer Models", "OEM / Compatible", "Chip Type"],
    "Performance": ["Page Yield", "Print Quality (DPI)", "Cartridge Capacity"],
    "Commercial & Delivery": ["Packaging", "Shelf Life", "Warranty"],
  },
  // Office Stationery Supplies
  "EX-880001": {
    "General": ["Brand / Make", "Product List / Variants", "Grade / Quality"],
    "Technical": ["Material", "Size / Dimensions", "Standards / Certification"],
    "Commercial & Delivery": ["Packaging", "Minimum Order Quantity", "Replacement Policy"],
  },
};

let specSeq = 0;
const sid = (p: string) => `${p}-${++specSeq}`;

/** Fresh (unfilled) spec groups for an item, in catalogue order. */
export function buildSpecGroups(itemId: string): RfqSpecGroup[] {
  const template = TEMPLATES[itemId] ?? GENERIC;
  return Object.entries(template).map(([groupName, specNames]) => ({
    id: sid("grp"),
    name: groupName,
    specs: specNames.map((name) => ({ id: sid("spec"), name, value: "" })),
  }));
}

// ── Company delivery locations ──────────────────────────────────────────────
// Sample data: the Organization record keeps a single address, so multi-site
// locations are modelled here until organizations carry a location list.
const COMPANY_LOCATIONS: Record<string, string[]> = {
  "Acme Corp": ["Head Office, Chennai", "Warehouse – Sriperumbudur, Chennai"],
  "Globex Ltd": ["Registered Office, Bengaluru"],
  "Initech Inc": ["Corporate Office, Mumbai", "Plant 1 – Pune", "Distribution Centre – Hyderabad"],
};

export function getCompanyLocations(company: string): string[] {
  return COMPANY_LOCATIONS[company] ?? [];
}

// ── Mock AI specification suggestions ───────────────────────────────────────
// Rule-based stand-in (NOT Gemini). Suggests specs an item usually needs that
// are not on the RFQ yet.
const EXTRA_SPECS: Record<string, { group: string; name: string }[]> = {
  "EX-880005": [
    { group: "Connectivity", name: "Cable Length" },
    { group: "Performance", name: "Polling Rate" },
    { group: "General", name: "Packaging Contents" },
  ],
  "EX-880010": [
    { group: "Hardware", name: "SFP / SFP+ Slots" },
    { group: "Management", name: "SNMP / Syslog Support" },
    { group: "Power & Environment", name: "Power Consumption" },
  ],
  "EX-880009": [
    { group: "Ergonomics", name: "Adjustable Seat Height Range" },
    { group: "Materials", name: "Fabric Abrasion Rating" },
    { group: "Compliance & Warranty", name: "Assembly / Installation" },
  ],
  "EX-880004": [
    { group: "Compatibility", name: "Page Yield Test Standard (ISO/IEC)" },
    { group: "Commercial & Delivery", name: "Return / Recycling Policy" },
  ],
};
const GENERIC_EXTRAS = [
  { group: "Compliance & Warranty", name: "Country of Origin" },
  { group: "Compliance & Warranty", name: "Test / Quality Certificates" },
  { group: "Commercial & Delivery", name: "Lead Time" },
  { group: "Commercial & Delivery", name: "After-sales Support" },
];

export function suggestSpecs(itemId: string, existingNames: string[]): { group: string; name: string }[] {
  const have = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  return [...(EXTRA_SPECS[itemId] ?? []), ...GENERIC_EXTRAS].filter((s) => !have.has(s.name.toLowerCase()));
}

export function newSpecId(): string {
  return sid("spec");
}
export function newGroupId(): string {
  return sid("grp");
}
