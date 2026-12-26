import type { LandComp } from "../types";
import type { ReviewedComp } from "./verify";

export interface CompExclusion {
  reason: string;
}

export interface CompCuration {
  excluded: Record<string, CompExclusion>;
}

export const EMPTY_CURATION: CompCuration = { excluded: {} };

export function parseCurationJson(raw: string | null | undefined): CompCuration {
  if (!raw || !raw.trim()) return { excluded: {} };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { excluded: {} };
    }
    const excludedRaw = (parsed as { excluded?: unknown }).excluded;
    if (typeof excludedRaw !== "object" || excludedRaw === null || Array.isArray(excludedRaw)) {
      return { excluded: {} };
    }
    const excluded: Record<string, CompExclusion> = {};
    for (const [id, value] of Object.entries(excludedRaw as Record<string, unknown>)) {
      if (!id) continue;
      if (typeof value === "string") {
        excluded[id] = { reason: value.slice(0, 240) };
      } else if (typeof value === "object" && value !== null) {
        const reason = (value as { reason?: unknown }).reason;
        excluded[id] = { reason: typeof reason === "string" ? reason.slice(0, 240) : "" };
      }
    }
    return { excluded };
  } catch {
    return { excluded: {} };
  }
}

export function splitCuratedComps(
  comps: LandComp[],
  curation: CompCuration,
): { included: LandComp[]; excluded: ReviewedComp[] } {
  const included: LandComp[] = [];
  const excluded: ReviewedComp[] = [];
  for (const comp of comps) {
    const hit = curation.excluded[comp.id];
    if (!hit) {
      included.push(comp);
      continue;
    }
    const reason = hit.reason.trim()
      ? `Excluded by reviewer: ${hit.reason.trim()}`
      : "Excluded by reviewer.";
    excluded.push({
      ...comp,
      pricePerAcre: comp.acres > 0 ? comp.salePrice / comp.acres : 0,
      ageMonths: 0,
      reasons: [reason],
    });
  }
  return { included, excluded };
}

export function curationFromForm(formData: FormData, comps: LandComp[]): CompCuration {
  const excluded: Record<string, CompExclusion> = {};
  for (const comp of comps) {
    const includeField = `include:${comp.id}`;
    const reasonField = `excludeReason:${comp.id}`;
    // A newly added comp was not on the form, so it has neither field. Keep it included.
    if (!formData.has(includeField) && !formData.has(reasonField)) continue;
    const included = formData.get(includeField) === "on";
    if (included) continue;
    const reason = String(formData.get(reasonField) || "").trim().slice(0, 240);
    excluded[comp.id] = { reason };
  }
  return { excluded };
}
