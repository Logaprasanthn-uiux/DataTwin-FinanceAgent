import { useState } from "react";
import { Plus, Sparkles, X } from "lucide-react";
import { suggestSpecs } from "./catalog";
import * as store from "./rfqStore";
import { AI_COLOR, aiTint, SecondaryButton } from "./rfqUi";
import type { Rfq, RfqItem } from "./types";

const input: React.CSSProperties = {
  height: 30, background: "var(--secondary)", border: "1px solid var(--border)", borderRadius: 6,
  outline: "none", fontSize: 12.5, color: "var(--foreground)", padding: "0 8px",
};

/** Add a custom specification, or ask the (mock) AI which ones this item usually needs. */
export function SpecTools({ rfq, item }: { rfq: Rfq; item: RfqItem }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [group, setGroup] = useState(item.specGroups[0]?.name ?? "Additional");
  const [suggestions, setSuggestions] = useState<{ group: string; name: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const existing = () => item.specGroups.flatMap((g) => g.specs.map((s) => s.name));

  const add = () => {
    const res = store.addSpec(rfq.id, item.id, group, name, value);
    if (res.ok === false) { setError(res.error); return; }
    setName(""); setValue(""); setError(null); setAdding(false);
  };

  const addSuggested = (s: { group: string; name: string }) => {
    const res = store.addSpec(rfq.id, item.id, s.group, s.name, "", "user");
    if (res.ok === false) { setError(res.error); return; }
    setError(null);
    setSuggestions((cur) => (cur ? cur.filter((x) => x.name !== s.name) : cur));
  };

  const groups = [...new Set([...item.specGroups.map((g) => g.name), "Additional"])];

  return (
    <div className="flex flex-col gap-2 mt-3">
      <div className="flex items-center gap-2">
        <SecondaryButton icon={<Plus size={12} />} onClick={() => setAdding((a) => !a)}>Add specification</SecondaryButton>
        <button
          onClick={() => setSuggestions(suggestSpecs(item.itemId, existing()))}
          className="inline-flex items-center gap-1.5 rounded-lg"
          style={{ height: 30, padding: "0 12px", fontSize: 12, fontWeight: 500, cursor: "pointer", color: AI_COLOR, background: aiTint("14"), border: `1px solid ${aiTint("66")}` }}
        >
          <Sparkles size={12} /> Suggest with AI
        </button>
      </div>

      {adding && (
        <div className="flex items-center gap-2 flex-wrap rounded-lg p-3" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
          <select value={group} onChange={(e) => setGroup(e.target.value)} style={{ ...input, minWidth: 150 }}>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <input style={{ ...input, flex: 1, minWidth: 160 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Specification name" />
          <input style={{ ...input, flex: 1, minWidth: 160 }} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Required value (optional)" />
          <SecondaryButton onClick={add} disabled={!name.trim()}>Add</SecondaryButton>
        </div>
      )}

      {suggestions && (
        <div className="rounded-lg p-3 flex flex-col gap-2" style={{ border: `1px solid ${aiTint("66")}`, background: aiTint("0d") }}>
          <div className="flex items-center gap-2">
            <Sparkles size={13} style={{ color: AI_COLOR }} />
            <span style={{ fontSize: 12.5, fontWeight: 600, color: AI_COLOR }}>AI suggested specifications</span>
            <span className="rounded-full" style={{ padding: "1px 8px", fontSize: 10.5, fontWeight: 600, background: "var(--muted)", color: "var(--muted-foreground)" }}>MOCK · NOT GEMINI</span>
            <button onClick={() => setSuggestions(null)} style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}><X size={14} /></button>
          </div>
          {suggestions.length === 0 ? (
            <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>Nothing more to suggest — this item already covers the usual specifications.</p>
          ) : (
            <>
              <p style={{ fontSize: 12, color: "var(--muted-foreground)" }}>Click a suggestion to add it to {item.name}.</p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s.name}
                    onClick={() => addSuggested(s)}
                    className="inline-flex items-center gap-1 rounded-full"
                    style={{ padding: "3px 10px", fontSize: 12, cursor: "pointer", color: "var(--foreground)", background: "var(--card)", border: `1px solid ${aiTint("66")}` }}
                  >
                    <Plus size={11} style={{ color: AI_COLOR }} />{s.name}
                    <span style={{ fontSize: 10.5, color: "var(--muted-foreground)" }}>· {s.group}</span>
                  </button>
                ))}
              </div>
              <div>
                <button
                  onClick={() => suggestions.forEach(addSuggested)}
                  style={{ background: "none", border: "none", cursor: "pointer", fontSize: 12, color: AI_COLOR, padding: 0, fontWeight: 500 }}
                >
                  Add all ({suggestions.length})
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {error && <p style={{ fontSize: 12, color: "#ef4444" }}>{error}</p>}
    </div>
  );
}
