"use client";

export function PrintPacketButton({ label = "Print / Save PDF" }: { label?: string }) {
  return (
    <button
      type="button"
      className="inline-flex h-10 items-center rounded-md bg-pine px-4 text-sm font-medium text-paper print:hidden"
      onClick={() => window.print()}
    >
      {label}
    </button>
  );
}
