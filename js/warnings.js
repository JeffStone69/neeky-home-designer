// Fit warnings for the plan on screen. Derived, not saved.
//
// Stock is STOCK_LENGTHS. A framing member or a cut-list member longer than
// the longest of those is flagged. Studs, plates, rafters and battens are
// still joined by the cut list. Bearers and stumps are framing only.
//
// The low eave is the lowest corner of the roof plane the 3D view draws.
// It counts as low headroom when it is under the door height already on the
// plan. The walls stay at WALL_HEIGHT, so the room is not given a second
// ceiling limit. An eave below the floor is the roof missing the building.
//
// The roof is the outside-face bounding box. When the walls close and that
// box is larger than the gross floor area, the roof does not follow them.
// An open wall run has no floor to compare, so it is left alone.

import { DOOR_H } from "./constants.js";
import { framingMembers } from "./framing.js";
import { dimensionBox, grossFloorArea, outerRing } from "./geom.js";
import { STOCK_LENGTHS } from "./materials.js";
import { formatNum } from "./power.js";
import { roofModel } from "./roof.js";

export const STOCK_MAX = Math.max(...STOCK_LENGTHS);
const AREA_SLACK = 0.01;

const JOINED = new Set(["stud", "plate", "rafter", "batten"]);
const ORDER = ["plate", "stud", "rafter", "batten", "bearer", "stump"];
const PLURAL = {
  plate: "plates",
  stud: "studs",
  rafter: "rafters",
  batten: "battens",
  bearer: "bearers",
  stump: "stumps",
};

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function add(groups, kind, length, count = 1) {
  if (!(count > 0) || !(length > STOCK_MAX + 1e-9)) return;
  const sized = roundMm(length);
  const key = `${kind}|${sized.toFixed(3)}`;
  const group = groups.get(key) || { kind, length: sized, count: 0 };
  group.count += count;
  groups.set(key, group);
}

function stockLine(kind, length, count) {
  const join = JOINED.has(kind) ? ` The cut list joins ${count === 1 ? "it" : "them"}.` : "";
  const sized = `${formatNum(length)} m is longer than ${formatNum(STOCK_MAX)} m stock.`;
  if (count === 1) {
    const label = kind.charAt(0).toUpperCase() + kind.slice(1);
    return `${label} ${sized}${join}`;
  }
  return `${count} ${PLURAL[kind]} of ${formatNum(length)} m are longer than ${formatNum(STOCK_MAX)} m stock.${join}`;
}

function lowestEave(model) {
  let low = Infinity;
  for (const [x, z] of model.outline) low = Math.min(low, model.height(x, z));
  return low;
}

export function fitWarnings(plan) {
  const frame = framingMembers(plan);
  const groups = new Map();
  for (const plate of frame.plates) add(groups, "plate", plate.length);
  for (const stud of frame.studs) add(groups, "stud", stud.height);
  const model = roofModel(plan?.walls, plan?.roof);
  if (model) {
    add(groups, "rafter", model.rafterLength, model.rafterCount);
    add(groups, "batten", model.battenLength, model.battenCount);
  }
  for (const bearer of frame.bearers) {
    add(groups, "bearer", Math.hypot(bearer.b[0] - bearer.a[0], bearer.b[1] - bearer.a[1]));
  }
  for (const stump of frame.stumps) add(groups, "stump", stump.height);

  const warnings = [...groups.values()]
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.length - a.length)
    .map((group) => ({ kind: "stock", text: stockLine(group.kind, group.length, group.count) }));

  if (!model) return warnings;
  const low = lowestEave(model);
  if (low < -1e-9) {
    warnings.push({ kind: "roof", text: `The low eave is ${formatNum(low)} m, below the floor.` });
  } else if (low < DOOR_H - 1e-9) {
    warnings.push({
      kind: "headroom",
      text: `The low eave is ${formatNum(low)} m, under the ${formatNum(DOOR_H)} m door.`,
    });
  }

  const walls = plan?.walls || [];
  if (outerRing(walls)) {
    const box = dimensionBox(walls, "outside");
    const floor = grossFloorArea(walls);
    if (box && floor > 0 && box.w * box.h > floor + AREA_SLACK) {
      warnings.push({
        kind: "roof",
        text: `The roof does not follow the walls. It covers the ${formatNum(box.w)} m × ${formatNum(box.h)} m bounding box, and the walls enclose ${formatNum(floor)} m².`,
      });
    }
  }
  return warnings;
}
