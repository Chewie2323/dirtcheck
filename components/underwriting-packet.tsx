import { ComplianceNote } from "@/components/compliance-note";
import { Badge } from "@/components/ui";
import type { StoredAnalysis } from "@/lib/analyze";
import type { BuyBoxReport } from "@/lib/buybox/engine";
import { acresLabel, dealTitle, formatDate, money, ppa, signedPct } from "@/lib/format";
import { packetOfferView, redactAnalysisOffers } from "@/lib/share";
import {
  ACCESS_LABELS,
  EXIT_LABELS,
  FLOOD_LABELS,
  PROVIDER_LABELS,
  type DealIntake,
} from "@/lib/types";

function utilitiesLabel(intake: DealIntake): string {
  const parts = [
    intake.power ? "Power" : null,
    intake.water ? "Water" : null,
    intake.sewer ? "Sewer / septic" : null,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "None listed";
}

function triLabel(value: DealIntake["clearTitle"]): string {
  if (value === "yes") return "Yes";
  if (value === "no") return "No";
  return "Unknown";
}

export function UnderwritingPacket({
  workspaceName,
  intake,
  analysis,
  hideOffers = false,
  audience = "internal",
}: {
  workspaceName: string;
  intake: DealIntake;
  analysis: StoredAnalysis;
  hideOffers?: boolean;
  audience?: "internal" | "shared";
}) {
  const title = dealTitle(intake.address, intake.apn);
  const safeAnalysis = audience === "shared" ? redactAnalysisOffers(analysis, hideOffers) : analysis;

  return (
    <article className="packet-sheet space-y-6 rounded-xl border border-line bg-card p-5 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pine">Dirt Check underwriting packet</p>
          <h1 className="mt-2 max-w-3xl font-serif text-3xl tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-muted">{workspaceName}</p>
        </div>
        {safeAnalysis.kind === "report" ? (
          <Badge tone={safeAnalysis.confidence}>{safeAnalysis.confidence} confidence</Badge>
        ) : (
          <Badge tone="neutral">Pending comps</Badge>
        )}
      </header>

      <ComplianceNote compact />

      {audience === "shared" && hideOffers ? (
        <p className="rounded-md border border-line bg-paper px-3 py-2 text-sm text-muted">
          This packet shows market value and verified comps only. Internal offer prices are hidden.
        </p>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Subject parcel</h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Fact label="Address" value={intake.address || "—"} />
          <Fact label="APN" value={intake.apn || "—"} />
          <Fact label="County / state" value={[intake.county ? `${intake.county} County` : null, intake.state].filter(Boolean).join(", ") || "—"} />
          <Fact label="Acres" value={acresLabel(intake.acres)} />
          <Fact label="Access" value={ACCESS_LABELS[intake.roadAccess]} />
          <Fact label="Flood" value={`${FLOOD_LABELS[intake.flood]} · ${intake.floodPct}%`} />
          <Fact label="Utilities" value={utilitiesLabel(intake)} />
          <Fact label="Clear title" value={triLabel(intake.clearTitle)} />
          <Fact label="Survey on file" value={triLabel(intake.survey)} />
          <Fact label="Back taxes" value={money(intake.backTaxes)} />
          <Fact label="Liens" value={money(intake.liens)} />
          <Fact label="Mortgage" value={money(intake.mortgage)} />
        </dl>
      </section>

      {safeAnalysis.kind === "stub" ? (
        <section className="rounded-lg border border-gold/30 bg-gold-soft p-4 text-sm leading-6">
          <p className="font-semibold">Comps were not returned for this file.</p>
          <p className="mt-1">{safeAnalysis.stub.message}</p>
        </section>
      ) : (
        <ReportPacket intake={intake} report={safeAnalysis} hideOffers={hideOffers} />
      )}

      <p className="text-xs leading-5 text-muted">
        Prepared for interested-lead underwriting. Offer prices stay out of cold texts, mailers, and dialer scripts.
        {safeAnalysis.kind === "report"
          ? ` Analyzed ${formatDate(safeAnalysis.analyzedAt)} · ${PROVIDER_LABELS[safeAnalysis.provider] ?? safeAnalysis.provider}.`
          : ""}
      </p>
    </article>
  );
}

function ReportPacket({
  intake,
  report,
  hideOffers,
}: {
  intake: DealIntake;
  report: BuyBoxReport;
  hideOffers: boolean;
}) {
  const offers = packetOfferView(report, intake, hideOffers);
  return (
    <>
      {report.withheld ? (
        <div className="rounded-lg border border-stop/30 bg-stop-soft px-4 py-3 text-sm leading-6 text-stop">
          <p className="font-semibold">No offer on this file.</p>
          <p>{report.withholdReason}</p>
        </div>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Confidence and flags</h2>
        <p className="text-sm text-muted">
          {report.confidence} confidence
          {report.humanReview ? " · needs a human review" : ""}
          {report.confidenceReasons.length ? ` · ${report.confidenceReasons.join(" ")}` : ""}
        </p>
        {report.flags.length ? (
          <ul className="grid gap-2">
            {report.flags.map((flag) => (
              <li
                key={flag.text}
                className={
                  flag.severity === "stop"
                    ? "rounded-md border border-stop/30 bg-stop-soft px-3 py-2 text-sm text-stop"
                    : flag.severity === "watch"
                      ? "rounded-md border border-gold/30 bg-gold-soft px-3 py-2 text-sm text-gold"
                      : "rounded-md border border-line bg-paper px-3 py-2 text-sm text-muted"
                }
              >
                <span className="mr-2 text-[10px] font-semibold uppercase tracking-[0.14em]">{flag.severity}</span>
                {flag.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No flags on this file.</p>
        )}
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        <NumberCard label="Market value" value={money(offers.marketValue)} hint="Comp-indicated retail, not an offer" />
        {offers.showOfferPrices ? (
          <>
            <NumberCard label="Target opening" value={money(offers.target)} hint="Where a conversation can start" />
            <NumberCard label="Walk-away" value={money(offers.walkAway)} hint="Max after costs and minimum profit" />
          </>
        ) : (
          <>
            <NumberCard label="Adjusted $/acre" value={ppa(report.math.adjustedPricePerAcre)} hint="After size and feature adjustments" />
            <NumberCard label="Verified comps" value={String(report.kept.length)} hint="Sales that survived the screens" />
          </>
        )}
      </section>

      {offers.showFourExits ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">All four exits</h2>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-paper-2 text-xs uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Exit</th>
                  {offers.exits.map((exit) => (
                    <th
                      key={exit.strategy}
                      className={`px-3 py-2 font-medium ${exit.strategy === intake.exitStrategy ? "bg-moss text-pine" : ""}`}
                    >
                      {exit.label}
                      {exit.strategy === intake.exitStrategy ? " · primary" : ""}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <ExitRow label="Exit factor" values={offers.exits.map((exit) => `${Math.round(exit.exitFactor * 100)}%`)} primary={intake.exitStrategy} exits={offers.exits} />
                <ExitRow label="Exit value" values={offers.exits.map((exit) => money(exit.exitValue))} primary={intake.exitStrategy} exits={offers.exits} />
                <ExitRow label="Walk-away offer" values={offers.exits.map((exit) => money(exit.walkAway))} primary={intake.exitStrategy} exits={offers.exits} />
                <ExitRow label="Target offer" values={offers.exits.map((exit) => money(exit.target))} primary={intake.exitStrategy} exits={offers.exits} />
                <ExitRow label="Est. profit" values={offers.exits.map((exit) => money(exit.estimatedProfit))} primary={intake.exitStrategy} exits={offers.exits} />
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">{hideOffers ? "Market value math" : "Market value and offer math"}</h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Fact label="Median $/acre" value={ppa(report.math.medianPricePerAcre)} />
          <Fact label="Size adjustment" value={signedPct(report.math.sizeAdjustment)} />
          <Fact label="Feature adjustment" value={signedPct(report.math.featureAdjustment)} />
          <Fact label="Adjusted $/acre" value={ppa(report.math.adjustedPricePerAcre)} />
          <Fact label="Market value" value={money(report.math.marketValue)} />
          {offers.showOfferPrices ? (
            <>
              <Fact label="Primary exit" value={EXIT_LABELS[intake.exitStrategy]} />
              <Fact label="Exit factor" value={`${Math.round(report.math.exitFactor * 100)}%`} />
              <Fact label="Exit value" value={money(report.math.exitValue)} />
              <Fact label="Total costs" value={money(report.math.totalCosts)} />
              <Fact label="After costs" value={money(report.math.afterCosts)} />
              <Fact label="Minimum profit" value={money(report.math.minProfit)} />
              <Fact label="Walk-away" value={money(report.math.walkAway)} />
              <Fact label="Target" value={money(report.math.target)} />
            </>
          ) : null}
        </dl>
        {report.math.featureLines.length ? (
          <ul className="grid gap-1 text-sm text-muted">
            {report.math.featureLines.map((line) => (
              <li key={line.label}>
                {line.label}: {signedPct(line.fraction)}
              </li>
            ))}
          </ul>
        ) : null}
        {offers.showOfferPrices && report.math.costLines.length ? (
          <ul className="grid gap-1 text-sm text-muted">
            {report.math.costLines.map((line) => (
              <li key={line.label}>
                {line.label}: {money(line.amount)}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Verified comps</h2>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-paper-2 text-xs uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Address</th>
                <th className="px-3 py-2 font-medium">Acres</th>
                <th className="px-3 py-2 font-medium">Sale</th>
                <th className="px-3 py-2 font-medium">$/acre</th>
                <th className="px-3 py-2 font-medium">Sold</th>
                <th className="px-3 py-2 font-medium">Miles</th>
                <th className="px-3 py-2 font-medium">Access</th>
                <th className="px-3 py-2 font-medium">Why kept</th>
              </tr>
            </thead>
            <tbody>
              {report.kept.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-muted" colSpan={8}>
                    No comps survived the screens.
                  </td>
                </tr>
              ) : (
                report.kept.map((comp) => (
                  <tr key={comp.id} className="border-t border-line align-top">
                    <td className="px-3 py-3">{comp.address}</td>
                    <td className="px-3 py-3 tabular-nums">{comp.acres}</td>
                    <td className="px-3 py-3 tabular-nums">{money(comp.salePrice)}</td>
                    <td className="px-3 py-3 tabular-nums">{ppa(comp.pricePerAcre)}</td>
                    <td className="px-3 py-3">{formatDate(comp.saleDate)}</td>
                    <td className="px-3 py-3 tabular-nums">{comp.distanceMiles.toFixed(1)}</td>
                    <td className="px-3 py-3">{comp.roadAccess}</td>
                    <td className="px-3 py-3 text-muted">{comp.reasons.join(" ")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-line bg-paper px-3 py-2">
      <dt className="text-xs uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd className="mt-1 text-sm font-medium">{value}</dd>
    </div>
  );
}

function NumberCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <article className="rounded-lg border border-line bg-paper p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="mt-2 font-serif text-3xl tracking-tight">{value}</p>
      <p className="mt-2 text-sm text-muted">{hint}</p>
    </article>
  );
}

function ExitRow({
  label,
  values,
  primary,
  exits,
}: {
  label: string;
  values: string[];
  primary: DealIntake["exitStrategy"];
  exits: { strategy: DealIntake["exitStrategy"] }[];
}) {
  return (
    <tr className="border-t border-line">
      <td className="px-3 py-3 text-muted">{label}</td>
      {values.map((value, index) => (
        <td
          key={`${label}-${exits[index]?.strategy ?? index}`}
          className={`px-3 py-3 tabular-nums ${exits[index]?.strategy === primary ? "bg-moss font-medium" : ""}`}
        >
          {value}
        </td>
      ))}
    </tr>
  );
}
