// HVAC and wet-area ventilation counts. The pieces themselves are furniture
// so they already sit on the plan and in 3D. This file only counts them.

import { wrapWords } from "./power.js";

export const HVAC_TYPES = ["split", "condenser", "ducted", "exhaust"];

export const HVAC = {
  split: { label: "Split-system indoor" },
  condenser: { label: "Split-system outdoor" },
  ducted: { label: "Ducted indoor" },
  exhaust: { label: "Exhaust fan" },
};

export const HVAC_NOTE =
  "Planning estimate only. HVAC and exhaust quantities must be confirmed by a licensed electrician or mechanical contractor.";

export function hvacCounts(furniture) {
  const counts = { split: 0, condenser: 0, ducted: 0, exhaust: 0 };
  for (const piece of furniture || []) {
    if (piece?.hidden) continue;
    if (counts[piece?.type] != null) counts[piece.type] += 1;
  }
  return counts;
}

export function hvacActive(furniture) {
  const counts = hvacCounts(furniture);
  return HVAC_TYPES.some((type) => counts[type] > 0);
}

export function hvacOrderLines(plan) {
  if (!hvacActive(plan?.furniture)) return [];
  const counts = hvacCounts(plan.furniture);
  return [
    "HVAC",
    ...HVAC_TYPES.map((type) => `${HVAC[type].label} ${counts[type]}`),
    ...wrapWords(HVAC_NOTE, 40),
  ];
}

export function hvacScheduleLines(plan) {
  return hvacOrderLines(plan).filter((line) => line === "HVAC" || HVAC_TYPES.some((type) => line.startsWith(HVAC[type].label)));
}
