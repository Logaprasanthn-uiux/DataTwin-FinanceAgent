import { useState } from "react";
import { Plus, RotateCcw, Trash2, X } from "lucide-react";
import { DEFAULT_BUCKETS, MAX_BUCKETS, MAX_DAYS, PRESETS, buildNotDue, buildOverdue, getArCompany, getBucketConfig, saveBucketConfig, validateEdges, type BucketConfig } from "./bucketConfig";
import { AR_COLORS } from "./arUi";

const input: React.CSSProperties = { fontSize: 13, border: "1px solid var(--border)", background: "var(--input-background)", color: "var(--foreground)", borderRadius: 8, padding: "6px 10px", width: 90 };

const toDraft = (c: BucketConfig) => ({ notDue: c.notDue.map(String), overdue: c.overdue.map(String) });
const parse = (xs: string[]) => xs.map((x) => (x.trim() === "" ? NaN : Number(x)));

function Editor({ title, color, values, onChange, build }: { title: string; color: string; values: string[]; onChange: (v: string[]) => void; build: (e: number[]) => { label: string }[] }) {
  const nums = parse(values);
  const error = validateEdges(nums);
  const last = nums[nums.length - 1];
  return (
    <section className="rounded-lg overflow-hidden" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
      <div className="px-4 py-2" style={{ background: "var(--muted)", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 11, fontWeight: 600, color, textTransform: "uppercase", letterSpacing: "0.05em" }}>{title}</span>
      </div>
      <div className="p-4 flex flex-col gap-2">
        <p style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}>Upper limit of each bucket, in days. The last bucket is open-ended.</p>
        {values.map((v, i) => (
          <div key={i} className="flex items-center gap-2">
            <span style={{ fontSize: 12, color: "var(--muted-foreground)", width: 62 }}>Bucket {i + 1}</span>
            <input
              style={{ ...input, borderColor: error ? "#e54d4d" : "var(--border)" }}
              inputMode="numeric"
              value={v}
              onChange={(e) => onChange(values.map((x, k) => (k === i ? e.target.value.replace(/[^\d]/g, "") : x)))}
            />
            <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>days</span>
            <button
              onClick={() => onChange(values.filter((_, k) => k !== i))}
              disabled={values.length <= 1}
              title="Remove bucket"
              style={{ background: "none", border: "none", cursor: values.length <= 1 ? "not-allowed" : "pointer", color: "var(--muted-foreground)", opacity: values.length <= 1 ? 0.3 : 1 }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        <div>
          <button
            onClick={() => onChange([...values, String(Math.min(MAX_DAYS, (Number.isInteger(last) ? last : 0) + 30))])}
            disabled={values.length >= MAX_BUCKETS}
            className="flex items-center gap-1"
            style={{ background: "none", border: "none", color: "#6b8cff", fontSize: 12, cursor: values.length >= MAX_BUCKETS ? "not-allowed" : "pointer", padding: 0, opacity: values.length >= MAX_BUCKETS ? 0.4 : 1 }}
          >
            <Plus size={13} /> Add bucket {values.length >= MAX_BUCKETS && `(max ${MAX_BUCKETS})`}
          </button>
        </div>
        {error ? (
          <p style={{ fontSize: 12, color: "#e54d4d" }}>{error}</p>
        ) : (
          <p style={{ fontSize: 12, color: "var(--muted-foreground)" }}>
            Preview: <b style={{ color: "var(--foreground)", fontWeight: 600 }}>{build(nums).map((b) => b.label.replace(" days", "").replace("Due in ", "")).join(" · ")}</b> days
          </p>
        )}
      </div>
    </section>
  );
}

export type BucketList = "notDue" | "overdue";

export function ARBucketSettings({ which, onClose }: { which: BucketList; onClose: () => void }) {
  const [draft, setDraft] = useState(() => toDraft(getBucketConfig()));
  const company = getArCompany();
  const valid = !validateEdges(parse(draft[which]));
  const apply = (c: BucketConfig) => setDraft((d) => ({ ...d, [which]: c[which].map(String) }));
  const isNotDue = which === "notDue";

  return (
    <div className="fixed inset-0 flex justify-end" style={{ background: "rgba(0,0,0,0.3)", zIndex: 1050 }} onClick={onClose}>
      <div className="h-full flex flex-col" style={{ width: 460, background: "var(--background)", borderLeft: "1px solid var(--border)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5" style={{ height: 56, borderBottom: "1px solid var(--border)", flexShrink: 0, background: "var(--card)" }}>
          <div>
            <p style={{ fontSize: 14, fontWeight: 600 }}>Configure {isNotDue ? "Not Due" : "Overdue"} buckets</p>
            <p style={{ fontSize: 11, color: "var(--muted-foreground)" }}>Settings for {company}</p>
          </div>
          <button onClick={onClose} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5" style={{ border: "1px solid var(--border)", background: "none", cursor: "pointer", color: "var(--foreground)", fontSize: 12, fontWeight: 500 }}><X size={14} /> Close</button>
        </div>

        <div className="flex-1 overflow-auto p-5 flex flex-col gap-4">
          <div>
            <p style={{ fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Presets</p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button key={p.name} onClick={() => apply(p.config)} className="rounded-lg px-3 py-1.5" style={{ fontSize: 12, fontWeight: 500, border: "1px solid var(--border)", background: "var(--card)", color: "var(--foreground)", cursor: "pointer" }}>{p.name}</button>
              ))}
            </div>
          </div>
          <Editor
            title={isNotDue ? "Not Due" : "Overdue"}
            color={isNotDue ? AR_COLORS.notDue : AR_COLORS.overdue}
            values={draft[which]}
            onChange={(v) => setDraft((d) => ({ ...d, [which]: v }))}
            build={isNotDue ? buildNotDue : buildOverdue}
          />
          <p style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}>Due today is always shown on its own. Changes apply to the dashboard, the drill-down and the flash report for {company}.</p>
        </div>

        <div className="flex items-center justify-between px-5 py-3" style={{ borderTop: "1px solid var(--border)", background: "var(--card)" }}>
          <button onClick={() => apply(DEFAULT_BUCKETS)} className="flex items-center gap-1.5" style={{ background: "none", border: "none", cursor: "pointer", fontSize: 12, color: "var(--muted-foreground)" }}><RotateCcw size={13} /> Reset to default</button>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-3 py-1.5" style={{ fontSize: 12, fontWeight: 500, border: "1px solid var(--border)", background: "none", cursor: "pointer", color: "var(--foreground)" }}>Cancel</button>
            <button
              disabled={!valid}
              onClick={() => { saveBucketConfig({ ...getBucketConfig(), [which]: parse(draft[which]) }); onClose(); }}
              className="rounded-lg px-3 py-1.5"
              style={{ fontSize: 12, fontWeight: 500, border: "none", background: "var(--foreground)", color: "var(--background)", cursor: valid ? "pointer" : "not-allowed", opacity: valid ? 1 : 0.4 }}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
