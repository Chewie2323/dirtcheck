import { normKey } from "../stats";
import {
  ROAD_ACCESS,
  type LandComp,
  type RoadAccess,
} from "../types";

export const COMP_FIELDS = [
  "address",
  "apn",
  "acres",
  "salePrice",
  "saleDate",
  "distanceMiles",
  "roadAccess",
  "floodPct",
  "notes",
  "county",
  "state",
] as const;

export type CompField = (typeof COMP_FIELDS)[number];

export const COMP_FIELD_LABELS: Record<CompField, string> = {
  address: "Address",
  apn: "APN",
  acres: "Acres / lot size",
  salePrice: "Sale price",
  saleDate: "Sale date",
  distanceMiles: "Distance (miles)",
  roadAccess: "Road access",
  floodPct: "Flood %",
  notes: "Notes / status",
  county: "County",
  state: "State",
};

export type ColumnMapping = Partial<Record<CompField, number>>;

export interface CsvTable {
  headers: string[];
  rows: string[][];
}

export interface ParsedCompRow {
  comp: LandComp | null;
  error: string | null;
  raw: Record<string, string>;
}

export interface CompParseContext {
  county: string;
  state: string;
  roadAccess: RoadAccess;
}

const FIELD_ALIASES: Record<CompField, string[]> = {
  address: [
    "address",
    "street",
    "streetaddress",
    "propertyaddress",
    "siteaddress",
    "situs",
    "situsaddress",
    "location",
    "fulladdress",
    "property",
  ],
  apn: [
    "apn",
    "parcel",
    "parcelnumber",
    "parcelid",
    "parcelnumb",
    "pin",
    "taxid",
    "account",
    "accountnumber",
    "propertyid",
  ],
  acres: [
    "acres",
    "acreage",
    "lotsize",
    "lotacres",
    "landacres",
    "gisacres",
    "deedacres",
    "acre",
    "size",
    "lotsizesqft",
    "lotsqft",
    "sqft",
    "squarefeet",
    "lotsizesquarefeet",
    "landsqft",
  ],
  salePrice: [
    "saleprice",
    "soldprice",
    "price",
    "lastsaleprice",
    "saleamount",
    "soldamount",
    "amount",
    "closeprice",
    "sellingprice",
    "soldfor",
    "saleamt",
  ],
  saleDate: [
    "saledate",
    "solddate",
    "date",
    "lastsaledate",
    "closedate",
    "datesold",
    "saledt",
    "recordingdate",
    "transferdate",
  ],
  distanceMiles: [
    "distancemiles",
    "distance",
    "miles",
    "dist",
    "mile",
    "proximity",
  ],
  roadAccess: [
    "roadaccess",
    "access",
    "road",
    "roadtype",
    "frontage",
    "streetaccess",
  ],
  floodPct: [
    "floodpct",
    "flood",
    "floodpercent",
    "floodshare",
    "floodplain",
    "floodplainpct",
    "floodpercentage",
    "water",
  ],
  notes: ["notes", "status", "comments", "comment", "note", "remarks", "saleconditions"],
  county: ["county", "countyname"],
  state: ["state", "statecode", "st"],
};

const SQFT_PER_ACRE = 43560;
const MAX_COMPS = 250;

export function parseCsv(text: string): CsvTable {
  const source = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(cell.trim());
      cell = "";
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      cell = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      continue;
    }
    cell += char;
  }
  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);

  if (rows.length === 0) return { headers: [], rows: [] };
  const headers = rows[0].map((header, index) => header || `Column ${index + 1}`);
  return { headers, rows: rows.slice(1) };
}

function headerKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function autoMapHeaders(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const used = new Set<number>();
  const keys = headers.map(headerKey);

  for (const field of COMP_FIELDS) {
    const aliases = FIELD_ALIASES[field];
    let found = keys.findIndex((key, index) => !used.has(index) && aliases.includes(key));
    if (found < 0) {
      found = keys.findIndex(
        (key, index) => !used.has(index) && aliases.some((alias) => key.includes(alias) && alias.length >= 4),
      );
    }
    if (found >= 0) {
      mapping[field] = found;
      used.add(found);
    }
  }
  return mapping;
}

export function headerLooksLikeSqft(header: string | undefined): boolean {
  if (!header) return false;
  const key = headerKey(header);
  return key.includes("sqft") || key.includes("squarefeet") || key.includes("squarefoot");
}

function parseNumber(raw: string): number | null {
  const cleaned = raw.replace(/[$,%\s]/g, "").replace(/,/g, "");
  if (!cleaned) return null;
  const match = cleaned.match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

function parseAcres(raw: string, header: string | undefined): number | null {
  const value = parseNumber(raw);
  if (value == null || value <= 0) return null;
  const lower = raw.toLowerCase();
  if (headerLooksLikeSqft(header) || /\bsq\.?\s*ft\b|\bsquare\s*f/.test(lower)) {
    return value / SQFT_PER_ACRE;
  }
  return value;
}

function parseFloodShare(raw: string): number {
  if (!raw.trim()) return 0;
  const value = parseNumber(raw);
  if (value == null) return 0;
  if (raw.includes("%") || value > 1) return Math.min(1, Math.max(0, value / 100));
  return Math.min(1, Math.max(0, value));
}

export function parseSaleDate(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = new Date(`${text}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : text;
  }
  const mdy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (mdy) {
    const month = Number(mdy[1]);
    const day = Number(mdy[2]);
    let year = Number(mdy[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const date = new Date(`${iso}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : iso;
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

export function parseRoadAccess(raw: string, fallback: RoadAccess): RoadAccess {
  const value = raw.trim().toLowerCase();
  if (!value) return fallback;
  if ((ROAD_ACCESS as readonly string[]).includes(value)) return value as RoadAccess;
  if (value.includes("landlock") || value.includes("no access") || value.includes("none")) return "landlocked";
  if (value.includes("easement")) return "easement";
  if (value.includes("dirt") || value.includes("gravel") || value.includes("unpaved")) return "dirt";
  if (value.includes("pave") || value.includes("public") || value.includes("county road")) return "paved";
  return fallback;
}

function statusFlags(notes: string): Pick<LandComp, "armLength" | "hasHouse" | "bundle" | "distress"> {
  const text = notes.toLowerCase();
  const distress =
    /\b(distress|tax sale|sheriff|foreclos|reo|auction|bank.?owned)\b/.test(text);
  const hasHouse = /\b(house|improved|residential dwelling|single family|sfr)\b/.test(text);
  const bundle = /\b(bundle|multi[- ]parcel|package sale)\b/.test(text);
  const armLength = !(/\b(quitclaim|non[- ]arm|related party|family transfer)\b/.test(text) || distress);
  return { armLength, hasHouse, bundle, distress };
}

function cell(row: string[], mapping: ColumnMapping, field: CompField): string {
  const index = mapping[field];
  if (index == null || index < 0) return "";
  return (row[index] ?? "").trim();
}

export function compFromMappedRow(
  row: string[],
  headers: string[],
  mapping: ColumnMapping,
  context: CompParseContext,
  index: number,
): ParsedCompRow {
  const raw: Record<string, string> = {};
  for (const field of COMP_FIELDS) raw[field] = cell(row, mapping, field);

  const address = raw.address || (raw.apn ? `APN ${raw.apn}` : "");
  const acresHeader = mapping.acres != null ? headers[mapping.acres] : undefined;
  const acres = parseAcres(raw.acres, acresHeader);
  const salePrice = parseNumber(raw.salePrice);
  const saleDate = parseSaleDate(raw.saleDate);

  if (!address) {
    return { comp: null, error: `Row ${index + 1}: enter an address or APN.`, raw };
  }
  if (acres == null) {
    return { comp: null, error: `Row ${index + 1}: acreage is missing or not a number.`, raw };
  }
  if (salePrice == null || salePrice <= 0) {
    return { comp: null, error: `Row ${index + 1}: sale price is missing or not a number.`, raw };
  }
  if (!saleDate) {
    return { comp: null, error: `Row ${index + 1}: sale date is missing or unreadable.`, raw };
  }

  const distance = parseNumber(raw.distanceMiles);
  const notes = raw.notes;
  const flags = statusFlags(notes);
  const floodShare = parseFloodShare(raw.floodPct);
  const county = raw.county || context.county;
  const state = (raw.state || context.state).toUpperCase().slice(0, 2);
  const idBase = raw.apn || address;

  const notesOut = [
    notes,
    distance == null ? "Distance was not in the import; treated as 0 miles until you edit it." : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    error: null,
    raw,
    comp: {
      id: `user-${normKey(idBase) || "comp"}-${index}`,
      address,
      county,
      state,
      acres,
      salePrice,
      saleDate,
      distanceMiles: distance ?? 0,
      roadAccess: parseRoadAccess(raw.roadAccess, context.roadAccess),
      floodShare,
      utilitiesNote: "User-imported",
      source: "user-imported",
      ...flags,
      notes: notesOut || undefined,
    },
  };
}

export function compsFromTable(
  table: CsvTable,
  mapping: ColumnMapping,
  context: CompParseContext,
): { comps: LandComp[]; errors: string[] } {
  const comps: LandComp[] = [];
  const errors: string[] = [];
  const limit = Math.min(table.rows.length, MAX_COMPS);
  for (let i = 0; i < limit; i += 1) {
    const parsed = compFromMappedRow(table.rows[i], table.headers, mapping, context, comps.length);
    if (parsed.comp) comps.push(parsed.comp);
    else if (parsed.error) errors.push(parsed.error);
  }
  if (table.rows.length > MAX_COMPS) {
    errors.push(`Only the first ${MAX_COMPS} rows were imported.`);
  }
  return { comps, errors };
}

export function parseManualCompsJson(raw: string, context: CompParseContext): LandComp[] {
  if (!raw.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const comps: LandComp[] = [];
  for (const [index, item] of parsed.entries()) {
    const comp = normalizeStoredComp(item, context, index);
    if (comp) comps.push(comp);
    if (comps.length >= MAX_COMPS) break;
  }
  return comps;
}

export function normalizeStoredComp(
  value: unknown,
  context: CompParseContext,
  index: number,
): LandComp | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const address = typeof row.address === "string" ? row.address.trim() : "";
  const acres = typeof row.acres === "number" ? row.acres : Number(row.acres);
  const salePrice = typeof row.salePrice === "number" ? row.salePrice : Number(row.salePrice);
  const saleDate = typeof row.saleDate === "string" ? parseSaleDate(row.saleDate) : null;
  if (!address || !Number.isFinite(acres) || acres <= 0 || !Number.isFinite(salePrice) || salePrice <= 0 || !saleDate) {
    return null;
  }
  const distance = typeof row.distanceMiles === "number" ? row.distanceMiles : Number(row.distanceMiles);
  const flood = typeof row.floodShare === "number" ? row.floodShare : Number(row.floodShare);
  const source = row.source;
  const allowedSources: LandComp["source"][] = ["county", "mls", "demo", "demo-synthetic", "user-imported"];
  return {
    id: typeof row.id === "string" && row.id ? row.id : `user-${normKey(address)}-${index}`,
    address: address.slice(0, 200),
    county: (typeof row.county === "string" && row.county.trim() ? row.county : context.county).slice(0, 80),
    state: (typeof row.state === "string" && row.state.trim() ? row.state : context.state).toUpperCase().slice(0, 2),
    acres,
    salePrice,
    saleDate,
    distanceMiles: Number.isFinite(distance) && distance >= 0 ? distance : 0,
    roadAccess: parseRoadAccess(typeof row.roadAccess === "string" ? row.roadAccess : "", context.roadAccess),
    floodShare: Number.isFinite(flood) ? Math.min(1, Math.max(0, flood > 1 ? flood / 100 : flood)) : 0,
    utilitiesNote: typeof row.utilitiesNote === "string" ? row.utilitiesNote.slice(0, 200) : "User-imported",
    source: allowedSources.includes(source as LandComp["source"])
      ? (source as LandComp["source"])
      : "user-imported",
    armLength: row.armLength !== false,
    hasHouse: row.hasHouse === true,
    bundle: row.bundle === true,
    distress: row.distress === true,
    notes: typeof row.notes === "string" ? row.notes.slice(0, 400) : undefined,
  };
}

export function emptyManualComp(context: CompParseContext, index: number): LandComp {
  return {
    id: `user-new-${index}-${Date.now()}`,
    address: "",
    county: context.county,
    state: context.state,
    acres: 0,
    salePrice: 0,
    saleDate: new Date().toISOString().slice(0, 10),
    distanceMiles: 0,
    roadAccess: context.roadAccess,
    floodShare: 0,
    utilitiesNote: "User-imported",
    source: "user-imported",
    armLength: true,
    hasHouse: false,
    bundle: false,
    distress: false,
  };
}

export const SAMPLE_COMPS_CSV = `address,apn,acres,salePrice,saleDate,distanceMiles,roadAccess,floodPct,notes,county,state
1800 Example Road,000-000111-00,2.6,23400,2026-06-01,1.1,dirt,5,Arm's-length vacant sale,Example,TX
90 Sample County Road,000-000112-00,2.9,30450,2026-02-15,1.8,dirt,10,Vacant land,Example,TX
55 Template Lane,000-000113-00,3.1,34100,2025-10-01,2.4,paved,0,Vacant land,Example,TX
12 Fixture Drive,000-000114-00,4.0,48000,2025-08-20,3.0,dirt,0,Vacant land,Example,TX
`;
