import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintPacketButton } from "@/components/print-packet-button";
import { UnderwritingPacket } from "@/components/underwriting-packet";
import type { StoredAnalysis } from "@/lib/analyze";
import { getDeal } from "@/lib/deals";
import type { DealIntake } from "@/lib/types";
import { requireWorkspace } from "@/lib/workspace";

export const metadata = { title: "Underwriting packet" };

export default async function DealPacketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const workspace = await requireWorkspace();
  const row = await getDeal(workspace.organization.id, id);
  if (!row?.reportJson) notFound();
  const intake = JSON.parse(row.intakeJson) as DealIntake;
  const analysis = JSON.parse(row.reportJson) as StoredAnalysis;
  return (
    <div className="space-y-4">
      <div className="print-hidden flex flex-wrap items-center gap-3">
        <PrintPacketButton />
        <Link href={`/deals/${row.id}`} className="text-sm text-muted hover:text-ink">
          Back to report
        </Link>
      </div>
      <UnderwritingPacket
        workspaceName={workspace.organization.name}
        intake={intake}
        analysis={analysis}
        hideOffers={false}
        audience="internal"
      />
    </div>
  );
}
