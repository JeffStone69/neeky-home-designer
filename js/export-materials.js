// Bill of quantities for the materials list. Derived from the current plan.
// Not saved, and not a price list.
//
// JSON is the document. CSV is the same items, then the planning notes and
// the fit warnings, as one RFC 4180 table. Cut rows are the stock those
// orders are cut from. They are not extra members. Stump, pier, and skid
// heights are the posts on the plan, with no wastage. A slab has no posts.
//
// A line with wastage true is an order: its quantity already includes the
// summary wastage. Net, when present, is the count before that allowance.
// Electrical counts, cable length, plumbing counts, pipe length, flashing,
// gutters, footing heights, and paint area do not take wastage. Insulation
// order area includes wastage; the net area does not. Paint net is the
// coat area.

import { APP, SCHEMA_VERSION } from "./constants.js";
import { CABLE, CABLE_TYPES, ELECTRICAL_NOTE, FITTING, FITTING_KINDS, cableLength, cableLengths, fittingCounts } from "./electrical.js";
import { FIXTURE, FIXTURE_KINDS, PIPE, PIPE_TYPES, PLUMBING_NOTE, pipeLength, pipeLengths, fixtureCounts } from "./plumbing.js";
import { INSULATION_NOTE } from "./insulation.js";
import { MATERIALS_LIMIT, MATERIALS_NOTE, takeoff } from "./materials.js";
import { cloneSite } from "./site.js";
import { fitWarnings } from "./warnings.js";

export const BILL_VERSION = 1;
export const MATERIALS_JSON_NAME = "neeky-materials.json";
export const MATERIALS_CSV_NAME = "neeky-materials.csv";

export const CSV_COLUMNS = [
  "section",
  "code",
  "name",
  "quantity",
  "unit",
  "length_m",
  "stock_m",
  "sticks",
  "per",
  "net",
  "wastage",
];

const CUT_NAME = { stud: "Stud", plate: "Plate", noggin: "Noggin", rafter: "Rafter", batten: "Batten" };

const FOOT = {
  stumps: { code: "stump", one: "Stump" },
  piers: { code: "pier", one: "Pier" },
  skids: { code: "skid", one: "Skid" },
  slab: { code: "slab", one: "Slab" },
};

function places(n, p) {
  if (!Number.isFinite(Number(n))) return 0;
  const v = Math.round(Number(n) * 10 ** p) / 10 ** p;
  return Object.is(v, -0) ? 0 : v;
}

function metres(n) {
  return places(n, 3);
}

function whole(n) {
  if (!Number.isFinite(Number(n))) return 0;
  return Math.round(Number(n));
}

function item(section, code, name, quantity, unit, extra = {}) {
  return {
    section,
    code,
    name,
    quantity,
    unit,
    lengthM: extra.lengthM ?? null,
    stockM: extra.stockM ?? null,
    sticks: extra.sticks ?? null,
    per: extra.per ?? null,
    net: extra.net ?? null,
    wastage: extra.wastage === true,
  };
}

function pushFootings(items, footings) {
  if (!footings) return;
  const spec = FOOT[footings.foundation] || FOOT.stumps;
  if (footings.foundation === "slab") {
    items.push(item("foundation", spec.code, spec.one, 0, "each"));
    return;
  }
  items.push(item("foundation", spec.code, spec.one, whole(footings.count), "each"));
  for (const line of footings.lines) {
    items.push(
      item("foundation", `${spec.code}-length`, spec.one, whole(line.count), "each", {
        lengthM: metres(line.height),
      }),
    );
  }
  items.push(item("foundation", `${spec.code}-height`, `${spec.one} height`, metres(footings.metres), "m"));
}

function pushRoof(items, roof) {
  if (!roof) return;
  for (const plane of roof.planes) {
    items.push(item("roof", "plane", `Plane ${plane.face}`, metres(plane.area), "m2"));
  }
  items.push(item("roof", "fill-wall", "Fill wall in lining and cladding", metres(roof.fillWallArea || 0), "m2"));
  items.push(
    item("roof", "rafter", "Rafter", whole(roof.raftersOrder), "each", {
      lengthM: metres(roof.rafterLength),
      net: whole(roof.rafters),
      wastage: true,
    }),
  );
  items.push(
    item("roof", "batten", "Batten", whole(roof.battensOrder), "each", {
      lengthM: metres(roof.battenLength),
      net: whole(roof.battens),
      wastage: true,
    }),
  );
  items.push(
    item("roof", "roof-sheet", "Roof sheet", whole(roof.sheetsOrder), "each", {
      lengthM: metres(roof.sheetLength),
      net: whole(roof.sheets),
      wastage: true,
    }),
  );
  if (roof.ridgeLength > 0) {
    items.push(item("roof", "ridge", "Ridge flashing", metres(roof.ridgeLength), "m"));
  } else {
    items.push(item("roof", "apron", "Apron flashing", metres(roof.flashingLength), "m"));
  }
  for (const gutter of roof.gutters) {
    items.push(item("roof", "gutter", `Gutter ${gutter.face}`, metres(gutter.length), "m"));
  }
  items.push(item("roof", "downpipe", "Downpipe", whole(roof.downpipes), "each"));
  items.push(item("roof", "rain", "Rain", whole(roof.litres), "L"));
}

function pushBasement(items, q) {
  if (!q) return;
  items.push(item("basement", "floor", "Basement floor", metres(q.floorM2), "m2"));
  items.push(item("basement", "slab", "Basement floor slab", metres(q.slabM3), "m3"));
  items.push(item("basement", "wall", "Basement wall", metres(q.wallM2), "m2"));
  items.push(item("basement", "ramp", "Basement ramp", metres(q.rampM2), "m2"));
  items.push(item("basement", "yard", "Yard extension", metres(q.yardM2), "m2"));
  items.push(item("basement", "stair", "Stair opening", metres(q.stairM2), "m2"));
  items.push(item("basement", "bay", "Parking bay", whole(q.bays), "each"));
}

function pushElectrical(items, plan) {
  const counts = fittingCounts(plan?.fittings);
  for (const kind of FITTING_KINDS) {
    items.push(item("electrical", kind, FITTING[kind].label, whole(counts[kind]), "each"));
  }
  const lengths = cableLengths(plan?.cables);
  items.push(item("electrical", "cable", "Cable", metres(cableLength(plan?.cables)), "m"));
  for (const type of CABLE_TYPES) {
    items.push(item("electrical", `cable-${type}`, CABLE[type].label, metres(lengths[type]), "m"));
  }
}

function pushInsulation(items, qty) {
  if (!qty) return;
  items.push(item("insulation", "wall", "Wall insulation", metres(qty.wallArea), "m2"));
  items.push(item("insulation", "fill-wall", "Fill-wall insulation", metres(qty.fillArea), "m2"));
  items.push(item("insulation", "roof", "Roof insulation", metres(qty.roofArea), "m2"));
  items.push(
    item("insulation", "insulation", `${qty.type} R${qty.rValue}`, metres(qty.orderArea), "m2", {
      net: metres(qty.area),
      wastage: true,
    }),
  );
}

function pushPaint(items, rows) {
  for (const row of rows || []) {
    const coats = row.coats == null ? "mixed coats" : `${row.coats} coats`;
    items.push(
      item("paint", row.color.slice(1), `Paint ${row.color} · ${coats}`, metres(row.area), "m2", {
        net: metres(row.coatsArea),
      }),
    );
  }
}

function pushPlumbing(items, plan) {
  const counts = fixtureCounts(plan?.fixtures);
  for (const kind of FIXTURE_KINDS) {
    items.push(item("plumbing", kind, FIXTURE[kind].label, whole(counts[kind]), "each"));
  }
  const lengths = pipeLengths(plan?.pipes);
  items.push(item("plumbing", "pipe", "Pipe", metres(pipeLength(plan?.pipes)), "m"));
  for (const type of PIPE_TYPES) {
    items.push(item("plumbing", `pipe-${type}`, PIPE[type].label, metres(lengths[type]), "m"));
  }
}

function siteSummary(site) {
  if (!site) return null;
  const s = cloneSite(site);
  return {
    gradeDeg: s.grade,
    fall: s.fall,
    clearanceM: s.clearance,
    access: s.access,
    foundation: s.foundation,
  };
}

export function materialsBill(plan) {
  const result = takeoff(plan);
  const warnings = fitWarnings(plan).map((warning) => ({ kind: warning.kind, text: warning.text }));
  const items = [
    item("framing", "stud", "Stud", whole(result.studsOrder), "each", {
      lengthM: metres(result.studLength),
      net: whole(result.studs),
      wastage: true,
    }),
    item("framing", "plate", "Plate", metres(result.plateMetres), "m"),
    item("framing", "noggin", "Noggin", whole(result.nogginsOrder), "each", {
      net: whole(result.noggins),
      wastage: true,
    }),
    item("framing", "noggin-length", "Noggin length", metres(result.nogginMetres), "m"),
    item("lining", "lining", "Wall lining", metres(result.liningArea), "m2"),
    item("lining", "lining-sheet", "Lining sheet", whole(result.liningSheets), "sheet", { wastage: true }),
    item("cladding", "cladding", "External cladding", metres(result.claddingOrder), "m2", {
      net: metres(result.claddingArea),
      wastage: true,
    }),
    item("floor", "floor", "Floor", metres(result.floorArea), "m2"),
    item("floor", "floor-sheet", "Floor sheet", whole(result.floorSheets), "sheet", { wastage: true }),
  ];
  pushFootings(items, result.footings);
  for (const cut of result.cuts) {
    items.push(
      item("cut", cut.kind, CUT_NAME[cut.kind] || cut.kind, whole(cut.count), "each", {
        lengthM: metres(cut.length),
        stockM: metres(cut.stock),
        sticks: whole(cut.sticks),
        per: whole(cut.per),
        wastage: true,
      }),
    );
  }
  pushRoof(items, result.roof);
  pushBasement(items, result.basement);
  pushElectrical(items, plan);
  pushPlumbing(items, plan);
  pushInsulation(items, result.insulation);
  pushPaint(items, result.paint);
  const foundation = result.footings?.foundation || plan?.site?.foundation || null;
  return {
    app: APP,
    kind: "materials-bill",
    bill: BILL_VERSION,
    schema: SCHEMA_VERSION,
    title: typeof plan?.title === "string" ? plan.title : "",
    unit: "m",
    note: MATERIALS_NOTE,
    limit: MATERIALS_LIMIT,
    electricalNote: ELECTRICAL_NOTE,
    plumbingNote: PLUMBING_NOTE,
    insulationNote: INSULATION_NOTE,
    summary: {
      grossFloorAreaM2: metres(result.floorArea),
      wastage: places(result.wastage, 4),
      wastagePct: places(result.wastage * 100, 2),
      studSpacingM: metres(result.studSpacing),
      studLengthM: metres(result.studLength),
      sheetM: { width: metres(result.sheet.w), height: metres(result.sheet.h) },
      foundation,
      site: siteSummary(plan?.site),
      roof: result.roof
        ? {
            shape: result.roof.shape,
            pitchDeg: places(result.roof.pitch, 1),
            high: result.roof.high,
            fillWalls: result.roof.fillWalls !== false,
          }
        : null,
    },
    warnings,
    items,
  };
}

export function materialsBillJson(plan) {
  return `${JSON.stringify(materialsBill(plan), null, 2)}\n`;
}

export function csvEscape(value) {
  const s = value == null ? "" : String(value);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function numText(n) {
  if (n == null || !Number.isFinite(Number(n))) return "";
  const v = Number(n);
  if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
  return String(v);
}

function itemCells(row) {
  return [
    row.section,
    row.code,
    row.name,
    numText(row.quantity),
    row.unit || "",
    numText(row.lengthM),
    numText(row.stockM),
    numText(row.sticks),
    numText(row.per),
    numText(row.net),
    row.wastage ? "yes" : "no",
  ];
}

function textRow(section, code, name) {
  return [section, code, name, "", "", "", "", "", "", "", "no"];
}

export function billCsv(bill) {
  const lines = [CSV_COLUMNS.join(",")];
  for (const row of bill.items || []) lines.push(itemCells(row).map(csvEscape).join(","));
  lines.push(textRow("note", "materials", bill.note || "").map(csvEscape).join(","));
  lines.push(textRow("note", "limit", bill.limit || "").map(csvEscape).join(","));
  lines.push(textRow("note", "electrical", bill.electricalNote || "").map(csvEscape).join(","));
  lines.push(textRow("note", "plumbing", bill.plumbingNote || "").map(csvEscape).join(","));
  lines.push(textRow("note", "insulation", bill.insulationNote || "").map(csvEscape).join(","));
  for (const warning of bill.warnings || []) {
    lines.push(textRow("warning", warning.kind || "", warning.text || "").map(csvEscape).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function materialsBillCsv(plan) {
  return billCsv(materialsBill(plan));
}
