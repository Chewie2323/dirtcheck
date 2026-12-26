import { BatchScreener } from "@/components/batch-screener";

export const metadata = { title: "Batch screen" };

export default function BatchDealsPage() {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Pipeline</p>
        <h1 className="font-serif text-4xl tracking-tight">Batch parcel screener</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Upload a CSV of candidate parcels and, optionally, a county comps CSV. Dirt Check runs the buy box on every row
          with $0 paid APIs. Matching comps are used when county, state, or FIPS line up. A baseline $/acre is used only
          when you provide it, and it is labeled as a baseline — never as invented sales.
        </p>
      </div>
      <BatchScreener />
    </div>
  );
}
