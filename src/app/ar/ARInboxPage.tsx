import { Inbox } from "lucide-react";

// Placeholder until the AR Inbox screen is built (next phase): Overdue / Due / Not Due cards, invoice list on the
// left, invoice detail on the right.
export function ARInboxPage() {
  return (
    <main className="flex-1 overflow-y-auto px-8 py-6 flex items-center justify-center">
      <div className="flex flex-col items-center gap-2 text-center" style={{ maxWidth: 360 }}>
        <span className="flex items-center justify-center rounded-full" style={{ width: 40, height: 40, background: "rgba(107,140,255,0.12)", color: "#6b8cff" }}>
          <Inbox size={18} />
        </span>
        <p style={{ fontSize: 14, fontWeight: 600 }}>AR Inbox</p>
        <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>
          This screen is the next phase: Overdue, Due and Not Due cards, with the invoice list on the left and the invoice detail on the right.
        </p>
      </div>
    </main>
  );
}
