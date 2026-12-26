import type { CompQuery, DemoFetch, LandComp } from "../types";

export function fetchManualComps(query: CompQuery, comps: LandComp[]): DemoFetch {
  const labeled = comps.map((comp) => ({
    ...comp,
    source: "user-imported" as const,
    county: comp.county.trim() || query.county,
    state: (comp.state.trim() || query.state).toUpperCase(),
  }));
  return {
    ok: true,
    provider: "manual",
    synthetic: false,
    parcel: {
      address: query.address,
      apn: query.apn,
      county: query.county,
      state: query.state,
      acres: query.acres,
      notes: [
        "Comps on this deal were imported or typed by the workspace. They are user-imported sales, not synthetic demo data.",
      ],
    },
    comps: labeled,
    notes: [
      `${labeled.length} user-imported ${labeled.length === 1 ? "comp" : "comps"}. These sales came from a CSV or manual entry, not from a paid comps API.`,
    ],
  };
}

export class ManualCompsProvider {
  readonly id = "manual" as const;
  readonly label = "Manual / CSV Comps";

  async fetch(query: CompQuery): Promise<DemoFetch> {
    return fetchManualComps(query, []);
  }
}

export const manualCompsProvider = new ManualCompsProvider();
