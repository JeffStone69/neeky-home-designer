// Plan-view isolation. The saved plan stays whole; this only decides what the
// current plane draws and what a click can hit. Schema 7 has one floor, so the
// planes are All, Subfloor, Main, and Roof.

export const PLANES = ["all", "subfloor", "main", "roof"];

export const PLANE_INFO = {
  all: { label: "All", hint: "All planes" },
  subfloor: { label: "Subfloor", hint: "Subfloor / Basement" },
  main: { label: "Main", hint: "Main / Floor" },
  roof: { label: "Roof", hint: "Roof" },
};

const KIND_PLANE = {
  stump: "subfloor",
  basement: "subfloor",
  ground: "subfloor",
  wall: "main",
  opening: "main",
  room: "main",
  furniture: "main",
  deck: "main",
  floor: "main",
  steps: "main",
  equipment: "main",
  fitting: "main",
  cable: "main",
  fixture: "main",
  pipe: "main",
  mep: "main",
  duct: "main",
  insulation: "main",
  barrier: "main",
  roof: "roof",
};

const FRAME_PLANE = {
  bearers: "subfloor",
  studs: "main",
  plates: "main",
  rafters: "roof",
};

const ALWAYS = new Set(["grid", "north", "dims", "sun"]);

export function normalizePlane(value) {
  return PLANES.includes(value) ? value : "all";
}

export function availablePlanes() {
  return PLANES.map((id) => ({ id, ...PLANE_INFO[id] }));
}

export function onPlane(plane, kind) {
  const active = normalizePlane(plane);
  if (ALWAYS.has(kind)) return true;
  if (kind === "shadow") return active === "all";
  if (active === "all") return true;
  return KIND_PLANE[kind] === active;
}

export function framingPartOnPlane(plane, part) {
  const active = normalizePlane(plane);
  if (active === "all") return true;
  return FRAME_PLANE[part] === active;
}

export function toolPlane(tool) {
  if (tool === "stumps" || tool === "ground") return "subfloor";
  if (tool === "select" || tool === "delete") return null;
  return "main";
}

export function selectionOnPlane(plane, selection) {
  if (!selection) return true;
  const kind = selection.kind === "handle" ? "wall" : selection.kind;
  return onPlane(plane, kind);
}
