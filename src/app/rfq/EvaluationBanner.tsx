import { Sparkles } from "lucide-react";
import { CRITERIA, type Evaluation } from "./evaluation";
import { AI_COLOR, aiTint } from "./rfqUi";

/** Makes the evaluation source and criteria explicit. */
export function EvaluationBanner({ evaluation }: { evaluation: Evaluation }) {
  return (
    <div className="rounded-xl p-4 flex flex-col gap-3" style={{ background: aiTint("0d"), border: `1px solid ${aiTint("66")}` }}>
      <div className="flex items-center gap-2 flex-wrap">
        <Sparkles size={14} style={{ color: AI_COLOR }} />
        <span style={{ fontSize: 13, fontWeight: 600, color: AI_COLOR }}>AI vendor shortlist</span>
        <span className="rounded-full" style={{ padding: "1px 8px", fontSize: 10.5, fontWeight: 600, background: "var(--muted)", color: "var(--muted-foreground)" }}>
          MOCK · RULE-BASED, NOT GEMINI
        </span>
      </div>
      <p style={{ fontSize: 12.5 }}>{evaluation.recommendation}</p>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {CRITERIA.map((c) => (
          <span key={c.key} title={c.hint} style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}>
            {c.label} <strong style={{ color: "var(--foreground)" }}>{Math.round(c.weight * 100)}%</strong>
          </span>
        ))}
      </div>
    </div>
  );
}
