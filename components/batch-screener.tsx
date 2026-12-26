"use client";

import { useActionState, useMemo, useState } from "react";
import { Badge, Button } from "@/components/ui";
import { saveBatchDealsAction, screenBatchAction, type BatchScreenState } from "@/lib/actions";
import { screenedParcelsToCsv, type ScreenedParcel } from "@/lib/batch/screen";
import { money } from "@/lib/format";

type SortKey = "target" | "walkAway" | "spread" | "acres" | "confidence";

export function BatchScreener() {
  const [parcelsCsv, setParcelsCsv] = useState("");
  const [compsCsv, setCompsCsv] = useState("");
  const [parcelName, setParcelName] = useState("");
  const [compsName, setCompsName] = useState("");
  const [sort, setSort] = useState<SortKey>("target");
  const [screenState, screenAction, screening] = useActionState<BatchScreenState, FormData>(screenBatchAction, {});
  const [saveState, saveAction, saving] = useActionState<BatchScreenState, FormData>(saveBatchDealsAction, {});

  const parseErrors = screenState.parseErrors ?? saveState.parseErrors ?? [];
  const error = saveState.error ?? screenState.error;

  const sorted = useMemo(
    () => sortResults(saveState.results ?? screenState.results ?? [], sort),
    [saveState.results, screenState.results, sort],
  );

  async function readFile(file: File | undefined, kind: "parcels" | "comps") {
    if (!file) return;
    const text = await file.text();
    if (kind === "parcels") {
      setParcelsCsv(text);
      setParcelName(file.name);
    } else {
      setCompsCsv(text);
      setCompsName(file.name);
    }
  }

  function downloadResults() {
    const blob = new Blob([screenedParcelsToCsv(sorted)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dirtcheck-batch-screen.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <form action={screenAction} className="space-y-4 rounded-lg border border-line bg-card p-4">
        <input type="hidden" name="parcelsCsv" value={parcelsCsv} />
        <input type="hidden" name="compsCsv" value={compsCsv} />
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Candidate parcels CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => void readFile(event.target.files?.[0], "parcels")}
              className="block w-full text-sm"
            />
            <span className="block text-xs text-muted">
              {parcelName || "Address, APN, county, state, acres, road access, flood %, back taxes, asking price, optional baseline $/acre."}{" "}
              <a href="/sample-parcels.csv" className="text-pine hover:underline">
                Download sample parcels CSV
              </a>
            </span>
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">County comps CSV (optional)</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => void readFile(event.target.files?.[0], "comps")}
              className="block w-full text-sm"
            />
            <span className="block text-xs text-muted">
              {compsName || "Reuse the comps template. Headers are matched case-insensitively."}{" "}
              <a href="/sample-comps.csv" className="text-pine hover:underline">
                Download sample comps CSV
              </a>
            </span>
          </label>
        </div>
        <Button type="submit" disabled={screening || !parcelsCsv}>
          {screening ? "Screening parcels…" : "Screen batch"}
        </Button>
      </form>

      {error ? <p className="rounded-md bg-stop-soft px-3 py-2 text-sm text-stop">{error}</p> : null}
      {saveState.savedCount ? (
        <p className="rounded-md bg-moss px-3 py-2 text-sm text-pine">
          Saved {saveState.savedCount} {saveState.savedCount === 1 ? "deal" : "deals"} to this workspace.
        </p>
      ) : null}
      {parseErrors.length ? (
        <ul className="rounded-md border border-gold/30 bg-gold-soft px-3 py-2 text-sm text-gold">
          {parseErrors.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}

      {sorted.length ? (
        <form action={saveAction} className="space-y-4">
          <input type="hidden" name="parcelsCsv" value={parcelsCsv} />
          <input type="hidden" name="compsCsv" value={compsCsv} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="text-sm">
              Sort{" "}
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as SortKey)}
                className="ml-2 h-9 rounded-md border border-line bg-card px-2"
              >
                <option value="target">Target offer</option>
                <option value="walkAway">Walk-away</option>
                <option value="spread">Spread vs asking</option>
                <option value="acres">Acres</option>
                <option value="confidence">Confidence</option>
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={downloadResults}>
                Export results CSV
              </Button>
              <Button type="submit" variant="secondary" name="savePassing" value="1" disabled={saving}>
                Save passing deals
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save selected"}
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted">
            Passing means the buy box produced a target offer and, when a seller asking price is present, that ask is at or below walk-away.
          </p>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-paper-2 text-xs uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Save</th>
                  <th className="px-3 py-2 font-medium">Parcel</th>
                  <th className="px-3 py-2 font-medium">Market value</th>
                  <th className="px-3 py-2 font-medium">Target</th>
                  <th className="px-3 py-2 font-medium">Walk-away</th>
                  <th className="px-3 py-2 font-medium">Spread</th>
                  <th className="px-3 py-2 font-medium">Confidence</th>
                  <th className="px-3 py-2 font-medium">Flags</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => (
                  <tr key={row.parcel.rowNumber} className="border-t border-line bg-card align-top">
                    <td className="px-3 py-3">
                      <input type="checkbox" name="saveRow" value={String(row.parcel.rowNumber)} defaultChecked={row.passing} />
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium">{row.parcel.address || `APN ${row.parcel.apn}`}</p>
                      <p className="text-xs text-muted">
                        {row.parcel.county || "County not set"}
                        {row.parcel.state ? ` · ${row.parcel.state}` : ""} · {row.parcel.acres} ac
                      </p>
                      <p className="mt-1 text-xs text-muted">{row.sourceLabel}</p>
                      {row.passing ? <Badge tone="high">Passing</Badge> : <Badge tone="low">Review</Badge>}
                    </td>
                    <td className="px-3 py-3 tabular-nums">{money(row.marketValue)}</td>
                    <td className="px-3 py-3 tabular-nums">{money(row.targetOffer)}</td>
                    <td className="px-3 py-3 tabular-nums">{money(row.walkAwayOffer)}</td>
                    <td className="px-3 py-3 tabular-nums">{row.spreadVsTarget == null ? "—" : money(row.spreadVsTarget)}</td>
                    <td className="px-3 py-3">{row.confidence ?? "—"}</td>
                    <td className="px-3 py-3 text-xs text-muted">{row.flags.slice(0, 3).join(" ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function sortResults(rows: ScreenedParcel[], sort: SortKey): ScreenedParcel[] {
  const copy = [...rows];
  const rank: Record<string, number> = { high: 3, medium: 2, low: 1 };
  copy.sort((a, b) => {
    if (sort === "walkAway") return (b.walkAwayOffer ?? -1) - (a.walkAwayOffer ?? -1);
    if (sort === "spread") return (a.spreadVsTarget ?? Number.POSITIVE_INFINITY) - (b.spreadVsTarget ?? Number.POSITIVE_INFINITY);
    if (sort === "acres") return b.parcel.acres - a.parcel.acres;
    if (sort === "confidence") return (rank[b.confidence ?? ""] ?? 0) - (rank[a.confidence ?? ""] ?? 0);
    return (b.targetOffer ?? -1) - (a.targetOffer ?? -1);
  });
  return copy;
}
