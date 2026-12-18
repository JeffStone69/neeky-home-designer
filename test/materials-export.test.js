import assert from "node:assert/strict";
import test from "node:test";
import { SCHEMA_VERSION } from "../js/constants.js";
import {
  CSV_COLUMNS,
  billCsv,
  csvEscape,
  materialsBill,
  materialsBillCsv,
  materialsBillJson,
} from "../js/export-materials.js";
import { MATERIALS_LIMIT, MATERIALS_NOTE, takeoff } from "../js/materials.js";
import { materialsFormHtml, shellHtml } from "../js/panels.js";
import { ELECTRICAL_NOTE } from "../js/electrical.js";
import { defaultRoof } from "../js/roof.js";

function room() {
  return {
    walls: [
      { id: "s", a: [0, 0], b: [4, 0] },
      { id: "e", a: [4, 0], b: [4, 3] },
      { id: "n", a: [4, 3], b: [0, 3] },
      { id: "w", a: [0, 3], b: [0, 0] },
    ],
    openings: [
      { id: "d", type: "door", wallId: "s", t: 0.5, width: 0.9, height: 2.1, sill: 0 },
      { id: "win", type: "window", wallId: "e", t: 0.5, width: 1.2, height: 1.2, sill: 0.9 },
    ],
    roof: { fillWalls: false },
  };
}

function posted(wastage) {
  return {
    ...room(),
    materials: { wastage },
    title: 'House "A", north',
    site: { grade: 12, fall: "east", clearance: 0.45, access: "north", foundation: "stumps" },
    stumps: [
      { x: 0, z: 0, height: 0.45, size: 0.15 },
      { x: 1.5, z: 0, height: 0.45, size: 0.15 },
      { x: 0, z: 3, height: 1.2, size: 0.15 },
    ],
    fittings: [
      { kind: "point", x: 1, z: 1 },
      { kind: "light", x: 1, z: 2 },
      { kind: "light", x: 2, z: 2 },
      { kind: "switch", x: 1, z: 0 },
      { kind: "board", x: 0, z: 1 },
    ],
    cables: [
      { a: [0, 0], b: [3, 0] },
      { a: [3, 0], b: [3, 4] },
    ],
  };
}

function rows(bill, section, code) {
  return bill.items.filter((item) => item.section === section && item.code === code);
}

function one(bill, section, code) {
  const found = rows(bill, section, code);
  assert.equal(found.length, 1, `${section}/${code}`);
  return found[0];
}

function keysOf(value, out = []) {
  if (!value || typeof value !== "object") return out;
  if (Array.isArray(value)) {
    for (const entry of value) keysOf(entry, out);
    return out;
  }
  for (const [key, entry] of Object.entries(value)) {
    out.push(key);
    keysOf(entry, out);
  }
  return out;
}

function parseCsv(text) {
  assert.equal(text.endsWith("\r\n"), true);
  const parsed = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') {
      quoted = true;
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (c === "\r" && text[i + 1] === "\n") {
      row.push(field);
      parsed.push(row);
      row = [];
      field = "";
      i += 1;
      continue;
    }
    field += c;
  }
  assert.equal(quoted, false);
  assert.deepEqual(row, []);
  return parsed;
}

test("the bill lists orders, cut stock, and the plan summary", () => {
  const plan = { ...room(), materials: { wastage: 0.1 }, title: "Sample" };
  const before = JSON.stringify(plan);
  const bill = materialsBill(plan);
  assert.equal(JSON.stringify(plan), before);
  assert.equal(bill.app, "neeky-home-designer");
  assert.equal(bill.kind, "materials-bill");
  assert.equal(bill.bill, 1);
  assert.equal(bill.schema, SCHEMA_VERSION);
  assert.equal(bill.schema, 7);
  assert.equal(bill.title, "Sample");
  assert.equal(bill.unit, "m");
  assert.equal(bill.note, MATERIALS_NOTE);
  assert.equal(bill.limit, MATERIALS_LIMIT);
  assert.equal(bill.electricalNote, ELECTRICAL_NOTE);
  assert.equal(bill.summary.wastage, 0.1);
  assert.equal(bill.summary.wastagePct, 10);
  assert.equal(bill.summary.studSpacingM, 0.6);
  assert.equal(bill.summary.studLengthM, 2.7);
  assert.deepEqual(bill.summary.sheetM, { width: 1.2, height: 2.4 });
  assert.equal(bill.summary.site, null);
  assert.equal(bill.summary.foundation, null);
  assert.equal(bill.summary.roof.shape, "skillion");
  assert.equal(bill.summary.roof.fillWalls, false);
  assert.ok(bill.summary.grossFloorAreaM2 > 0);
  assert.equal(bill.summary.grossFloorAreaM2, one(bill, "floor", "floor").quantity);

  const order = takeoff(plan);
  const stud = one(bill, "framing", "stud");
  assert.equal(stud.quantity, 36);
  assert.equal(stud.net, 32);
  assert.equal(stud.lengthM, 2.7);
  assert.equal(stud.unit, "each");
  assert.equal(stud.wastage, true);
  assert.equal(one(bill, "lining", "lining-sheet").quantity, 14);
  assert.equal(one(bill, "floor", "floor-sheet").quantity, 6);
  const clad = one(bill, "cladding", "cladding");
  assert.equal(clad.wastage, true);
  assert.ok(clad.quantity > clad.net);
  assert.equal(clad.net, Math.round(order.claddingArea * 1000) / 1000);
  assert.equal(one(bill, "framing", "plate").wastage, false);
  assert.equal(one(bill, "framing", "plate").unit, "m");

  const studCut = one(bill, "cut", "stud");
  const bought = order.cuts.find((cut) => cut.kind === "stud");
  assert.equal(studCut.quantity, bought.count);
  assert.equal(studCut.lengthM, bought.length);
  assert.equal(studCut.stockM, bought.stock);
  assert.equal(studCut.sticks, bought.sticks);
  assert.equal(studCut.per, bought.per);
  assert.equal(studCut.net, null);
  assert.equal(studCut.wastage, true);
  assert.ok(rows(bill, "roof", "rafter").length === 1);
  assert.ok(rows(bill, "roof", "batten").length === 1);
  assert.ok(rows(bill, "roof", "roof-sheet").length === 1);
  assert.equal(one(bill, "roof", "apron").unit, "m");
  assert.equal(rows(bill, "roof", "ridge").length, 0);
  assert.equal(one(bill, "roof", "apron").wastage, false);
  assert.equal(one(bill, "electrical", "cable").quantity, 0);
  assert.equal(one(bill, "electrical", "point").wastage, false);

  assert.deepEqual(Object.keys(bill.items[0]), [
    "section",
    "code",
    "name",
    "quantity",
    "unit",
    "lengthM",
    "stockM",
    "sticks",
    "per",
    "net",
    "wastage",
  ]);
  assert.equal(keysOf(bill).some((key) => /price|labour|labor|cost/i.test(key)), false);
  assert.equal(materialsBillJson(plan), materialsBillJson(plan));
  assert.deepEqual(JSON.parse(materialsBillJson(plan)), bill);
});

test("wastage changes orders and leaves stump lengths and cable alone", () => {
  const plain = materialsBill(posted(0));
  const half = materialsBill(posted(0.5));
  assert.equal(one(plain, "framing", "stud").quantity, 32);
  assert.equal(one(plain, "framing", "stud").quantity, one(plain, "framing", "stud").net);
  assert.equal(one(half, "framing", "stud").quantity, 48);
  assert.equal(one(half, "framing", "stud").net, 32);
  assert.equal(one(plain, "lining", "lining-sheet").quantity, 12);
  assert.ok(one(half, "lining", "lining-sheet").quantity > 12);
  assert.equal(one(plain, "cladding", "cladding").quantity, one(plain, "cladding", "cladding").net);
  assert.ok(one(half, "cladding", "cladding").quantity > one(half, "cladding", "cladding").net);
  assert.equal(one(plain, "framing", "plate").quantity, one(half, "framing", "plate").quantity);
  const plate0 = rows(plain, "cut", "plate").find((cut) => cut.lengthM === 4);
  const plateHalf = rows(half, "cut", "plate").find((cut) => cut.lengthM === 4);
  assert.equal(plate0.quantity, 3);
  assert.ok(plateHalf.quantity > plate0.quantity);

  const lengths = rows(plain, "foundation", "stump-length");
  assert.deepEqual(rows(half, "foundation", "stump-length"), lengths);
  assert.deepEqual(
    lengths.map((line) => [line.quantity, line.lengthM, line.wastage]),
    [
      [2, 0.45, false],
      [1, 1.2, false],
    ],
  );
  assert.equal(one(plain, "foundation", "stump").quantity, 3);
  assert.equal(one(half, "foundation", "stump").quantity, 3);
  assert.equal(one(plain, "foundation", "stump-height").quantity, 2.1);
  assert.equal(one(half, "foundation", "stump-height").quantity, 2.1);
  assert.equal(one(plain, "foundation", "stump-height").wastage, false);
  assert.equal(plain.summary.foundation, "stumps");
  assert.deepEqual(plain.summary.site, {
    gradeDeg: 12,
    fall: "east",
    clearanceM: 0.45,
    access: "north",
    foundation: "stumps",
  });
  assert.equal(plain.title, 'House "A", north');
  assert.equal(JSON.parse(materialsBillJson(posted(0.5))).title, 'House "A", north');

  for (const bill of [plain, half]) {
    assert.equal(one(bill, "electrical", "point").quantity, 1);
    assert.equal(one(bill, "electrical", "light").quantity, 2);
    assert.equal(one(bill, "electrical", "switch").quantity, 1);
    assert.equal(one(bill, "electrical", "board").quantity, 1);
    assert.equal(one(bill, "electrical", "cable").quantity, 7);
    assert.equal(one(bill, "electrical", "cable").unit, "m");
    assert.equal(one(bill, "electrical", "cable").wastage, false);
  }
});

test("a slab has no posts, and a pier length is not inflated", () => {
  const slab = materialsBill({
    ...room(),
    site: { foundation: "slab", grade: 8, fall: "north", clearance: 0.45, access: "south" },
    stumps: [{ x: 0, z: 0, height: 1.25, size: 0.15 }],
  });
  assert.equal(slab.summary.foundation, "slab");
  assert.equal(slab.summary.site.foundation, "slab");
  assert.deepEqual(
    slab.items.filter((item) => item.section === "foundation").map((item) => [item.code, item.quantity, item.lengthM]),
    [["slab", 0, null]],
  );
  assert.equal(slab.items.some((item) => item.lengthM === 1.25), false);

  const piers = materialsBill({
    ...room(),
    materials: { wastage: 0.5 },
    site: { foundation: "piers" },
    stumps: [
      { x: 0, z: 0, height: 0.8, size: 0.3 },
      { x: 2, z: 0, height: 0.8, size: 0.3 },
    ],
  });
  assert.equal(one(piers, "foundation", "pier").quantity, 2);
  assert.equal(one(piers, "foundation", "pier-length").lengthM, 0.8);
  assert.equal(one(piers, "foundation", "pier-length").quantity, 2);
  assert.equal(one(piers, "foundation", "pier-length").wastage, false);
  assert.equal(one(piers, "foundation", "pier").name, "Pier");
});

test("a gable exports ridge flashing and an empty plan still has a bill", () => {
  const gable = materialsBill({ ...room(), roof: { ...defaultRoof(), shape: "gable" } });
  assert.equal(one(gable, "roof", "ridge").unit, "m");
  assert.ok(one(gable, "roof", "ridge").quantity > 0);
  assert.equal(rows(gable, "roof", "apron").length, 0);
  assert.equal(gable.summary.roof.shape, "gable");

  const empty = materialsBill({ walls: [], openings: [] });
  assert.equal(empty.summary.grossFloorAreaM2, 0);
  assert.equal(empty.summary.roof, null);
  assert.equal(empty.summary.foundation, null);
  assert.equal(one(empty, "framing", "stud").quantity, 0);
  assert.equal(one(empty, "electrical", "point").quantity, 0);
  assert.deepEqual(empty.warnings, []);
  assert.equal(empty.items.some((item) => item.section === "foundation"), false);
  assert.equal(empty.items.some((item) => item.section === "roof"), false);
});

test("CSV columns, quoting, and stock warnings follow the bill", () => {
  assert.equal(csvEscape('say "hi",\r\nnow'), '"say ""hi"",\r\nnow"');
  assert.equal(csvEscape("stud"), "stud");

  const crafted = billCsv({
    note: "Note, with a comma",
    limit: "",
    electricalNote: "",
    items: [
      {
        section: "framing",
        code: "stud",
        name: 'Stud, "jack"',
        quantity: 2,
        unit: "each",
        lengthM: 2.7,
        stockM: null,
        sticks: null,
        per: null,
        net: 2,
        wastage: true,
      },
    ],
    warnings: [{ kind: "stock", text: 'Plate "7.5 m", then\nmore' }],
  });
  const craftedRows = parseCsv(crafted);
  assert.deepEqual(craftedRows[0], CSV_COLUMNS);
  assert.equal(craftedRows[1][2], 'Stud, "jack"');
  assert.deepEqual(craftedRows[1].slice(3), ["2", "each", "2.7", "", "", "", "2", "yes"]);
  assert.equal(craftedRows[2][2], "Note, with a comma");
  assert.equal(craftedRows.at(-1)[0], "warning");
  assert.equal(craftedRows.at(-1)[1], "stock");
  assert.equal(craftedRows.at(-1)[2], 'Plate "7.5 m", then\nmore');
  assert.ok(craftedRows.every((row) => row.length === CSV_COLUMNS.length));

  const plan = { ...room(), materials: { wastage: 0.1 } };
  const csv = materialsBillCsv(plan);
  const table = parseCsv(csv);
  assert.deepEqual(table[0], CSV_COLUMNS);
  const stud = table.find((row) => row[0] === "framing" && row[1] === "stud");
  assert.deepEqual(stud, ["framing", "stud", "Stud", "36", "each", "2.7", "", "", "", "32", "yes"]);
  const note = table.find((row) => row[0] === "note" && row[1] === "materials");
  assert.equal(note[2], MATERIALS_NOTE);
  const limit = table.find((row) => row[0] === "note" && row[1] === "limit");
  assert.equal(limit[2], MATERIALS_LIMIT);
  assert.match(MATERIALS_LIMIT, /,/);
  assert.ok(csv.includes(`"${MATERIALS_LIMIT}"`));
  assert.ok(table.every((row) => row.length === 11));

  const ell = {
    walls: [
      { id: "a", a: [0, 0], b: [4, 0] },
      { id: "b", a: [4, 0], b: [4, 2] },
      { id: "c", a: [4, 2], b: [2, 2] },
      { id: "d", a: [2, 2], b: [2, 4] },
      { id: "e", a: [2, 4], b: [0, 4] },
      { id: "f", a: [0, 4], b: [0, 0] },
    ],
    openings: [],
    roof: defaultRoof(),
  };
  const ellBill = materialsBill(ell);
  const roofWarn = ellBill.warnings.find((warning) => warning.kind === "roof");
  assert.match(roofWarn.text, /,/);
  const ellRows = parseCsv(materialsBillCsv(ell));
  assert.equal(ellRows.find((row) => row[0] === "warning" && row[1] === "roof")[2], roofWarn.text);

  const long = materialsBill({
    walls: [{ id: "long", a: [0, 0], b: [7.5, 0] }],
    openings: [],
    materials: { wastage: 0 },
  });
  assert.ok(long.warnings.some((warning) => warning.kind === "stock" && warning.text.includes("7.50")));
  const joined = rows(long, "cut", "plate").map((cut) => cut.lengthM).sort((a, b) => a - b);
  assert.deepEqual(joined, [1.5, 6]);
});

test("the materials panel and the file menu offer both exports", () => {
  const form = materialsFormHtml({ wastage: 0.1 }, "<p>Studs</p>");
  assert.match(form, /data-export="json"/);
  assert.match(form, /data-export="csv"/);
  assert.match(form, /Export JSON/);
  assert.match(form, /Export CSV/);
  const menu = shellHtml();
  assert.match(menu, /data-f="materials-json"/);
  assert.match(menu, /data-f="materials-csv"/);
  assert.match(menu, /Export JSON/);
  assert.match(menu, /Export CSV/);
});
