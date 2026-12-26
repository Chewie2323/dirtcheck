import { notFound } from "next/navigation";
import { PrintPacketButton } from "@/components/print-packet-button";
import { UnderwritingPacket } from "@/components/underwriting-packet";
import type { StoredAnalysis } from "@/lib/analyze";
import { consumeRateLimit, LIMITS } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { findSharedDeal, publicIntake } from "@/lib/share";
import type { DealIntake } from "@/lib/types";

export const metadata = {
  title: "Shared underwriting packet",
  robots: { index: false, follow: false },
};

export default async function SharedDealPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const limited = await consumeRateLimit(`share:ip:${await clientIp()}`, LIMITS.shareViewPerIp);
  if (!limited.allowed) notFound();
  const shared = await findSharedDeal(token);
  if (!shared?.reportJson) notFound();

  let intake: DealIntake;
  let analysis: StoredAnalysis;
  try {
    intake = JSON.parse(shared.intakeJson) as DealIntake;
    analysis = JSON.parse(shared.reportJson) as StoredAnalysis;
  } catch {
    notFound();
  }

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6">
      <div className="print-hidden mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="inline-block h-8 w-8 rounded-md bg-pine" aria-hidden="true" />
          <div>
            <p className="font-semibold tracking-tight">Dirt Check</p>
            <p className="text-xs text-muted">Read-only shared packet</p>
          </div>
        </div>
        <PrintPacketButton />
      </div>
      <UnderwritingPacket
        workspaceName={shared.workspaceName}
        intake={publicIntake(intake)}
        analysis={analysis}
        hideOffers={shared.hideOffers}
        audience="shared"
      />
    </div>
  );
}
