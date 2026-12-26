"use client";

import { useActionState } from "react";
import { Button, Field, Input, Select } from "@/components/ui";
import { reunderwriteDealAction, type ActionState } from "@/lib/actions";
import type { CompCuration } from "@/lib/comps/curation";
import {
  ACCESS_LABELS,
  EXIT_LABELS,
  EXIT_STRATEGIES,
  FLOOD_CONDITIONS,
  FLOOD_LABELS,
  ROAD_ACCESS,
  type DealIntake,
  type LandComp,
} from "@/lib/types";

export function DealCuration({
  dealId,
  intake,
  comps,
  curation,
}: {
  dealId: string;
  intake: DealIntake;
  comps: LandComp[];
  curation: CompCuration;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(reunderwriteDealAction, {});

  return (
    <form action={action} className="space-y-4 rounded-lg border border-line bg-card p-4">
      <input type="hidden" name="dealId" value={dealId} />
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Curate comps and re-underwrite</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          Include or exclude sales, add a comp you found yourself, or correct the subject assumptions. The buy box re-runs in place and saves to this workspace.
        </p>
      </div>
      {state.error ? <p className="rounded-md bg-stop-soft px-3 py-2 text-sm text-stop">{state.error}</p> : null}

      <div className="overflow-x-auto rounded-md border border-line">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-paper-2 text-xs uppercase tracking-[0.12em] text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Use</th>
              <th className="px-3 py-2 font-medium">Address</th>
              <th className="px-3 py-2 font-medium">Acres</th>
              <th className="px-3 py-2 font-medium">Sale</th>
              <th className="px-3 py-2 font-medium">Source</th>
              <th className="px-3 py-2 font-medium">Exclude reason</th>
            </tr>
          </thead>
          <tbody>
            {comps.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-muted" colSpan={6}>
                  No stored comps on this deal yet. Add one below, or re-run to fetch them again.
                </td>
              </tr>
            ) : (
              comps.map((comp) => {
                const excluded = Boolean(curation.excluded[comp.id]);
                return (
                  <tr key={comp.id} className="border-t border-line align-top">
                    <td className="px-3 py-3">
                      <label className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          name={`include:${comp.id}`}
                          value="on"
                          defaultChecked={!excluded}
                          className="h-4 w-4 accent-pine"
                        />
                        Include
                      </label>
                    </td>
                    <td className="px-3 py-3">
                      <p>{comp.address}</p>
                      <p className="text-xs text-muted">{comp.saleDate}</p>
                    </td>
                    <td className="px-3 py-3 tabular-nums">{comp.acres}</td>
                    <td className="px-3 py-3 tabular-nums">${Math.round(comp.salePrice).toLocaleString("en-US")}</td>
                    <td className="px-3 py-3 text-xs text-muted">
                      {comp.source === "user-imported" ? "User-imported" : comp.source}
                    </td>
                    <td className="px-3 py-3">
                      <Input
                        name={`excludeReason:${comp.id}`}
                        defaultValue={curation.excluded[comp.id]?.reason ?? ""}
                        placeholder="Optional reason"
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 rounded-md border border-dashed border-line p-3 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <p className="text-sm font-medium">Add a manual comp</p>
        </div>
        <Field label="Address or APN">
          <Input name="newAddress" placeholder="Sale address" />
        </Field>
        <Field label="Acres">
          <Input name="newAcres" type="number" min="0.01" step="0.01" />
        </Field>
        <Field label="Sale price">
          <Input name="newSalePrice" type="number" min="1" step="1" />
        </Field>
        <Field label="Sale date">
          <Input name="newSaleDate" type="date" />
        </Field>
        <Field label="Miles">
          <Input name="newDistance" type="number" min="0" step="0.1" defaultValue={0} />
        </Field>
        <Field label="Road access">
          <Select name="newRoadAccess" defaultValue={intake.roadAccess}>
            {ROAD_ACCESS.map((access) => (
              <option key={access} value={access}>
                {ACCESS_LABELS[access]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Flood %">
          <Input name="newFloodPct" type="number" min="0" max="100" step="1" defaultValue={0} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Notes">
            <Input name="newNotes" placeholder="Vacant, arm's-length…" />
          </Field>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <p className="text-sm font-medium">Subject assumptions</p>
        </div>
        <Field label="Acreage">
          <Input name="acres" type="number" min="0.01" step="0.01" defaultValue={intake.acres} />
        </Field>
        <Field label="Primary exit">
          <Select name="exitStrategy" defaultValue={intake.exitStrategy}>
            {EXIT_STRATEGIES.map((exit) => (
              <option key={exit} value={exit}>
                {EXIT_LABELS[exit]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Road access">
          <Select name="roadAccess" defaultValue={intake.roadAccess}>
            {ROAD_ACCESS.map((access) => (
              <option key={access} value={access}>
                {ACCESS_LABELS[access]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Flooding">
          <Select name="flood" defaultValue={intake.flood}>
            {FLOOD_CONDITIONS.map((flood) => (
              <option key={flood} value={flood}>
                {FLOOD_LABELS[flood]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Flood %">
          <Input name="floodPct" type="number" min="0" max="100" step="1" defaultValue={intake.floodPct} />
        </Field>
        <Field label="HOA">
          <Select name="hoa" defaultValue={intake.hoa}>
            <option value="no">No</option>
            <option value="yes">Yes</option>
            <option value="unknown">Unknown</option>
          </Select>
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Utilities</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="power" value="on" defaultChecked={intake.power} className="h-4 w-4 accent-pine" />
            Power
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="water" value="on" defaultChecked={intake.water} className="h-4 w-4 accent-pine" />
            Water
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="sewer" value="on" defaultChecked={intake.sewer} className="h-4 w-4 accent-pine" />
            Sewer or septic
          </label>
        </fieldset>
        <Field label="Back taxes ($)">
          <Input name="backTaxes" type="number" min="0" step="1" defaultValue={intake.backTaxes} />
        </Field>
        <Field label="Liens ($)">
          <Input name="liens" type="number" min="0" step="1" defaultValue={intake.liens} />
        </Field>
        <Field label="Mortgage ($)">
          <Input name="mortgage" type="number" min="0" step="1" defaultValue={intake.mortgage} />
        </Field>
        <Field label="Survey on file">
          <Select name="survey" defaultValue={intake.survey}>
            <option value="yes">Yes</option>
            <option value="no">No</option>
            <option value="unknown">Unknown</option>
          </Select>
        </Field>
        <Field label="Clear title">
          <Select name="clearTitle" defaultValue={intake.clearTitle}>
            <option value="yes">Yes</option>
            <option value="no">No</option>
            <option value="unknown">Unknown</option>
          </Select>
        </Field>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "Re-running the buy box…" : "Save curation and re-underwrite"}
      </Button>
    </form>
  );
}
