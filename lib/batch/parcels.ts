import { parseCsv, parseRoadAccess, type CsvTable } from "../comps/csv";
import {
  EXIT_STRATEGIES,
  FLOOD_CONDITIONS,
  type DealIntake,
  type ExitStrategy,
  type FloodCondition,
  type RoadAccess,
} from "../types";

export const PARCEL_FIELDS = [
  "address",
  "apn",
  "county",
  "state",
  "acres",
  "roadAccess",
  "floodPct",
  "backTaxes",
  "askingPrice",
  "baselinePpa",
  "fips",
  "exitStrategy",
] as const;

export type ParcelField = (typeof PARCEL_FIELDS)[number];

export const PARCEL_FIELD_LABELS: Record<ParcelField, string> = {
  address: "Address",
  apn: "APN",
  county: "County",
  state: "State",
  acres: "Acres",
  roadAccess: "Road access",
  floodPct: "Flood %",
  backTaxes: "Back taxes",
  askingPrice: "Seller asking price",
  baselinePpa: "Baseline $/acre",
  fips: "FIPS",
  exitStrategy: "Exit",
};

export type ParcelColumnMapping = Partial<Record<ParcelField, number>>;

export interface ParcelLead {
  rowNumber: number;
  address: string;
  apn: string;
  county: string;
  state: string;
  acres: number;
  roadAccess: RoadAccess;
  flood: FloodCondition;
  floodPct: number;
  backTaxes: number;
  askingPrice: number | null;
  baselinePpa: number | null;
  fips: string;
  exitStrategy: ExitStrategy;
}

export interface ParsedParcelRow {
  parcel: ParcelLead | null;
  error: string | null;
}

const FIELD_ALIASES: Record<ParcelField, string[]> = {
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
  apn: ["apn", "parcel", "parcelnumber", "parcelid", "parcelnumb", "pin", "taxid", "account", "accountnumber", "propertyid"],
  county: ["county", "countyname"],
  state: ["state", "statecode", "st"],
  acres: ["acres", "acreage", "lotsize", "lotacres", "landacres", "gisacres", "deedacres", "acre", "size"],
  roadAccess: ["roadaccess", "access", "road", "roadtype", "frontage", "streetaccess"],
  floodPct: ["floodpct", "flood", "floodpercent", "floodshare", "floodplain", "floodplainpct", "floodpercentage"],
  backTaxes: ["backtaxes", "taxesowed", "delinquenttaxes", "taxdelinquent", "owedtaxes", "taxdue", "amountowed"],
  askingPrice: [
    "askingprice",
    "asking",
    "sellerasking",
    "selleraskingprice",
    "listprice",
    "ask",
    "askingamount",
    "sellerprice",
  ],
  baselinePpa: [
    "baselineppa",
    "baselinepriceperacre",
    "baselineperacre",
    "priceperacre",
    "ppa",
    "dollarperacre",
    "usdacre",
    "baseline",
  ],
  fips: ["fips", "fipscode", "countyfips", "fipsid"],
  exitStrategy: ["exitstrategy", "exit", "strategy"],
};

const MAX_PARCELS = 250;
const SQFT_PER_ACRE = 43560;

function headerKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function autoMapParcelHeaders(headers: string[]): ParcelColumnMapping {
  const mapping: ParcelColumnMapping = {};
  const used = new Set<number>();
  const keys = headers.map(headerKey);

  for (const field of PARCEL_FIELDS) {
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

function parseNumber(raw: string): number | null {
  const cleaned = raw.replace(/[$,%\s]/g, "").replace(/,/g, "");
  if (!cleaned) return null;
  const match = cleaned.match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

function headerLooksLikeSqft(header: string | undefined): boolean {
  if (!header) return false;
  const key = headerKey(header);
  return key.includes("sqft") || key.includes("squarefeet") || key.includes("squarefoot");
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

function parseFloodPct(raw: string): number {
  if (!raw.trim()) return 0;
  const value = parseNumber(raw);
  if (value == null) return 0;
  if (raw.includes("%") || value > 1) return Math.min(100, Math.max(0, value));
  return Math.min(100, Math.max(0, value * 100));
}

function floodFromPct(pct: number): FloodCondition {
  if (pct <= 0) return "none";
  if (pct >= 60) return "mostly";
  if (pct >= 20) return "partial";
  return "creek";
}

function parseExit(raw: string): ExitStrategy {
  const value = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if ((EXIT_STRATEGIES as readonly string[]).includes(value)) return value as ExitStrategy;
  if (value.includes("retail") || value.includes("flip")) return "retail_flip";
  if (value.includes("financ") || value.includes("note")) return "seller_finance";
  if (value.includes("subdiv")) return "subdivide";
  return "wholesale";
}

function cell(row: string[], mapping: ParcelColumnMapping, field: ParcelField): string {
  const index = mapping[field];
  if (index == null || index < 0) return "";
  return (row[index] ?? "").trim();
}

export function parcelFromMappedRow(
  row: string[],
  headers: string[],
  mapping: ParcelColumnMapping,
  index: number,
): ParsedParcelRow {
  const address = cell(row, mapping, "address");
  const apn = cell(row, mapping, "apn");
  const acresHeader = mapping.acres != null ? headers[mapping.acres] : undefined;
  const acres = parseAcres(cell(row, mapping, "acres"), acresHeader);
  if (address.length < 4 && apn.length < 3) {
    return { parcel: null, error: `Row ${index + 1}: enter an address or an APN.` };
  }
  if (acres == null) {
    return { parcel: null, error: `Row ${index + 1}: acreage is missing or not a number.` };
  }
  const floodPct = parseFloodPct(cell(row, mapping, "floodPct"));
  const asking = parseNumber(cell(row, mapping, "askingPrice"));
  const baseline = parseNumber(cell(row, mapping, "baselinePpa"));
  const backTaxes = parseNumber(cell(row, mapping, "backTaxes")) ?? 0;
  const state = cell(row, mapping, "state").toUpperCase().slice(0, 2);
  const flood = (FLOOD_CONDITIONS as readonly string[]).includes(floodFromPct(floodPct))
    ? floodFromPct(floodPct)
    : "none";

  return {
    error: null,
    parcel: {
      rowNumber: index + 1,
      address,
      apn,
      county: cell(row, mapping, "county"),
      state,
      acres,
      roadAccess: parseRoadAccess(cell(row, mapping, "roadAccess"), "dirt"),
      flood,
      floodPct,
      backTaxes: backTaxes < 0 ? 0 : backTaxes,
      askingPrice: asking != null && asking >= 0 ? asking : null,
      baselinePpa: baseline != null && baseline > 0 ? baseline : null,
      fips: cell(row, mapping, "fips").replace(/\D/g, "").slice(0, 5),
      exitStrategy: parseExit(cell(row, mapping, "exitStrategy")),
    },
  };
}

export function parcelsFromTable(
  table: CsvTable,
  mapping: ParcelColumnMapping,
): { parcels: ParcelLead[]; errors: string[] } {
  const parcels: ParcelLead[] = [];
  const errors: string[] = [];
  const limit = Math.min(table.rows.length, MAX_PARCELS);
  for (let i = 0; i < limit; i += 1) {
    const parsed = parcelFromMappedRow(table.rows[i], table.headers, mapping, i);
    if (parsed.parcel) parcels.push(parsed.parcel);
    else if (parsed.error) errors.push(parsed.error);
  }
  if (table.rows.length > MAX_PARCELS) {
    errors.push(`Only the first ${MAX_PARCELS} rows were screened.`);
  }
  return { parcels, errors };
}

export function parseParcelCsv(text: string): {
  table: CsvTable;
  mapping: ParcelColumnMapping;
  parcels: ParcelLead[];
  errors: string[];
} {
  const table = parseCsv(text);
  const mapping = autoMapParcelHeaders(table.headers);
  const parsed = parcelsFromTable(table, mapping);
  return { table, mapping, ...parsed };
}

export function intakeFromParcel(parcel: ParcelLead): DealIntake {
  return {
    address: parcel.address,
    apn: parcel.apn,
    county: parcel.county,
    state: parcel.state,
    acres: parcel.acres,
    exitStrategy: parcel.exitStrategy,
    roadAccess: parcel.roadAccess,
    power: false,
    water: false,
    sewer: false,
    flood: parcel.flood,
    floodPct: parcel.floodPct,
    zoning: "",
    hoa: "unknown",
    backTaxes: parcel.backTaxes,
    liens: 0,
    mortgage: 0,
    askingPrice: parcel.askingPrice,
    timeline: "",
    whySelling: "",
    ownerType: "person",
    survey: "unknown",
    clearTitle: "unknown",
    provider: "manual",
  };
}

export const SAMPLE_PARCELS_CSV = `address,apn,county,state,acres,roadAccess,floodPct,backTaxes,askingPrice,baselinePpa,fips,exitStrategy
1800 Example Road,000-000201-00,Example,TX,2.8,dirt,5,0,5000,10500,48999,wholesale
90 Sample County Road,000-000202-00,Example,TX,4.1,dirt,10,1200,22000,10500,48999,wholesale
55 Template Lane,000-000203-00,Example,TX,3.4,paved,0,0,12000,,48999,retail_flip
12 Fixture Drive,000-000204-00,Other,TX,6.0,easement,0,800,,,48001,wholesale
40 Baseline Only Lane,000-000205-00,Nowhere,TX,5.0,dirt,0,0,15000,10000,,wholesale
`;
