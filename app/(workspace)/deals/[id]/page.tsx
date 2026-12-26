import Link from "next/link";
import { notFound } from "next/navigation";
import { DealPipelinePanel } from "@/components/deal-pipeline";
import { DealSharePanel } from "@/components/deal-share-panel";
import { ReportView, StubView } from "@/components/report-view";
import { compsFromDealRow, curationFromDealRow, type StoredAnalysis } from "@/lib/analyze";
import { getDeal } from "@/lib/deals";
import { canDeleteDeal, canShareDeal } from "@/lib/permissions";
import { sellerAskingFromDeal } from "@/lib/pipeline";
import { getDealShareState } from "@/lib/share";
import type { DealIntake, LandComp } from "@/lib/types";
import { appBaseUrl } from "@/lib/url";
import { requireWorkspace } from "@/lib/workspace";

export const metadata = { title: "Buy box" };

function compsForReport(row: { compsJson?: string | null; county: string; state: string; intakeJson: string }, analysis: StoredAnalysis): LandComp[] {
  const stored = compsFromDealRow(row);
  if (stored.length) return stored;
  if (analysis.kind === "report") return [...analysis.kept, ...analysis.rejected];
  return [];
}

export default async function DealPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const { saved } = await searchParams;
  const workspace = await requireWorkspace();
  const row = await getDeal(workspace.organization.id, id);
  if (!row?.reportJson) notFound();
  const intake = JSON.parse(row.intakeJson) as DealIntake;
  const analysis = JSON.parse(row.reportJson) as StoredAnalysis;
  const share = canShareDeal(workspace.role) ? await getDealShareState(workspace.organization.id, row.id) : null;
  const shareUrl = share?.token ? `${appBaseUrl()}/share/${share.token}` : null;
  const pipeline = (
    <DealPipelinePanel
      dealId={row.id}
      status={row.status}
      notes={row.notes ?? ""}
      sellerAskingPrice={sellerAskingFromDeal(row)}
      targetOffer={row.targetOffer}
      walkAwayOffer={row.walkAwayOffer}
      canDelete={canDeleteDeal(workspace.role, workspace.user.id, row.createdBy)}
      saved={saved === "1"}
    />
  );
  const packetActions = (
    <div className="print-hidden flex flex-wrap gap-3">
      <Link
        href={`/deals/${row.id}/packet`}
        className="inline-flex h-10 items-center rounded-md bg-pine px-4 text-sm font-medium text-paper"
      >
        Print / Save PDF
      </Link>
    </div>
  );
  const sharePanel =
    share && canShareDeal(workspace.role) ? (
      <DealSharePanel dealId={row.id} share={share} shareUrl={shareUrl} />
    ) : null;
  if (analysis.kind === "stub") {
    return (
      <div className="space-y-6">
        {packetActions}
        {sharePanel}
        {pipeline}
        <StubView intake={intake} analysis={analysis} />
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {packetActions}
      {sharePanel}
      {pipeline}
      <ReportView
        dealId={row.id}
        intake={intake}
        report={analysis}
        comps={compsForReport(row, analysis)}
        curation={curationFromDealRow(row)}
      />
    </div>
  );
}
