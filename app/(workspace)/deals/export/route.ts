import { listDeals } from "@/lib/deals";
import { dealsToCsv, filterDeals, parseDealFilters, sortDeals } from "@/lib/pipeline";
import { loadWorkspace } from "@/lib/workspace";

export async function GET(request: Request) {
  const workspace = await loadWorkspace();
  if (!workspace) {
    return new Response("Sign in to export deals.", { status: 401 });
  }
  const url = new URL(request.url);
  const filters = parseDealFilters(Object.fromEntries(url.searchParams.entries()));
  const rows = sortDeals(filterDeals(await listDeals(workspace.organization.id), filters), filters.sort);
  const csv = dealsToCsv(rows);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="dirtcheck-deals.csv"',
      "Cache-Control": "no-store",
    },
  });
}
