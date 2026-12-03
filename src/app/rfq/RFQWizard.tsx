import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Building2, Save, Send, X } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "../components/ui/alert-dialog";
import { RFQSummary } from "./RFQReview";
import { StepCompany, StepDetails, StepItems, StepSpecs, StepVendors } from "./RFQSteps";
import * as store from "./rfqStore";
import { PrimaryButton, SecondaryButton, SectionCard, StatusBadge, Stepper } from "./rfqUi";

const STEPS = ["Company", "Details", "Items", "Specifications", "Vendors", "Review & Send"];

interface Props {
  rfqId: string;
  onClose: () => void;
  onSent: (id: string) => void;
}

export function RFQWizard({ rfqId, onClose, onSent }: Props) {
  const rfq = store.useRfq(rfqId);
  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(step);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Every step opens at its top, not wherever the previous step was scrolled to.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step]);
  const [confirmSend, setConfirmSend] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!rfq) return null;

  const go = (i: number) => {
    setStep(i);
    setMaxReached((m) => Math.max(m, i));
    setError(null);
  };

  const close = () => {
    if (store.isBlankDraft(rfq)) store.deleteDraft(rfq.id);
    onClose();
  };

  const issues = store.validateForSend(rfq);
  const warnings = store.warningsForSend(rfq);
  const canAdvance = step === 0 ? !!rfq.company : true;

  const doSend = () => {
    const res = store.sendRfq(rfq.id);
    setConfirmSend(false);
    if (res.ok === false) setError(res.error);
    else onSent(rfq.id);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-8 py-3 flex-shrink-0" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="flex items-center gap-3 min-w-0">
          <span style={{ fontSize: 14, fontWeight: 600 }}>{rfq.title || "New RFQ"}</span>
          <span style={{ fontSize: 12, color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>{rfq.id}</span>
          <StatusBadge status={rfq.status} />
          {rfq.company && (
            <span className="inline-flex items-center gap-1.5 rounded-full" style={{ padding: "2px 10px", fontSize: 11, background: "var(--muted)" }}>
              <Building2 size={11} />{rfq.company}
            </span>
          )}
        </div>
        <button onClick={close} title="Close" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}>
          <X size={16} />
        </button>
      </div>

      <div className="px-8 py-2 flex-shrink-0" style={{ borderBottom: "1px solid var(--border)" }}>
        <Stepper steps={STEPS} current={step} onSelect={go} maxReached={rfq.company ? Math.max(maxReached, 1) : maxReached} />
      </div>

      {/* Body */}
      <div ref={bodyRef} className="flex-1 overflow-y-auto px-8 py-6">
        <div className="flex flex-col gap-4">
          {step === 0 && <StepCompany rfq={rfq} />}
          {step === 1 && <StepDetails rfq={rfq} />}
          {step === 2 && <StepItems rfq={rfq} />}
          {step === 3 && <StepSpecs rfq={rfq} />}
          {step === 4 && <StepVendors rfq={rfq} />}
          {step === 5 && (
            <>
              {issues.length > 0 ? (
                <SectionCard title="Complete before sending">
                  <ul className="flex flex-col gap-1.5">
                    {issues.map((m) => (
                      <li key={m} className="flex items-start gap-2" style={{ fontSize: 12.5 }}>
                        <AlertTriangle size={13} style={{ color: "#fbbf24", marginTop: 2, flexShrink: 0 }} />{m}
                      </li>
                    ))}
                  </ul>
                </SectionCard>
              ) : (
                <div className="rounded-lg px-4 py-3" style={{ background: "var(--muted)", fontSize: 12.5 }}>
                  Everything is in place. Review the details below, then send the RFQ to {rfq.vendorIds.length} vendor(s).
                </div>
              )}
              {warnings.length > 0 && (
                <SectionCard title="Heads up">
                  <ul className="flex flex-col gap-1.5">
                    {warnings.map((m) => (
                      <li key={m} className="flex items-start gap-2" style={{ fontSize: 12.5 }}>
                        <AlertTriangle size={13} style={{ color: "#fbbf24", marginTop: 2, flexShrink: 0 }} />{m}
                      </li>
                    ))}
                  </ul>
                </SectionCard>
              )}
              <RFQSummary rfq={rfq} onEdit={go} />
            </>
          )}
          {error && <p style={{ fontSize: 12.5, color: "#ef4444" }}>{error}</p>}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-8 py-3 flex-shrink-0" style={{ borderTop: "1px solid var(--border)", background: "var(--card)" }}>
        <SecondaryButton icon={<ArrowLeft size={12} />} disabled={step === 0} onClick={() => go(step - 1)}>Back</SecondaryButton>
        <div className="flex items-center gap-2">
          <SecondaryButton icon={<Save size={12} />} onClick={close}>Save as draft</SecondaryButton>
          {step < STEPS.length - 1 ? (
            <PrimaryButton icon={<ArrowRight size={12} />} disabled={!canAdvance} onClick={() => go(step + 1)}>Next</PrimaryButton>
          ) : (
            <PrimaryButton icon={<Send size={12} />} disabled={issues.length > 0} onClick={() => setConfirmSend(true)}>Send RFQ</PrimaryButton>
          )}
        </div>
      </div>

      <AlertDialog open={confirmSend} onOpenChange={setConfirmSend}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send {rfq.id} to vendors?</AlertDialogTitle>
            <AlertDialogDescription>
              {rfq.items.length} item(s) will be sent to {rfq.vendorIds.length} vendor(s), closing {store.formatDate(rfq.closingDate)}.
              Once sent, the RFQ is locked and can no longer be edited.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doSend}>Send RFQ</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
