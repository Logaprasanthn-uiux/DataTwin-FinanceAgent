// Aging-bucket settings, kept per company. Users give upper-bound days
// (e.g. 30, 60, 90) and the buckets are derived, so there can be no gaps or
// overlaps. Mock phase: stored in browser storage behind these functions, so a
// real settings table can replace them later without UI changes.

export interface BucketConfig {
  notDue: number[]; // upper limits in days until due; a final open-ended bucket is added
  overdue: number[]; // upper limits in days past due; a final open-ended bucket is added
}

export interface BucketDef { id: string; label: string; min: number; max: number }

export const MAX_BUCKETS = 8; // limits per list
export const MAX_DAYS = 999;
export const DEFAULT_BUCKETS: BucketConfig = { notDue: [30, 60], overdue: [30, 60, 120, 180] };

export const PRESETS: { name: string; config: BucketConfig }[] = [
  { name: "Default", config: DEFAULT_BUCKETS },
  { name: "30 / 60 / 90", config: { notDue: [30, 60, 90], overdue: [30, 60, 90] } },
  { name: "30 / 60 / 90 / 120 / 180", config: { notDue: [30, 60, 90], overdue: [30, 60, 90, 120, 180] } },
];

export function validateEdges(edges: number[]): string | null {
  if (edges.length < 1) return "Add at least one limit.";
  if (edges.length > MAX_BUCKETS) return `Use at most ${MAX_BUCKETS} limits.`;
  for (let i = 0; i < edges.length; i++) {
    const v = edges[i];
    if (!Number.isInteger(v) || v < 1) return "Limits must be whole numbers of 1 or more.";
    if (v > MAX_DAYS) return `Limits can be at most ${MAX_DAYS} days.`;
    if (i > 0 && v <= edges[i - 1]) return "Each limit must be larger than the one before.";
  }
  return null;
}

const cache = new Map<string, BucketDef[]>();
function build(prefix: "nd" | "od", edges: number[]): BucketDef[] {
  const key = `${prefix}:${edges.join(",")}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const lead = prefix === "nd" ? "Due in " : "";
  const out: BucketDef[] = [];
  let from = 1;
  edges.forEach((e, i) => {
    out.push({ id: `${prefix}-${i}`, label: `${lead}${from}–${e} days`, min: from, max: e });
    from = e + 1;
  });
  out.push({ id: `${prefix}-${edges.length}`, label: `${lead}${from}+ days`, min: from, max: Infinity });
  cache.set(key, out);
  return out;
}
export const buildNotDue = (edges: number[]) => build("nd", edges);
export const buildOverdue = (edges: number[]) => build("od", edges);

// ---- active company and storage ----
let company = "Acme Corp";
const configs = new Map<string, BucketConfig>();
const hooks: (() => void)[] = [];
export const onBucketsChanged = (cb: () => void) => { hooks.push(cb); };
const changed = () => hooks.forEach((h) => h());

export const getArCompany = () => company;
export function setArCompany(name: string) {
  if (name === company) return;
  company = name;
  changed();
}

const storageKey = (c: string) => `ar.buckets.${c}`;

export function getBucketConfig(c = company): BucketConfig {
  const hit = configs.get(c);
  if (hit) return hit;
  let cfg = DEFAULT_BUCKETS;
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(storageKey(c)) : null;
    if (raw) {
      const p = JSON.parse(raw) as BucketConfig;
      if (!validateEdges(p.notDue) && !validateEdges(p.overdue)) cfg = p;
    }
  } catch { /* fall back to defaults */ }
  configs.set(c, cfg);
  return cfg;
}

export function saveBucketConfig(cfg: BucketConfig, c = company) {
  if (validateEdges(cfg.notDue) || validateEdges(cfg.overdue)) return;
  configs.set(c, cfg);
  try { window.localStorage.setItem(storageKey(c), JSON.stringify(cfg)); } catch { /* ignore */ }
  changed();
}

export const resetBucketConfig = (c = company) => saveBucketConfig(DEFAULT_BUCKETS, c);

export const getNotDueBuckets = () => buildNotDue(getBucketConfig().notDue);
export const getOverdueBuckets = () => buildOverdue(getBucketConfig().overdue);
