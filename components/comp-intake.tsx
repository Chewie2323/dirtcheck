"use client";

import { useMemo, useState } from "react";
import { Button, Field, Input, Select } from "@/components/ui";
import {
  COMP_FIELD_LABELS,
  COMP_FIELDS,
  autoMapHeaders,
  compsFromTable,
  emptyManualComp,
  parseCsv,
  type ColumnMapping,
  type CsvTable,
} from "@/lib/comps/csv";
import { ACCESS_LABELS, ROAD_ACCESS, type DealIntake, type LandComp, type RoadAccess } from "@/lib/types";

export function CompIntake({
  intake,
  comps,
  onChange,
}: {
  intake: DealIntake;
  comps: LandComp[];
  onChange: (comps: LandComp[]) => void;
}) {
  const context = useMemo(
    () => ({ county: intake.county, state: intake.state, roadAccess: intake.roadAccess }),
    [intake.county, intake.state, intake.roadAccess],
  );
  const [table, setTable] = useState<CsvTable | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [fileName, setFileName] = useState("");
  const [importErrors, setImportErrors] = useState<string[]>([]);

  const preview = table ? compsFromTable(table, mapping, context) : null;

  async function onFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsv(text);
    setTable(parsed);
    setMapping(autoMapHeaders(parsed.headers));
    setFileName(file.name);
    setImportErrors([]);
  }

  function applyPreview() {
    if (!preview) return;
    onChange([...comps, ...preview.comps]);
    setImportErrors(preview.errors);
    setTable(null);
    setFileName("");
  }

  function update(index: number, patch: Partial<LandComp>) {
    onChange(comps.map((comp, i) => (i === index ? { ...comp, ...patch, source: "user-imported" } : comp)));
  }

  return (
    <div className="space-y-4">
      <input type="hidden" name="manualComps" value={JSON.stringify(comps)} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">Bring your own comps</h3>
          <p className="text-sm text-muted">
            Upload a county, PropStream, Redfin, or Zillow export, or type sales yourself. No paid API key is required.
          </p>
        </div>
        <a href="/sample-comps.csv" className="text-sm font-medium text-pine hover:underline" download>
          Download sample CSV
        </a>
      </div>

      <div className="rounded-md border border-dashed border-line bg-paper-2 p-3">
        <Field label="CSV of recent vacant-land sales" hint="Headers are matched automatically and can be overridden before import.">
          <Input
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => {
              void onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </Field>
        {fileName ? <p className="mt-2 text-xs text-muted">Loaded {fileName}</p> : null}
      </div>

      {table ? (
        <div className="space-y-3 rounded-md border border-line p-3">
          <p className="text-sm font-medium">Column mapping</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {COMP_FIELDS.map((field) => (
              <Field key={field} label={COMP_FIELD_LABELS[field]}>
                <Select
                  value={mapping[field] ?? ""}
                  onChange={(event) =>
                    setMapping((current) => ({
                      ...current,
                      [field]: event.target.value === "" ? undefined : Number(event.target.value),
                    }))
                  }
                >
                  <option value="">Not in this file</option>
                  {table.headers.map((header, index) => (
                    <option key={`${header}-${index}`} value={index}>
                      {header}
                    </option>
                  ))}
                </Select>
              </Field>
            ))}
          </div>
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-paper-2 uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th className="px-2 py-2">Address</th>
                  <th className="px-2 py-2">Acres</th>
                  <th className="px-2 py-2">Sale</th>
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Miles</th>
                </tr>
              </thead>
              <tbody>
                {(preview?.comps ?? []).slice(0, 8).map((comp) => (
                  <tr key={comp.id} className="border-t border-line">
                    <td className="px-2 py-2">{comp.address}</td>
                    <td className="px-2 py-2 tabular-nums">{comp.acres.toFixed(2)}</td>
                    <td className="px-2 py-2 tabular-nums">{comp.salePrice.toLocaleString("en-US")}</td>
                    <td className="px-2 py-2">{comp.saleDate}</td>
                    <td className="px-2 py-2 tabular-nums">{comp.distanceMiles}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview?.errors.length ? (
            <ul className="space-y-1 text-xs text-stop">
              {preview.errors.slice(0, 6).map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">{preview?.comps.length ?? 0} rows ready to import.</p>
          )}
          <div className="flex gap-2">
            <Button type="button" onClick={applyPreview} disabled={!preview?.comps.length}>
              Add these comps
            </Button>
            <Button type="button" variant="outline" onClick={() => setTable(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {importErrors.length ? (
        <ul className="space-y-1 text-xs text-gold">
          {importErrors.slice(0, 6).map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ) : null}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">Comp rows ({comps.length})</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onChange([...comps, emptyManualComp(context, comps.length)])}
          >
            Add a comp
          </Button>
        </div>
        {comps.length === 0 ? (
          <p className="rounded-md border border-line bg-card px-3 py-4 text-sm text-muted">
            No comps yet. Upload a CSV or add a row for each recent vacant-land sale.
          </p>
        ) : (
          comps.map((comp, index) => (
            <div key={comp.id} className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-6">
              <div className="sm:col-span-2">
                <Field label="Address or APN">
                  <Input value={comp.address} onChange={(event) => update(index, { address: event.target.value })} />
                </Field>
              </div>
              <Field label="Acres">
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={comp.acres || ""}
                  onChange={(event) => update(index, { acres: Number(event.target.value) })}
                />
              </Field>
              <Field label="Sale price">
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={comp.salePrice || ""}
                  onChange={(event) => update(index, { salePrice: Number(event.target.value) })}
                />
              </Field>
              <Field label="Sale date">
                <Input
                  type="date"
                  value={comp.saleDate}
                  onChange={(event) => update(index, { saleDate: event.target.value })}
                />
              </Field>
              <Field label="Miles">
                <Input
                  type="number"
                  min="0"
                  step="0.1"
                  value={comp.distanceMiles}
                  onChange={(event) => update(index, { distanceMiles: Number(event.target.value) })}
                />
              </Field>
              <Field label="Road access">
                <Select
                  value={comp.roadAccess}
                  onChange={(event) => update(index, { roadAccess: event.target.value as RoadAccess })}
                >
                  {ROAD_ACCESS.map((access) => (
                    <option key={access} value={access}>
                      {ACCESS_LABELS[access]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Flood %">
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={Math.round(comp.floodShare * 100)}
                  onChange={(event) => update(index, { floodShare: Number(event.target.value) / 100 })}
                />
              </Field>
              <div className="sm:col-span-3">
                <Field label="Notes / status">
                  <Input
                    value={comp.notes ?? ""}
                    onChange={(event) => update(index, { notes: event.target.value })}
                    placeholder="Vacant, arm's-length, tax sale…"
                  />
                </Field>
              </div>
              <div className="flex items-end">
                <Button type="button" variant="danger" size="sm" onClick={() => onChange(comps.filter((_, i) => i !== index))}>
                  Remove
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
