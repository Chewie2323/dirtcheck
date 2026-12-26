import Link from "next/link";
import { Badge } from "@/components/ui";
import { updateDealStatusAction } from "@/lib/actions";
import { acresLabel, dealTitle, formatDate, money } from "@/lib/format";
import {
  PIPELINE_LABELS,
  PIPELINE_STATUSES,
  normalizePipelineStatus,
  spreadVsOffer,
  type DealFilters,
  type DealListRow,
  type PipelineSummary,
} from "@/lib/pipeline";
import { EXIT_LABELS, type ExitStrategy } from "@/lib/types";

export function PipelineSummaryCards({ summary }: { summary: PipelineSummary }) {
  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Metric label="Deals" value={String(summary.total)} />
      <Metric label="Target offer volume" value={money(summary.targetOfferVolume)} />
      <Metric label="Offer sent" value={String(summary.byStatus.offer_sent)} />
      <Metric label="Under contract" value={String(summary.byStatus.under_contract)} />
      <div className="rounded-lg border border-line bg-card p-4 sm:col-span-2 lg:col-span-4">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">By status</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {PIPELINE_STATUSES.map((status) => (
            <span key={status} className="rounded-full bg-paper-2 px-3 py-1 text-xs">
              {PIPELINE_LABELS[status]} · {summary.byStatus[status]}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

export function DealFiltersForm({
  filters,
  counties,
  states,
}: {
  filters: DealFilters;
  counties: string[];
  states: string[];
}) {
  return (
    <form method="get" className="grid gap-3 rounded-lg border border-line bg-card p-4 md:grid-cols-4">
      <label className="md:col-span-2">
        <span className="text-xs font-medium text-muted">Search</span>
        <input
          name="q"
          defaultValue={filters.q}
          placeholder="Address, APN, county, or state"
          className="mt-1 h-10 w-full rounded-md border border-line bg-card px-3 text-sm"
        />
      </label>
      <label>
        <span className="text-xs font-medium text-muted">Status</span>
        <select name="status" defaultValue={filters.status} className="mt-1 h-10 w-full rounded-md border border-line bg-card px-3 text-sm">
          <option value="">All statuses</option>
          {PIPELINE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {PIPELINE_LABELS[status]}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="text-xs font-medium text-muted">Confidence</span>
        <select name="confidence" defaultValue={filters.confidence} className="mt-1 h-10 w-full rounded-md border border-line bg-card px-3 text-sm">
          <option value="">All confidence</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </label>
      <label>
        <span className="text-xs font-medium text-muted">Primary exit</span>
        <select name="exit" defaultValue={filters.exit} className="mt-1 h-10 w-full rounded-md border border-line bg-card px-3 text-sm">
          <option value="">All exits</option>
          {Object.entries(EXIT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="text-xs font-medium text-muted">County</span>
        <select name="county" defaultValue={filters.county} className="mt-1 h-10 w-full rounded-md border border-line bg-card px-3 text-sm">
          <option value="">All counties</option>
          {counties.map((county) => (
            <option key={county} value={county}>
              {county}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="text-xs font-medium text-muted">State</span>
        <select name="state" defaultValue={filters.state} className="mt-1 h-10 w-full rounded-md border border-line bg-card px-3 text-sm">
          <option value="">All states</option>
          {states.map((state) => (
            <option key={state} value={state}>
              {state}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="text-xs font-medium text-muted">Sort</span>
        <select name="sort" defaultValue={filters.sort} className="mt-1 h-10 w-full rounded-md border border-line bg-card px-3 text-sm">
          <option value="updated">Updated date</option>
          <option value="target">Target offer</option>
          <option value="acres">Acres</option>
          <option value="confidence">Confidence</option>
        </select>
      </label>
      <div className="flex items-end gap-2 md:col-span-4">
        <button className="h-10 rounded-md bg-pine px-4 text-sm font-medium text-paper" type="submit">
          Apply filters
        </button>
        <Link href="/deals" className="inline-flex h-10 items-center px-2 text-sm text-muted hover:text-ink">
          Clear
        </Link>
      </div>
    </form>
  );
}

export function DealsTable({ rows }: { rows: DealListRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-paper-2 text-xs uppercase tracking-[0.12em] text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Parcel</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Exit</th>
            <th className="px-3 py-2 font-medium">Target</th>
            <th className="px-3 py-2 font-medium">Walk-away</th>
            <th className="px-3 py-2 font-medium">Asking</th>
            <th className="px-3 py-2 font-medium">Spread</th>
            <th className="px-3 py-2 font-medium">Confidence</th>
            <th className="px-3 py-2 font-medium">Updated</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const status = normalizePipelineStatus(row.status);
            const spread = spreadVsOffer(row.sellerAskingPrice, row.targetOffer);
            const tone = row.confidence === "high" || row.confidence === "medium" || row.confidence === "low" ? row.confidence : "neutral";
            return (
              <tr key={row.id} className="border-t border-line bg-card align-top">
                <td className="px-3 py-3">
                  <Link href={`/deals/${row.id}`} className="font-medium hover:underline">
                    {dealTitle(row.address, row.apn)}
                  </Link>
                  <p className="text-xs text-muted">
                    {row.county ? `${row.county} County` : "County not set"}
                    {row.state ? ` · ${row.state}` : ""} · {acresLabel(row.acres)}
                  </p>
                </td>
                <td className="px-3 py-3">
                  <form action={updateDealStatusAction} className="flex items-center gap-2">
                    <input type="hidden" name="dealId" value={row.id} />
                    <select
                      name="status"
                      defaultValue={status}
                      className="h-8 rounded-md border border-line bg-card px-2 text-xs"
                    >
                      {PIPELINE_STATUSES.map((value) => (
                        <option key={value} value={value}>
                          {PIPELINE_LABELS[value]}
                        </option>
                      ))}
                    </select>
                    <button className="text-xs font-medium text-pine hover:underline" type="submit">
                      Save
                    </button>
                  </form>
                </td>
                <td className="px-3 py-3">{EXIT_LABELS[row.exitStrategy as ExitStrategy] ?? row.exitStrategy}</td>
                <td className="px-3 py-3 tabular-nums">{money(row.targetOffer)}</td>
                <td className="px-3 py-3 tabular-nums">{money(row.walkAwayOffer)}</td>
                <td className="px-3 py-3 tabular-nums">{money(row.sellerAskingPrice)}</td>
                <td className="px-3 py-3 tabular-nums">{spread == null ? "—" : money(spread)}</td>
                <td className="px-3 py-3">
                  <Badge tone={tone}>{row.confidence ?? "—"}</Badge>
                </td>
                <td className="px-3 py-3 text-muted">{formatDate(row.updatedAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-lg border border-line bg-card p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="mt-2 font-serif text-3xl tracking-tight">{value}</p>
    </article>
  );
}
