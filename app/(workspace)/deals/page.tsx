import Link from "next/link";
import { DealFiltersForm, DealsTable, PipelineSummaryCards } from "@/components/deals-pipeline";
import { listDeals } from "@/lib/deals";
import { demoMode } from "@/lib/features";
import { filterDeals, parseDealFilters, pipelineSummary, sortDeals } from "@/lib/pipeline";
import { SAMPLE_PARCELS } from "@/lib/samples";
import { requireWorkspace } from "@/lib/workspace";

export const metadata = { title: "Deals" };

export default async function DealsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const workspace = await requireWorkspace();
  const params = await searchParams;
  const filters = parseDealFilters(params);
  const rows = await listDeals(workspace.organization.id);
  const filtered = sortDeals(filterDeals(rows, filters), filters.sort);
  const summary = pipelineSummary(rows);
  const counties = [...new Set(rows.map((row) => row.county).filter(Boolean))].sort();
  const states = [...new Set(rows.map((row) => row.state).filter(Boolean))].sort();
  const exportQuery = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) exportQuery.set(key, value);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Workspace</p>
          <h1 className="font-serif text-4xl tracking-tight">Deals</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
            Pipeline for {workspace.organization.name.replace(/\.$/, "")}. Search, filter, and export the buy boxes already saved in this workspace.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/deals/export${exportQuery.size ? `?${exportQuery.toString()}` : ""}`}
            className="inline-flex h-10 items-center rounded-md border border-line bg-card px-4 text-sm font-medium"
          >
            Export CSV
          </Link>
          <Link href="/deals/batch" className="inline-flex h-10 items-center rounded-md border border-line bg-card px-4 text-sm font-medium">
            Batch screen
          </Link>
          <Link href="/deals/new" className="inline-flex h-10 items-center rounded-md bg-pine px-4 text-sm font-medium text-paper">
            New deal
          </Link>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-card p-6">
          <h2 className="font-semibold">No deals in this workspace yet</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
            Add a parcel by APN and state, or batch-screen a CSV of candidate parcels. Dirt Check builds the offer range from comps you import.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/deals/new" className="inline-flex h-10 items-center rounded-md bg-pine px-4 text-sm font-medium text-paper">
              Add your first deal
            </Link>
            <Link href="/deals/batch" className="inline-flex h-10 items-center rounded-md border border-line px-4 text-sm font-medium">
              Screen a CSV
            </Link>
          </div>
          {demoMode() ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {SAMPLE_PARCELS.map((sample) => (
              <Link key={sample.id} href={`/deals/new?sample=${sample.id}`} className="rounded-lg border border-line p-4 hover:border-pine">
                <p className="font-medium">{sample.title}</p>
                <p className="mt-1 text-sm text-muted">{sample.intake.address}</p>
                <p className="mt-2 text-xs text-muted">{sample.blurb}</p>
              </Link>
            ))}
          </div>
          ) : null}
        </div>
      ) : (
        <>
          <PipelineSummaryCards summary={summary} />
          <DealFiltersForm filters={filters} counties={counties} states={states} />
          {filtered.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line bg-card p-6 text-sm text-muted">
              No deals match those filters.
            </p>
          ) : (
            <DealsTable rows={filtered} />
          )}
        </>
      )}
    </div>
  );
}
