import { formatNaira } from "@/domain/money/money";

export function Money({ kobo, className }: { kobo: number; className?: string }) {
  return (
    <span className={className} style={{ fontVariantNumeric: "tabular-nums", color: kobo < 0 ? "var(--bad)" : undefined }}>
      {formatNaira(kobo)}
    </span>
  );
}
