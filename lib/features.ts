import type { CompProviderId } from "./types";

/**
 * Demo mode exposes the bundled sample parcels, the demo comps provider, and
 * synthetic filler comps. It is on in local development and off in production
 * unless ALLOW_DEMO_DATA=1 is set on purpose (for example on a sales-demo deploy).
 */
export function demoMode(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_DATA === "1";
}

export function landPortalConfigured(): boolean {
  return Boolean((process.env.LAND_PORTAL_API_KEY || "").trim());
}

/**
 * The shared demo login is a local-development convenience. In production it
 * stays hidden unless SHOW_DEMO_LOGIN=1 is set on purpose.
 */
export function showDemoLogin(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.SHOW_DEMO_LOGIN === "1";
}

/**
 * Provider a new deal starts on. Land Portal when a key is configured;
 * otherwise Manual / CSV so a workspace can underwrite real parcels for $0.
 * Demo samples stay available only while demo mode is on, and are never the
 * default once Land Portal or Manual comps can run a real deal.
 */
export function defaultProvider(): CompProviderId {
  if (landPortalConfigured()) return "land_portal";
  return "manual";
}
