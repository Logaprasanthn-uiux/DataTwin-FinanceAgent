import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../components/ui/accordion";
import { Trash2 } from "lucide-react";
import { Pill } from "./rfqUi";
import type { RfqItem } from "./types";

interface Props {
  item: RfqItem;
  editable: boolean;
  onChange?: (specId: string, value: string) => void;
  onRemove?: (specId: string) => void;
}

/**
 * Specs of one item, grouped for readability. Groups are collapsible; only the
 * specs themselves are quotable. Order is exactly the catalogue order.
 */
export function SpecGroups({ item, editable, onChange, onRemove }: Props) {
  return (
    <Accordion type="multiple" defaultValue={[item.specGroups[0]?.id]} className="flex flex-col gap-2">
      {item.specGroups.map((g) => {
        const filled = g.specs.filter((s) => s.value.trim()).length;
        const complete = filled === g.specs.length;
        return (
          <AccordionItem
            key={g.id}
            value={g.id}
            className="rounded-lg overflow-hidden"
            style={{ border: "1px solid var(--border)", background: "var(--card)" }}
          >
            <AccordionTrigger className="px-4 py-2.5 items-center hover:no-underline">
              <span className="flex items-center gap-2">
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>{g.name}</span>
                <Pill>{filled}/{g.specs.length}{complete ? " ✓" : ""}</Pill>
              </span>
            </AccordionTrigger>
            <AccordionContent>
              <div className="flex flex-col" style={{ borderTop: "1px solid var(--border)" }}>
                {g.specs.map((s, i) => (
                  <div
                    key={s.id}
                    className="grid items-center gap-4 px-4 py-2"
                    style={{ gridTemplateColumns: editable && onRemove ? "minmax(140px, 1fr) minmax(0, 2fr) 24px" : "minmax(140px, 1fr) minmax(0, 2fr)", borderTop: i ? "1px solid var(--border)" : "none" }}
                  >
                    <span style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>{s.name}</span>
                    {editable ? (
                      <input
                        value={s.value}
                        onChange={(e) => onChange?.(s.id, e.target.value)}
                        placeholder="Enter required value"
                        style={{
                          height: 30, background: "var(--secondary)", border: "1px solid var(--border)", borderRadius: 6,
                          outline: "none", fontSize: 12.5, color: "var(--foreground)", padding: "0 8px", width: "100%",
                        }}
                      />
                    ) : (
                      <span style={{ fontSize: 12.5, color: s.value ? "var(--foreground)" : "var(--muted-foreground)" }}>
                        {s.value || "—"}
                      </span>
                    )}
                    {editable && onRemove && (
                      <button
                        onClick={() => onRemove(s.id)} title="Remove specification"
                        style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)", padding: 0 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
