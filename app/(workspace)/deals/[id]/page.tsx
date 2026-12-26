import { notFound } from "next/navigation";
import { DealPipelinePanel } from "@/components/deal-pipeline";
import { ReportView, StubView } from "@/components/report-view";
import { compsFromDealRow, curationFromDealRow, type StoredAnalysis } from "@/lib/analyze";
import { getDeal } from "@/lib/deals";
import { canDeleteDeal } from "@/lib/permissions";
import { sellerAskingFromDeal } from "@/lib/pipeline";
import type { DealIntake, LandComp } from "@/lib/types";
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
  if (analysis.kind === "stub") {
    return (
      <div className="space-y-6">
        {pipeline}
        <StubView intake={intake} analysis={analysis} />
      </div>
    );
  }
  return (
    <div className="space-y-6">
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
