// Planning plumbing layer. Not a hydraulic design.
//
// Fixtures are points. Pipe runs are straight segments in metres, chained
// and axis-aligned like a cable, and kept out of the wall graph. The whole
// layer is optional on schema 7: a file with no `plumbing` key loads as
// empty lists. Length is the sum of the segments, grouped by type, and is
// not increased by the materials wastage.

import { dist, projectOnSeg } from "./geom.js";
import { formatNum, wrapWords } from "./power.js";

export const FIXTURE_KINDS = ["sink", "basin", "shower", "wc", "laundry", "hwu", "tank"];

export const FIXTURE = {
  sink: { label: "Kitchen sink", mark: "SK" },
  basin: { label: "Basin", mark: "B" },
  shower: { label: "Shower", mark: "SH" },
  wc: { label: "WC", mark: "WC" },
  laundry: { label: "Laundry tub", mark: "LT" },
  hwu: { label: "Hot water", mark: "HW" },
  tank: { label: "Tank", mark: "TK" },
};

export const PIPE_TYPES = ["cold", "hot", "waste", "storm"];

export const PIPE = {
  cold: { label: "Cold supply", color: "#06B6D4", dash: [], width: 2.2, y: 0.28, size: 0.11 },
  hot: { label: "Hot supply", color: "#EF4444", dash: [8, 4], sheetDash: [2.2, 1.1], width: 2, y: 0.48, size: 0.1 },
  waste: { label: "Waste", color: "#64748B", dash: [3, 3], sheetDash: [0.9, 0.9], width: 2.4, y: 0.14, size: 0.12 },
  storm: { label: "Stormwater", color: "#94A3B8", dash: [12, 4], sheetDash: [3.6, 1.2], width: 2, y: 0.2, size: 0.11 },
};

export const PLUMBING_NOTE =
  "Planning estimate only. Quantities must be confirmed by a licensed plumber.";

const FIXTURE_LINE = {
  sink: "Kitchen sinks",
  basin: "Basins",
  shower: "Showers",
  wc: "WCs",
  laundry: "Laundry tubs",
  hwu: "Hot-water units",
  tank: "Tanks",
};

export function defaultPlumbing() {
  return { fixtures: [], pipes: [] };
}

export function pipeType(pipe) {
  return PIPE_TYPES.includes(pipe?.type) ? pipe.type : "cold";
}

export function fixtureCounts(fixtures) {
  const counts = { sink: 0, basin: 0, shower: 0, wc: 0, laundry: 0, hwu: 0, tank: 0 };
  for (const fixture of fixtures || []) {
    if (counts[fixture?.kind] != null) counts[fixture.kind] += 1;
  }
  return counts;
}

export function pipeLengths(pipes) {
  const lengths = { cold: 0, hot: 0, waste: 0, storm: 0 };
  for (const pipe of pipes || []) {
    if (!pipe?.a || !pipe?.b) continue;
    const len = dist(pipe.a, pipe.b);
    if (len > 1e-6) lengths[pipeType(pipe)] += len;
  }
  for (const type of PIPE_TYPES) lengths[type] = Math.round(lengths[type] * 1000) / 1000;
  return lengths;
}

export function pipeLength(pipes) {
  const lengths = pipeLengths(pipes);
  let total = 0;
  for (const type of PIPE_TYPES) total += lengths[type];
  return Math.round(total * 1000) / 1000;
}

export function plumbingActive(fixtures, pipes) {
  const counts = fixtureCounts(fixtures);
  const n = FIXTURE_KINDS.reduce((sum, kind) => sum + counts[kind], 0);
  return n > 0 || pipeLength(pipes) > 0;
}

export function plumbingOrderLines(plan) {
  const fixtures = plan?.fixtures || [];
  const pipes = plan?.pipes || [];
  if (!plumbingActive(fixtures, pipes)) return [];
  const counts = fixtureCounts(fixtures);
  const lengths = pipeLengths(pipes);
  return [
    "Plumbing",
    ...FIXTURE_KINDS.map((kind) => `${FIXTURE_LINE[kind]} ${counts[kind]}`),
    ...PIPE_TYPES.map((type) => `${PIPE[type].label} ${formatNum(lengths[type])} m`),
    ...wrapWords(PLUMBING_NOTE, 40),
  ];
}

export function nearestPipe(point, pipes, tol) {
  let best = null;
  for (const pipe of pipes || []) {
    if (!pipe?.a || !pipe?.b) continue;
    const hit = projectOnSeg(point, pipe.a, pipe.b);
    if (hit.dist <= tol && (!best || hit.dist < best.dist)) best = { pipe, dist: hit.dist };
  }
  return best;
}

export function fixtureOutline(fixture) {
  const x = Number(fixture.x);
  const z = Number(fixture.z);
  const s = fixture.kind === "tank" ? 0.34 : fixture.kind === "shower" || fixture.kind === "hwu" ? 0.24 : 0.16;
  return [
    [x - s, z - s],
    [x + s, z - s],
    [x + s, z + s],
    [x - s, z + s],
  ];
}

export function fixtureMark(kind) {
  return FIXTURE[kind]?.mark || "SK";
}

export function cloneFixtures(list) {
  return (list || []).map((f) => ({ ...f }));
}

export function clonePipes(list) {
  return (list || []).map((p) => ({ ...p, a: [...p.a], b: [...p.b], type: pipeType(p) }));
}
