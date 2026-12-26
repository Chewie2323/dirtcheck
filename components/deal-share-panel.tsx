import { CopyLinkButton } from "@/components/copy-link-button";
import {
  enableDealShareAction,
  regenerateDealShareAction,
  revokeDealShareAction,
  updateDealShareAction,
} from "@/lib/actions";
import type { DealShareState } from "@/lib/share";

export function DealSharePanel({
  dealId,
  share,
  shareUrl,
}: {
  dealId: string;
  share: DealShareState;
  shareUrl: string | null;
}) {
  return (
    <section className="print-hidden space-y-4 rounded-lg border border-line bg-card p-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Share packet</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          Create a read-only link for a dispo teammate, funding partner, seller, or buyer. The link
          does not require login, never shows workspace notes, and can be revoked at any time.
        </p>
      </div>

      {share.enabled && shareUrl ? (
        <div className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Public link</span>
            <input
              readOnly
              value={shareUrl}
              className="h-10 w-full rounded-md border border-line bg-paper px-3 text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <CopyLinkButton url={shareUrl} />
            <form action={regenerateDealShareAction}>
              <input type="hidden" name="dealId" value={dealId} />
              <input type="hidden" name="hideOffers" value={share.hideOffers ? "1" : "0"} />
              <button className="inline-flex h-10 items-center rounded-md border border-line bg-card px-4 text-sm font-medium" type="submit">
                Regenerate link
              </button>
            </form>
            <form action={revokeDealShareAction}>
              <input type="hidden" name="dealId" value={dealId} />
              <button className="inline-flex h-10 items-center rounded-md border border-stop/30 bg-stop-soft px-4 text-sm font-medium text-stop" type="submit">
                Revoke link
              </button>
            </form>
          </div>
          <form action={updateDealShareAction} className="space-y-2">
            <input type="hidden" name="dealId" value={dealId} />
            <fieldset className="space-y-2 text-sm">
              <legend className="font-medium">What the recipient sees</legend>
              <label className="flex items-start gap-2">
                <input type="radio" name="hideOffers" value="0" defaultChecked={!share.hideOffers} className="mt-1" />
                <span>Include full 4-exit offer table</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="hideOffers" value="1" defaultChecked={share.hideOffers} className="mt-1" />
                <span>Hide offer prices (market value and comps only)</span>
              </label>
            </fieldset>
            <button className="inline-flex h-10 items-center rounded-md bg-pine px-4 text-sm font-medium text-paper" type="submit">
              Save share settings
            </button>
          </form>
        </div>
      ) : (
        <form action={enableDealShareAction} className="space-y-3">
          <input type="hidden" name="dealId" value={dealId} />
          <fieldset className="space-y-2 text-sm">
            <legend className="font-medium">What the recipient sees</legend>
            <label className="flex items-start gap-2">
              <input type="radio" name="hideOffers" value="0" defaultChecked className="mt-1" />
              <span>Include full 4-exit offer table</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="hideOffers" value="1" className="mt-1" />
              <span>Hide offer prices (market value and comps only)</span>
            </label>
          </fieldset>
          <button className="inline-flex h-10 items-center rounded-md bg-pine px-4 text-sm font-medium text-paper" type="submit">
            Create share link
          </button>
        </form>
      )}
    </section>
  );
}
