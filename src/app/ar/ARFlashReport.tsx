import { useMemo, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { arVersion, fmtDate, fmtInrFull, flashReportCsv, getFlashReport, subscribeAr, type FlashRow } from "./arStore";
import { iso, today } from "./seed";
import { getOverdueBuckets } from "./bucketConfig";
import { AR_COLORS } from "./arUi";

const th: React.CSSProperties = {
  fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", padding: "10px 12px", textTransform: "uppercase",
  letterSpacing: "0.04em", whiteSpace: "nowrap", textAlign: "right", position: "sticky", top: 0, background: "var(--card)", borderBottom: "1px solid var(--border)",
};
const td: React.CSSProperties = { fontSize: 12.5, padding: "10px 12px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap", textAlign: "right" };

const cell = (v: number, color?: string) => (
  <span style={{ color: v === 0 ? "var(--muted-foreground)" : color }}>{v === 0 ? "–" : fmtInrFull(v)}</span>
);

export function ARFlashReport() {
  const todayIso = iso(today());
  const yesterday = iso(new Date(today().getTime() - 86400000));
  const [asOn, setAsOn] = useState(yesterday);
  const ver = useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const rep = useMemo(() => getFlashReport(asOn), [asOn, ver]);

  const download = () => {
    const blob = new Blob([flashReportCsv(rep)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `AR_Flash_Report_${asOn}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const body = (r: FlashRow, bold = false) => (
    <>
      <td style={{ ...td, fontWeight: 600 }}>{fmtInrFull(r.outstanding)}</td>
      <td style={td}>{cell(r.notDue, AR_COLORS.notDue)}</td>
      <td style={td}>{cell(r.dueToday, AR_COLORS.dueToday)}</td>
      {r.overdueBuckets.map((v, i) => <td key={i} style={td}>{cell(v, AR_COLORS.overdue)}</td>)}
      <td style={{ ...td, fontWeight: 600, borderLeft: "1px solid var(--border)" }}>{cell(r.overdue, AR_COLORS.overdue)}</td>
      <td style={{ ...td, borderLeft: "1px solid var(--border)" }}>{cell(r.collectedLater, "#16a34a")}</td>
      <td style={td}>{cell(r.reversedLater, "#e54d4d")}</td>
      {bold && null}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <p style={{ fontSize: 14, fontWeight: 600 }}>Flash report · as on {fmtDate(asOn)}</p>
          <p style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 2 }}>
            Outstanding is frozen as it stood on that date. Collections and reversals that happened afterwards are shown separately.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2" style={{ fontSize: 12, color: "var(--muted-foreground)" }}>
            As on
            <input
              type="date"
              value={asOn}
              max={todayIso}
              onChange={(e) => e.target.value && setAsOn(e.target.value)}
              className="rounded-lg px-2 py-1"
              style={{ fontSize: 12, border: "1px solid var(--border)", background: "var(--card)", color: "var(--foreground)" }}
            />
          </label>
          <button onClick={download} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5" style={{ fontSize: 12, fontWeight: 500, border: "none", background: "var(--foreground)", color: "var(--background)", cursor: "pointer" }}>
            <Download size={13} /> Download
          </button>
        </div>
      </div>

      <div className="rounded-xl overflow-auto" style={{ background: "var(--card)", border: "1px solid var(--border)", maxHeight: 560 }}>
        <table className="w-full" style={{ borderCollapse: "separate", borderSpacing: 0 }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: "left" }}>Customer</th>
              <th style={th}>Total Outstanding</th>
              <th style={th}>Not Due</th>
              <th style={th}>Due Today</th>
              {getOverdueBuckets().map((b) => <th key={b.id} style={th}>{b.label}</th>)}
              <th style={{ ...th, borderLeft: "1px solid var(--border)" }}>Total Overdue</th>
              <th style={{ ...th, borderLeft: "1px solid var(--border)" }}>Collected Later</th>
              <th style={th}>Reversed Later</th>
            </tr>
          </thead>
          <tbody>
            {rep.rows.map((r) => (
              <tr key={r.customer.id}>
                <td style={{ ...td, textAlign: "left", fontWeight: 500 }}>{r.customer.name}</td>
                {body(r)}
              </tr>
            ))}
            <tr style={{ background: "var(--muted)" }}>
              <td style={{ ...td, textAlign: "left", fontWeight: 700 }}>Total</td>
              {body(rep.totals, true)}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
