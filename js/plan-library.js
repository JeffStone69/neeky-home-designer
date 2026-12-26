// Original parametric floor-plan templates. Metres, centreline rooms.
// These layouts are authored here. They are not copied from published plans.

import { SNAP } from "./constants.js";

function snap(v) {
  return Math.round(v / SNAP) * SNAP;
}

function jitter(rng, base, min, span = 0.5) {
  return snap(Math.max(min, base + (rng() * 2 - 1) * span));
}

function wetName(spec) {
  return spec.shower ? "Shower" : "Bath";
}

function bedroomOrder(count, rng) {
  const names = [];
  for (let i = 1; i <= count; i++) names.push(`Bedroom ${i}`);
  if (count >= 3 && rng() < 0.5) {
    const swap = names[1];
    names[1] = names[2];
    names[2] = swap;
  }
  return names;
}

function stretchRow(cells, width) {
  const next = cells.map((cell) => ({ name: cell.name, w: snap(cell.w) }));
  const used = next.reduce((sum, cell) => sum + cell.w, 0);
  next[next.length - 1].w = snap(Math.max(1, next[next.length - 1].w + (width - used)));
  return next;
}

function pack(rows) {
  const width = snap(Math.max(...rows.map((row) => row.cells.reduce((sum, cell) => sum + snap(cell.w), 0))));
  const rects = [];
  let z = 0;
  for (const row of rows) {
    const cells = stretchRow(row.cells, width);
    const h = snap(row.h);
    let x = 0;
    for (const cell of cells) {
      rects.push({ name: cell.name, x: snap(x), z: snap(z), w: snap(cell.w), h });
      x += cell.w;
    }
    z += h;
  }
  return rects;
}

function packFixed(rows) {
  const rects = [];
  let z = 0;
  for (const row of rows) {
    const h = snap(row.h);
    let x = 0;
    for (const cell of row.cells) {
      rects.push({ name: cell.name, x: snap(x), z: snap(z), w: snap(cell.w), h });
      x += snap(cell.w);
    }
    z += h;
  }
  return rects;
}

function livingKitchen(spec, rng, width) {
  const kitW = snap(Math.max(3.25, width * (spec.openKitchen ? 0.38 : 0.32)));
  const liveW = snap(Math.max(3.5, width - kitW));
  if (rng() < 0.5) return [{ name: "Kitchen", w: kitW }, { name: "Living", w: liveW }];
  return [{ name: "Living", w: liveW }, { name: "Kitchen", w: kitW }];
}

function wetCells(spec, rng) {
  const cells = [{ name: wetName(spec), w: jitter(rng, spec.combinedLaundry ? 2.25 : 2, 1.75, 0.25) }];
  if (!spec.combinedLaundry) cells.push({ name: "Laundry", w: jitter(rng, 1.75, 1.5, 0.25) });
  return cells;
}

function openPairs(spec) {
  const open = [["Hall", "Hall"]];
  if (spec.openKitchen) open.push(["Living", "Kitchen"]);
  return open;
}

function matchesAll(spec) {
  return spec.bedrooms >= 1 && spec.bedrooms <= 3 && (spec.bathrooms === 1 || spec.bathrooms === 2);
}

function southBeds(spec, rng) {
  const names = bedroomOrder(spec.bedrooms, rng);
  const cells = [];
  for (const name of names) {
    if (name === "Bedroom 1") continue;
    cells.push({ name, w: jitter(rng, 3.25, 3, 0.25) });
  }
  cells.push({ name: "Hall", w: 1.25 });
  cells.push(...wetCells(spec, rng));
  if (spec.bathrooms >= 2) cells.push({ name: "Ensuite", w: jitter(rng, 1.75, 1.5, 0.25) });
  cells.push({ name: "Bedroom 1", w: jitter(rng, 3.75, 3.25, 0.25) });
  return cells;
}

function buildRowHall(spec, rng) {
  const south = southBeds(spec, rng);
  const width = south.reduce((sum, cell) => sum + cell.w, 0);
  return {
    rects: pack([
      { h: jitter(rng, 3.5, 3, 0.25), cells: south },
      { h: 1.25, cells: [{ name: "Hall", w: width }] },
      { h: jitter(rng, 5, 4.25, 0.5), cells: livingKitchen(spec, rng, width) },
    ]),
    openPairs: openPairs(spec),
  };
}

function buildGallery(spec, rng) {
  const names = bedroomOrder(spec.bedrooms, rng);
  const mid = [];
  for (const name of names) {
    if (name === "Bedroom 1") continue;
    mid.push({ name, w: jitter(rng, 3.25, 3, 0.25) });
  }
  mid.push({ name: "Hall", w: 1.25 });
  mid.push(...wetCells(spec, rng));
  if (spec.bathrooms >= 2) mid.push({ name: "Ensuite", w: jitter(rng, 1.75, 1.5, 0.25) });
  mid.push({ name: "Bedroom 1", w: jitter(rng, 3.75, 3.25, 0.25) });
  const width = mid.reduce((sum, cell) => sum + cell.w, 0);
  return {
    rects: pack([
      { h: 1.25, cells: [{ name: "Hall", w: width }] },
      { h: jitter(rng, 3.5, 3, 0.25), cells: mid },
      { h: 1.25, cells: [{ name: "Hall", w: width }] },
      { h: jitter(rng, 5, 4.25, 0.5), cells: livingKitchen(spec, rng, width) },
    ]),
    openPairs: openPairs(spec),
  };
}

function buildCourt(spec, rng) {
  const south = southBeds(spec, rng);
  const width = south.reduce((sum, cell) => sum + cell.w, 0);
  return {
    rects: pack([
      { h: jitter(rng, 5, 4.25, 0.5), cells: livingKitchen(spec, rng, width) },
      { h: 1.25, cells: [{ name: "Hall", w: width }] },
      { h: jitter(rng, 3.5, 3, 0.25), cells: south },
    ]),
    openPairs: openPairs(spec),
  };
}

function buildSplitBeds(spec, rng) {
  const wet = wetName(spec);
  const left = jitter(rng, 3.25, 3, 0.25);
  const hall = 1.25;
  const bathW = jitter(rng, spec.combinedLaundry ? 2.25 : 2, 1.75, 0.25);
  const laundryW = spec.combinedLaundry ? 0 : jitter(rng, 1.75, 1.5, 0.25);
  const ensuite = spec.bathrooms >= 2 ? jitter(rng, 1.75, 1.5, 0.25) : 0;
  const bed1 = jitter(rng, 3.5, 3.25, 0.25);
  const wetRow = [
    { name: wet, w: bathW },
    ...(laundryW ? [{ name: "Laundry", w: laundryW }] : []),
    ...(ensuite ? [{ name: "Ensuite", w: ensuite }] : []),
  ];
  const wetW = wetRow.reduce((sum, cell) => sum + cell.w, 0);
  const width = snap(Math.max(left + hall + bed1, wetW + hall + (spec.bedrooms >= 3 ? 3.25 : hall)));
  const rows = [
    {
      h: jitter(rng, 3.25, 3, 0.25),
      cells: [
        { name: spec.bedrooms >= 2 ? "Bedroom 2" : "Hall", w: left },
        { name: "Hall", w: hall },
        { name: "Bedroom 1", w: snap(width - left - hall) },
      ],
    },
    {
      h: spec.bedrooms >= 3 ? jitter(rng, 3.25, 3, 0.25) : jitter(rng, 2.5, 2.25, 0.25),
      cells: [
        ...wetRow,
        { name: "Hall", w: hall },
        { name: spec.bedrooms >= 3 ? "Bedroom 3" : "Hall", w: snap(Math.max(3.25, width - wetW - hall)) },
      ],
    },
    { h: 1.25, cells: [{ name: "Hall", w: width }] },
    { h: jitter(rng, 4.75, 4.25, 0.5), cells: livingKitchen(spec, rng, width) },
  ];
  return { rects: packFixed(rows), openPairs: openPairs(spec) };
}

function buildTwoColumn(spec, rng) {
  const left = jitter(rng, 5.5, 4.75, 0.25);
  const hall = 1.25;
  const right = jitter(rng, 3.75, 3.25, 0.25);
  const wet = wetName(spec);
  const rows = [
    {
      h: jitter(rng, 4.5, 4, 0.25),
      cells: [
        { name: "Living", w: left },
        { name: "Hall", w: hall },
        { name: "Bedroom 1", w: right },
      ],
    },
    {
      h: jitter(rng, 3.25, 3, 0.25),
      cells: [
        { name: "Kitchen", w: left },
        { name: "Hall", w: hall },
        { name: spec.bathrooms >= 2 ? "Ensuite" : wet, w: right },
      ],
    },
  ];
  if (spec.bathrooms >= 2) {
    rows.push({
      h: jitter(rng, 2.25, 2, 0.25),
      cells: [
        { name: "Hall", w: left },
        { name: "Hall", w: hall },
        { name: wet, w: right },
      ],
    });
  }
  if (!spec.combinedLaundry) {
    rows.push({
      h: 1.75,
      cells: [
        { name: "Hall", w: left },
        { name: "Hall", w: hall },
        { name: "Laundry", w: right },
      ],
    });
  }
  if (spec.bedrooms >= 2) {
    rows.push({
      h: jitter(rng, 3.25, 3, 0.25),
      cells: [
        { name: spec.bedrooms >= 3 ? "Bedroom 3" : "Hall", w: left },
        { name: "Hall", w: hall },
        { name: "Bedroom 2", w: right },
      ],
    });
  }
  return { rects: packFixed(rows), openPairs: openPairs(spec) };
}

function buildWetSpine(spec, rng) {
  const wet = wetName(spec);
  const left = jitter(rng, 3.25, 3, 0.25);
  const hall = 1.25;
  const spine = jitter(rng, 2.25, 2, 0.25);
  const right = jitter(rng, 3.5, 3.25, 0.25);
  const width = snap(left + hall + spine + right);
  const rows = [
    {
      h: jitter(rng, 3.5, 3, 0.25),
      cells: [
        { name: spec.bedrooms >= 2 ? "Bedroom 2" : "Hall", w: left },
        { name: "Hall", w: hall },
        { name: wet, w: spine },
        { name: "Bedroom 1", w: right },
      ],
    },
    {
      h: jitter(rng, 2.5, 2.25, 0.25),
      cells: [
        { name: "Hall", w: left },
        { name: "Hall", w: hall },
        { name: spec.bathrooms >= 2 ? "Ensuite" : spec.combinedLaundry ? "Hall" : "Laundry", w: spine },
        { name: "Hall", w: right },
      ],
    },
  ];
  if (spec.bathrooms >= 2 && !spec.combinedLaundry) {
    rows.push({
      h: 1.75,
      cells: [
        { name: "Hall", w: left },
        { name: "Hall", w: hall },
        { name: "Laundry", w: spine },
        { name: "Hall", w: right },
      ],
    });
  }
  if (spec.bedrooms >= 3) {
    rows.push({
      h: jitter(rng, 3.25, 3, 0.25),
      cells: [
        { name: "Bedroom 3", w: left },
        { name: "Hall", w: hall },
        { name: "Hall", w: spine },
        { name: "Hall", w: right },
      ],
    });
  }
  rows.push({ h: 1.25, cells: [{ name: "Hall", w: width }] });
  rows.push({ h: jitter(rng, 4.75, 4.25, 0.5), cells: livingKitchen(spec, rng, width) });
  return { rects: packFixed(rows), openPairs: openPairs(spec) };
}

function buildCompact(spec, rng) {
  const wet = wetName(spec);
  const bedW = jitter(rng, 3.5, 3.25, 0.25);
  const wetW = jitter(rng, spec.combinedLaundry ? 2.5 : 2, 1.75, 0.25);
  const laundryW = spec.combinedLaundry ? 0 : jitter(rng, 1.75, 1.5, 0.25);
  const width = snap(bedW + wetW + laundryW + (spec.bedrooms >= 2 ? 3.25 : 0) + (spec.bathrooms >= 2 ? 1.75 : 0));
  const south = [{ name: "Bedroom 1", w: bedW }, { name: wet, w: wetW }];
  if (laundryW) south.push({ name: "Laundry", w: laundryW });
  if (spec.bathrooms >= 2) south.push({ name: "Ensuite", w: 1.75 });
  if (spec.bedrooms >= 2) south.push({ name: "Bedroom 2", w: 3.25 });
  return {
    rects: pack([
      { h: jitter(rng, 3.5, 3, 0.25), cells: south },
      { h: 1.25, cells: [{ name: "Hall", w: width }] },
      { h: jitter(rng, 4.5, 4, 0.25), cells: livingKitchen(spec, rng, width) },
    ]),
    openPairs: openPairs(spec),
  };
}

function buildOffsetWing(spec, rng) {
  const names = bedroomOrder(spec.bedrooms, rng);
  const south = [];
  for (const name of names) {
    if (name === "Bedroom 1") continue;
    south.push({ name, w: jitter(rng, 3.25, 3, 0.25) });
  }
  south.push({ name: "Hall", w: 1.25 });
  south.push(...wetCells(spec, rng));
  if (spec.bathrooms >= 2) south.push({ name: "Ensuite", w: jitter(rng, 1.75, 1.5, 0.25) });
  south.push({ name: "Bedroom 1", w: jitter(rng, 3.75, 3.25, 0.25) });
  const width = south.reduce((sum, cell) => sum + cell.w, 0);
  return {
    rects: pack([
      { h: jitter(rng, 3.5, 3, 0.25), cells: south },
      { h: 1.25, cells: [{ name: "Hall", w: width }] },
      { h: jitter(rng, 5, 4.25, 0.5), cells: livingKitchen(spec, rng, width) },
    ]),
    openPairs: openPairs(spec),
  };
}

export const PLAN_LIBRARY = [
  { id: "row-hall", name: "Row and hall", matches: matchesAll, build: buildRowHall },
  { id: "gallery", name: "South gallery", matches: matchesAll, build: buildGallery },
  { id: "court", name: "Living court", matches: matchesAll, build: buildCourt },
  { id: "split-beds", name: "Split bedrooms", matches: matchesAll, build: buildSplitBeds },
  { id: "two-column", name: "Two column", matches: matchesAll, build: buildTwoColumn },
  { id: "wet-spine", name: "Wet spine", matches: matchesAll, build: buildWetSpine },
  {
    id: "compact",
    name: "Compact",
    matches: (spec) => matchesAll(spec) && spec.bedrooms <= 2,
    build: buildCompact,
  },
  { id: "offset-wing", name: "Offset wing", matches: matchesAll, build: buildOffsetWing },
];
