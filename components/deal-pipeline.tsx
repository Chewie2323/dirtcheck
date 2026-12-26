"use client";

import { useActionState, useState } from "react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { deleteDealAction, updateDealPipelineAction, type ActionState } from "@/lib/actions";
import { money } from "@/lib/format";
import {
  PIPELINE_LABELS,
  PIPELINE_STATUSES,
  normalizePipelineStatus,
  spreadVsOffer,
  type PipelineStatus,
} from "@/lib/pipeline";

export function DealPipelinePanel({
  dealId,
  status,
  notes,
  sellerAskingPrice,
  targetOffer,
  walkAwayOffer,
  canDelete,
  saved = false,
}: {
  dealId: string;
  status: string;
  notes: string;
  sellerAskingPrice: number | null;
  targetOffer: number | null;
  walkAwayOffer: number | null;
  canDelete: boolean;
  saved?: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(updateDealPipelineAction, {});
  const [confirming, setConfirming] = useState(false);
  const pipelineStatus = normalizePipelineStatus(status);
  const spreadTarget = spreadVsOffer(sellerAskingPrice, targetOffer);
  const spreadWalk = spreadVsOffer(sellerAskingPrice, walkAwayOffer);

  return (
    <section className="print-hidden space-y-4 rounded-lg border border-line bg-card p-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Pipeline</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          Status, seller asking price, and caller notes stay on this workspace deal. Spread is asking minus the offer.
        </p>
      </div>
      {state.error ? <p className="rounded-md bg-stop-soft px-3 py-2 text-sm text-stop">{state.error}</p> : null}
      {saved ? <p className="rounded-md bg-moss px-3 py-2 text-sm text-pine">Pipeline saved.</p> : null}
      <form action={action} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="dealId" value={dealId} />
        <Field label="Status">
          <Select name="status" defaultValue={pipelineStatus}>
            {PIPELINE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {PIPELINE_LABELS[value as PipelineStatus]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Seller asking price ($)" hint="Optional. Used for spread vs target and walk-away.">
          <Input
            name="sellerAskingPrice"
            type="number"
            min="0"
            step="1"
            defaultValue={sellerAskingPrice ?? ""}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Notes">
            <Textarea name="notes" defaultValue={notes} placeholder="Caller notes, offer terms, follow-up." />
          </Field>
        </div>
        <div className="sm:col-span-2 grid gap-3 sm:grid-cols-3">
          <Mini label="Asking" value={money(sellerAskingPrice)} />
          <Mini label="Spread vs target" value={spreadTarget == null ? "—" : money(spreadTarget)} />
          <Mini label="Spread vs walk-away" value={spreadWalk == null ? "—" : money(spreadWalk)} />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save pipeline"}
          </Button>
        </div>
      </form>

      {canDelete ? (
        <div className="border-t border-line pt-4">
          {confirming ? (
            <form action={deleteDealAction} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="dealId" value={dealId} />
              <input type="hidden" name="confirmDelete" value="1" />
              <p className="text-sm text-stop">Delete this deal from the workspace? This cannot be undone.</p>
              <Button type="submit" variant="danger">
                Yes, delete deal
              </Button>
              <button type="button" className="text-sm text-muted hover:text-ink" onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="h-10 rounded-md border border-stop/30 bg-stop-soft px-4 text-sm font-medium text-stop"
              onClick={() => setConfirming(true)}
            >
              Delete deal
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-line bg-paper px-3 py-2">
      <p className="text-xs uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="mt-1 font-medium tabular-nums">{value}</p>
    </div>
  );
}
