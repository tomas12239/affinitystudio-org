import HuggingFaceConnectShortcut from "@/components/huggingface/hf-connect-shortcut";

interface HuggingFaceFailureConnectionCtaProps {
  connected: boolean;
  connectionId: string;
  summary: string;
  connectLabel: string;
  connectedLabel: string;
}

export default function HuggingFaceFailureConnectionCta({
  connected,
  connectionId,
  summary,
  connectLabel,
  connectedLabel,
}: HuggingFaceFailureConnectionCtaProps) {
  return (
    <div
      data-testid="hf-failure-connection"
      className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.07] p-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm font-semibold leading-6 text-amber-50/90">
        <span>{summary}</span>
      </p>
      <HuggingFaceConnectShortcut
        connected={connected}
        connectionId={connectionId}
        connectLabel={connectLabel}
        connectedLabel={connectedLabel}
        testId="hf-failure-connect-button"
        className="w-full shrink-0 sm:w-auto"
      />
    </div>
  );
}
