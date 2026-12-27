import {
  APP,
  DIM_MODES,
  SCHEMA_VERSION,
  STUMP_HEIGHT,
  STUMP_SIZE,
  WALL_HEIGHT,
  WALL_THICK,
} from "./constants.js";
import { FURN } from "./furniture.js";
import { uid } from "./geom.js";
import { cloneInsulation } from "./insulation.js";
import { cloneMaterials, defaultMaterials } from "./materials.js";
import { normalizeCover } from "./finish.js";
import { normalizeFloor } from "./elements.js";
import { normalizeColour, readWallPaint, writeWallPaint } from "./paint.js";
import { EQUIP_KINDS, MOUNTS, cleanEquipment, clonePower, defaultPower } from "./power.js";
import { CABLE_TYPES, FITTING_KINDS, cableType } from "./electrical.js";
import { DUCT_KINDS, NODE_KINDS, cloneMep } from "./mep.js";
import { FIXTURE_KINDS, PIPE_TYPES, pipeType } from "./plumbing.js";
import { ROOF_HIGHS, ROOF_SHAPES, cloneRoof, defaultRoof } from "./roof.js";
import {
  BASEMENT_EXTENDS,
  BASEMENT_RAMPS,
  cloneBasement,
} from "./basement.js";
import { cloneBunker } from "./bunker.js";
import {
  OVERLAY_IMAGE_MAX,
  SECTION_ELEV_MAX,
  SECTION_LIMIT,
  SITE_FALLS,
  SITE_FEATURE_KINDS,
  SITE_FEATURE_LIMIT,
  SITE_FOUNDATIONS,
  SITE_GRADE_MAX,
  cloneSite,
  normalizeGeo,
  normalizeOverlay,
} from "./site.js";
import { TERRAIN_H_MAX, TERRAIN_H_MIN, TERRAIN_MAX_CELLS, normalizeTerrain, normalizeWater } from "./terrain.js";
import { canonicalTime, cloneSun, defaultSun, sunDateOk } from "./sun.js";

export class PlanError extends Error {
  constructor(message) {
    super(Array.isArray(message) ? message.join(" ") : message);
    this.name = "PlanError";
  }
}

function finitePair(p) {
  if (!Array.isArray(p) || p.length < 2) return null;
  const x = Number(p[0]);
  const z = Number(p[1]);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return [x, z];
}

function finiteNum(v, fallback = null) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function migratePlan(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new PlanError("The file is not a plan object.");
  }
  let version = data.version == null ? 1 : data.version;
  if (typeof version !== "number" || !Number.isInteger(version)) {
    throw new PlanError("Plan version is not a whole number this app understands.");
  }
  if (version > SCHEMA_VERSION) {
    throw new PlanError(
      `This plan uses schema ${version}. Neeky ${SCHEMA_VERSION} can open plans up to schema ${SCHEMA_VERSION}.`,
    );
  }
  if (version < 1) throw new PlanError(`Plan schema ${version} is not a Neeky plan.`);
  let cur = { ...data, version };
  while (cur.version < SCHEMA_VERSION) {
    if (cur.version === 1) cur = migrateV1(cur);
    else if (cur.version === 2) cur = migrateV2(cur);
    else if (cur.version === 3) cur = migrateV3(cur);
    else if (cur.version === 4) cur = migrateV4(cur);
    else if (cur.version === 5) cur = migrateV5(cur);
    else if (cur.version === 6) cur = migrateV6(cur);
    else throw new PlanError(`No migration from schema ${cur.version}.`);
  }
  return cur;
}

function migrateV1(data) {
  return {
    ...data,
    version: 2,
    title: typeof data.title === "string" ? data.title : "",
    dimMode: DIM_MODES.includes(data.dimMode) ? data.dimMode : "centreline",
    decks: Array.isArray(data.decks) ? data.decks : [],
    steps: Array.isArray(data.steps) ? data.steps : [],
    stumps: Array.isArray(data.stumps) ? data.stumps : [],
  };
}

function migrateV2(data) {
  const power = data.power && typeof data.power === "object" && !Array.isArray(data.power) ? data.power : defaultPower();
  return {
    ...data,
    version: 3,
    power,
    equipment: Array.isArray(data.equipment) ? data.equipment : [],
  };
}

function migrateV3(data) {
  const materials =
    data.materials && typeof data.materials === "object" && !Array.isArray(data.materials)
      ? data.materials
      : defaultMaterials();
  return {
    ...data,
    version: 4,
    materials,
  };
}

function migrateV4(data) {
  const roof = data.roof && typeof data.roof === "object" && !Array.isArray(data.roof) ? data.roof : defaultRoof();
  return {
    ...data,
    version: 5,
    roof,
  };
}

function migrateV5(data) {
  const electrical =
    data.electrical && typeof data.electrical === "object" && !Array.isArray(data.electrical)
      ? data.electrical
      : { fittings: [], cables: [] };
  return {
    ...data,
    version: 6,
    electrical,
  };
}

function migrateV6(data) {
  const sun = data.sun && typeof data.sun === "object" && !Array.isArray(data.sun) ? data.sun : defaultSun();
  return {
    ...data,
    version: 7,
    sun,
  };
}

export function validatePlan(data) {
  const errors = [];
  if (!data || typeof data !== "object") return ["The file is not a plan object."];
  if (data.app !== APP) errors.push("Not a Neeky plan file.");
  if (data.version !== SCHEMA_VERSION) errors.push(`Expected schema ${SCHEMA_VERSION}.`);
  if (data.dimMode != null && !DIM_MODES.includes(data.dimMode)) {
    errors.push("Dimension mode must be outside, inside, or centreline.");
  }
  const walls = data.walls;
  if (walls != null && !Array.isArray(walls)) errors.push("Walls must be a list.");
  (Array.isArray(walls) ? walls : []).forEach((w, i) => {
    if (!w || !finitePair(w.a) || !finitePair(w.b)) {
      errors.push(`Wall ${i + 1} has a coordinate that is not a finite number.`);
      return;
    }
    for (const face of ["inside", "outside"]) {
      const paint = w[face];
      if (paint == null) continue;
      if (typeof paint !== "object" || Array.isArray(paint)) {
        errors.push(`Wall ${i + 1} ${face} paint must be an object.`);
        continue;
      }
      if (paint.colour != null && paint.colour !== "" && !normalizeColour(paint.colour)) {
        errors.push(`Wall ${i + 1} ${face} paint colour must be a hex colour.`);
      }
      if (paint.coats != null && !Number.isFinite(Number(paint.coats))) {
        errors.push(`Wall ${i + 1} ${face} paint coats is not a finite number.`);
      }
    }
  });
  const wallCount = Array.isArray(walls) ? walls.length : 0;
  (Array.isArray(data.openings) ? data.openings : []).forEach((o, i) => {
    if (!o || typeof o !== "object") {
      errors.push(`Opening ${i + 1} is not an object.`);
      return;
    }
    const idx = Number(o.wallIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= wallCount) {
      errors.push(`Opening ${i + 1} does not sit on a wall.`);
    }
    for (const key of ["t", "width", "height"]) {
      if (!Number.isFinite(Number(o[key]))) errors.push(`Opening ${i + 1} has a ${key} that is not a finite number.`);
    }
    if (o.sill != null && !Number.isFinite(Number(o.sill))) errors.push(`Opening ${i + 1} has a sill that is not a finite number.`);
    if (o.type != null && o.type !== "door" && o.type !== "window") errors.push(`Opening ${i + 1} is not a door or a window.`);
  });
  (Array.isArray(data.rooms) ? data.rooms : []).forEach((r, i) => {
    if (!r || !finitePair(r.labelAt)) errors.push(`Room label ${i + 1} has a coordinate that is not a finite number.`);
    if (r?.cover != null && !normalizeCover(r.cover)) {
      errors.push(`Room label ${i + 1} covering must be tiles, timber, carpet, concrete, slate, or subfloor.`);
    }
  });
  (Array.isArray(data.furniture) ? data.furniture : []).forEach((f, i) => {
    if (!f || typeof f !== "object") {
      errors.push(`Furniture ${i + 1} is not an object.`);
      return;
    }
    if (!Number.isFinite(Number(f.x)) || !Number.isFinite(Number(f.z))) {
      errors.push(`Furniture ${i + 1} has a coordinate that is not a finite number.`);
    }
    for (const key of ["rot", "w", "d", "h"]) {
      if (f[key] != null && !Number.isFinite(Number(f[key]))) {
        errors.push(`Furniture ${i + 1} has a ${key} that is not a finite number.`);
      }
    }
  });
  (Array.isArray(data.pins) ? data.pins : []).forEach((p, i) => {
    if (!finitePair(p)) errors.push(`Pin ${i + 1} has a coordinate that is not a finite number.`);
  });
  (Array.isArray(data.decks) ? data.decks : []).forEach((d, i) => {
    if (!d || ["x", "z", "w", "d"].some((k) => !Number.isFinite(Number(d[k])))) {
      errors.push(`Deck ${i + 1} has a size or position that is not a finite number.`);
    } else if (d.kind != null && d.kind !== "deck" && d.kind !== "veranda") {
      errors.push(`Deck ${i + 1} must be a deck or a veranda.`);
    }
    if (d?.rot != null && !Number.isFinite(Number(d.rot))) {
      errors.push(`Deck ${i + 1} has a rotation that is not a finite number.`);
    }
  });
  (Array.isArray(data.floors) ? data.floors : []).forEach((f, i) => {
    if (!f || ["x", "z", "w", "d"].some((k) => !Number.isFinite(Number(f[k])))) {
      errors.push(`Floor ${i + 1} has a size or position that is not a finite number.`);
    }
    if (f?.rot != null && !Number.isFinite(Number(f.rot))) {
      errors.push(`Floor ${i + 1} has a rotation that is not a finite number.`);
    }
    if (f?.thickness != null && !Number.isFinite(Number(f.thickness))) {
      errors.push(`Floor ${i + 1} has a thickness that is not a finite number.`);
    }
    if (f?.elevation != null && !Number.isFinite(Number(f.elevation))) {
      errors.push(`Floor ${i + 1} has an elevation that is not a finite number.`);
    }
    if (f?.cover != null && !normalizeCover(f.cover)) {
      errors.push(`Floor ${i + 1} covering must be tiles, timber, carpet, concrete, slate, or subfloor.`);
    }
  });
  (Array.isArray(data.steps) ? data.steps : []).forEach((s, i) => {
    if (!s || !Number.isFinite(Number(s.x)) || !Number.isFinite(Number(s.z))) {
      errors.push(`Steps ${i + 1} have a coordinate that is not a finite number.`);
      return;
    }
    const count = Number(s.count);
    if (!Number.isInteger(count) || count < 1 || count > 24) errors.push(`Steps ${i + 1} need a riser count from 1 to 24.`);
    for (const key of ["width", "rise", "going", "rot"]) {
      if (s[key] != null && !Number.isFinite(Number(s[key]))) errors.push(`Steps ${i + 1} have a ${key} that is not a finite number.`);
    }
  });
  (Array.isArray(data.stumps) ? data.stumps : []).forEach((s, i) => {
    if (!s || !Number.isFinite(Number(s.x)) || !Number.isFinite(Number(s.z))) {
      errors.push(`Stump ${i + 1} has a coordinate that is not a finite number.`);
    }
  });
  if (data.power != null && (typeof data.power !== "object" || Array.isArray(data.power))) {
    errors.push("Power settings must be an object.");
  } else if (data.power) {
    for (const key of ["dailyKwh", "peakSunHours", "lowSunHours", "autonomyDays", "losses", "panelW", "panelArea", "availableArea", "dod", "evKw", "evHours"]) {
      if (data.power[key] != null && !Number.isFinite(Number(data.power[key]))) {
        errors.push(`Power ${key} is not a finite number.`);
      }
    }
    if (data.power.source != null && data.power.source !== "typed" && data.power.source !== "appliances") {
      errors.push("Power source must be typed or appliances.");
    }
    if (data.power.sunBasis != null && data.power.sunBasis !== "low" && data.power.sunBasis !== "annual") {
      errors.push("Power sun basis must be lowest-sun month or annual average.");
    }
    if (data.power.hourlyKw != null && !Array.isArray(data.power.hourlyKw)) errors.push("Hourly load must be a list.");
    (Array.isArray(data.power.hourlyKw) ? data.power.hourlyKw : []).forEach((v, i) => {
      if (!Number.isFinite(Number(v))) errors.push(`Hour ${i} load is not a finite number.`);
    });
    if (data.power.appliances != null && !Array.isArray(data.power.appliances)) errors.push("Appliances must be a list.");
    (Array.isArray(data.power.appliances) ? data.power.appliances : []).forEach((a, i) => {
      if (!a || typeof a !== "object") {
        errors.push(`Appliance ${i + 1} is not an object.`);
        return;
      }
      if (a.watts != null && !Number.isFinite(Number(a.watts))) errors.push(`Appliance ${i + 1} has watts that are not a finite number.`);
      if (a.hours != null && !Number.isFinite(Number(a.hours))) errors.push(`Appliance ${i + 1} has hours that are not a finite number.`);
      if (a.start != null && a.start !== "") {
        const start = Number(a.start);
        if (!Number.isFinite(start) || start < 0 || start > 23) {
          errors.push(`Appliance ${i + 1} start hour must be from 0 to 23.`);
        }
      }
    });
  }
  if (data.materials != null && (typeof data.materials !== "object" || Array.isArray(data.materials))) {
    errors.push("Materials settings must be an object.");
  } else if (data.materials && data.materials.wastage != null && !Number.isFinite(Number(data.materials.wastage))) {
    errors.push("Materials wastage is not a finite number.");
  }
  if (data.insulation != null && (typeof data.insulation !== "object" || Array.isArray(data.insulation))) {
    errors.push("Insulation settings must be an object.");
  } else if (data.insulation) {
    if (data.insulation.type != null && typeof data.insulation.type !== "string") {
      errors.push("Insulation type must be text.");
    }
    if (data.insulation.rValue != null && !Number.isFinite(Number(data.insulation.rValue))) {
      errors.push("Insulation R-value is not a finite number.");
    }
  }
  if (data.roof != null && (typeof data.roof !== "object" || Array.isArray(data.roof))) {
    errors.push("Roof settings must be an object.");
  } else if (data.roof) {
    if (data.roof.shape != null && !ROOF_SHAPES.includes(data.roof.shape)) {
      errors.push("Roof shape must be a skillion or a gable.");
    }
    if (data.roof.high != null && !ROOF_HIGHS.includes(data.roof.high)) {
      errors.push("Roof high side must be north, south, east, or west.");
    }
    for (const key of ["pitch", "eave", "gable", "rainfall"]) {
      if (data.roof[key] != null && !Number.isFinite(Number(data.roof[key]))) {
        errors.push(`Roof ${key} is not a finite number.`);
      }
    }
  }
  if (data.electrical != null && (typeof data.electrical !== "object" || Array.isArray(data.electrical))) {
    errors.push("Electrical settings must be an object.");
  } else if (data.electrical) {
    if (data.electrical.fittings != null && !Array.isArray(data.electrical.fittings)) errors.push("Fittings must be a list.");
    if (data.electrical.cables != null && !Array.isArray(data.electrical.cables)) errors.push("Cables must be a list.");
    (Array.isArray(data.electrical.fittings) ? data.electrical.fittings : []).forEach((f, i) => {
      if (!f || typeof f !== "object") {
        errors.push(`Fitting ${i + 1} is not an object.`);
        return;
      }
      if (!FITTING_KINDS.includes(f.kind)) {
        errors.push(`Fitting ${i + 1} must be a power point, light, switch, switchboard, data point, smoke alarm, or EV point.`);
      }
      if (!Number.isFinite(Number(f.x)) || !Number.isFinite(Number(f.z))) {
        errors.push(`Fitting ${i + 1} has a coordinate that is not a finite number.`);
      }
      if (f.mountH != null && !Number.isFinite(Number(f.mountH))) {
        errors.push(`Fitting ${i + 1} has a mounting height that is not a finite number.`);
      }
    });
    (Array.isArray(data.electrical.cables) ? data.electrical.cables : []).forEach((c, i) => {
      if (!c || !finitePair(c.a) || !finitePair(c.b)) {
        errors.push(`Cable ${i + 1} has a coordinate that is not a finite number.`);
        return;
      }
      if (c.type != null && !CABLE_TYPES.includes(c.type)) {
        errors.push(`Cable ${i + 1} must be power, lighting, data, or submain.`);
      }
    });
  }
  if (data.plumbing != null && (typeof data.plumbing !== "object" || Array.isArray(data.plumbing))) {
    errors.push("Plumbing must be an object.");
  } else if (data.plumbing) {
    if (data.plumbing.fixtures != null && !Array.isArray(data.plumbing.fixtures)) errors.push("Fixtures must be a list.");
    if (data.plumbing.pipes != null && !Array.isArray(data.plumbing.pipes)) errors.push("Pipes must be a list.");
    (Array.isArray(data.plumbing.fixtures) ? data.plumbing.fixtures : []).forEach((f, i) => {
      if (!f || typeof f !== "object") {
        errors.push(`Fixture ${i + 1} is not an object.`);
        return;
      }
      if (!FIXTURE_KINDS.includes(f.kind)) {
        errors.push(`Fixture ${i + 1} must be a sink, basin, shower, WC, laundry tub, hot-water unit, or tank.`);
      }
      if (!Number.isFinite(Number(f.x)) || !Number.isFinite(Number(f.z))) {
        errors.push(`Fixture ${i + 1} has a coordinate that is not a finite number.`);
      }
    });
    (Array.isArray(data.plumbing.pipes) ? data.plumbing.pipes : []).forEach((p, i) => {
      if (!p || !finitePair(p.a) || !finitePair(p.b)) {
        errors.push(`Pipe ${i + 1} has a coordinate that is not a finite number.`);
        return;
      }
      if (p.type != null && !PIPE_TYPES.includes(p.type)) {
        errors.push(`Pipe ${i + 1} must be cold, hot, waste, or stormwater.`);
      }
    });
  }
  if (data.mep != null && (typeof data.mep !== "object" || Array.isArray(data.mep))) {
    errors.push("MEP settings must be an object.");
  } else if (data.mep) {
    if (data.mep.wetWalls != null && !Array.isArray(data.mep.wetWalls)) errors.push("Wet walls must be a list.");
    if (data.mep.ducts != null && !Array.isArray(data.mep.ducts)) errors.push("Ducts must be a list.");
    if (data.mep.nodes != null && !Array.isArray(data.mep.nodes)) errors.push("MEP nodes must be a list.");
    (Array.isArray(data.mep.wetWalls) ? data.mep.wetWalls : []).forEach((wall, i) => {
      if (!wall || !finitePair(wall.a) || !finitePair(wall.b)) {
        errors.push(`Wet wall ${i + 1} has a coordinate that is not a finite number.`);
      }
    });
    (Array.isArray(data.mep.ducts) ? data.mep.ducts : []).forEach((duct, i) => {
      if (!duct || !finitePair(duct.a) || !finitePair(duct.b)) {
        errors.push(`Duct ${i + 1} has a coordinate that is not a finite number.`);
        return;
      }
      if (duct.kind != null && !DUCT_KINDS.includes(duct.kind)) {
        errors.push(`Duct ${i + 1} must be supply, return, exhaust, or refrigerant.`);
      }
      if (duct.size != null && !Number.isFinite(Number(duct.size))) {
        errors.push(`Duct ${i + 1} has a size that is not a finite number.`);
      }
    });
    (Array.isArray(data.mep.nodes) ? data.mep.nodes : []).forEach((node, i) => {
      if (!node || typeof node !== "object") {
        errors.push(`MEP node ${i + 1} is not an object.`);
        return;
      }
      if (!NODE_KINDS.includes(node.kind)) errors.push(`MEP node ${i + 1} is not a known headend or outlet.`);
      if (!Number.isFinite(Number(node.x)) || !Number.isFinite(Number(node.z))) {
        errors.push(`MEP node ${i + 1} has a coordinate that is not a finite number.`);
      }
    });
  }
  if (data.sun != null && (typeof data.sun !== "object" || Array.isArray(data.sun))) {
    errors.push("Sun settings must be an object.");
  } else if (data.sun) {
    if (data.sun.date != null && !sunDateOk(data.sun.date)) errors.push("Sun date must be YYYY-MM-DD.");
    if (data.sun.time != null && !canonicalTime(data.sun.time)) errors.push("Sun time must be HH:MM.");
    for (const key of ["lat", "lon", "tz"]) {
      if (data.sun[key] != null && !Number.isFinite(Number(data.sun[key]))) {
        errors.push(`Sun ${key} is not a finite number.`);
      }
    }
  }
  if (data.site != null && (typeof data.site !== "object" || Array.isArray(data.site))) {
    errors.push("Site must be an object.");
  } else if (data.site) {
    if (data.site.grade != null) {
      const grade = Number(data.site.grade);
      if (!Number.isFinite(grade) || grade < 0 || grade > SITE_GRADE_MAX) {
        errors.push(`Site grade must be from 0 to ${SITE_GRADE_MAX} degrees.`);
      }
    }
    if (data.site.fall != null && !SITE_FALLS.includes(data.site.fall)) {
      errors.push("Site fall must be north, south, east, or west.");
    }
    if (data.site.access != null && !SITE_FALLS.includes(data.site.access)) {
      errors.push("Site access must be north, south, east, or west.");
    }
    if (data.site.foundation != null && !SITE_FOUNDATIONS.includes(data.site.foundation)) {
      errors.push("Site foundation must be stumps, piers, a slab, or skids.");
    }
    if (data.site.clearance != null) {
      const clearance = Number(data.site.clearance);
      if (!Number.isFinite(clearance) || clearance < 0 || clearance > 3) {
        errors.push("Site clearance must be from 0 to 3 m.");
      }
    }
    if (data.site.sections != null && !Array.isArray(data.site.sections)) {
      errors.push("Site sections must be a list.");
    }
    (Array.isArray(data.site.sections) ? data.site.sections : []).forEach((section, i) => {
      if (!section || typeof section !== "object" || Array.isArray(section)) {
        errors.push(`Site section ${i + 1} is not an object.`);
        return;
      }
      for (const key of ["x", "z", "w", "d"]) {
        if (!Number.isFinite(Number(section[key]))) {
          errors.push(`Site section ${i + 1} has a ${key} that is not a finite number.`);
        }
      }
      if (section.elevation != null) {
        const elevation = Number(section.elevation);
        if (!Number.isFinite(elevation) || elevation < -SECTION_ELEV_MAX || elevation > SECTION_ELEV_MAX) {
          errors.push(`Site section ${i + 1} elevation must be from -${SECTION_ELEV_MAX} to ${SECTION_ELEV_MAX} m.`);
        }
      }
      if (section.grade != null) {
        const grade = Number(section.grade);
        if (!Number.isFinite(grade) || grade < 0 || grade > SITE_GRADE_MAX) {
          errors.push(`Site section ${i + 1} grade must be from 0 to ${SITE_GRADE_MAX} degrees.`);
        }
      }
      if (section.fall != null && !SITE_FALLS.includes(section.fall)) {
        errors.push(`Site section ${i + 1} fall must be north, south, east, or west.`);
      }
    });
    if (Array.isArray(data.site.sections) && data.site.sections.length > SECTION_LIMIT) {
      errors.push(`Site sections must be ${SECTION_LIMIT} or fewer.`);
    }
    if (data.site.terrain != null) {
      if (typeof data.site.terrain !== "object" || Array.isArray(data.site.terrain)) {
        errors.push("Site terrain must be an object.");
      } else if (!normalizeTerrain(data.site.terrain)) {
        errors.push(
          `Site terrain must be a height grid of at most ${TERRAIN_MAX_CELLS} cells, with heights from ${TERRAIN_H_MIN} to ${TERRAIN_H_MAX} m.`,
        );
      }
    }
    if (data.site.water != null && normalizeWater(data.site.water) == null) {
      errors.push(`Site water must be a height from ${TERRAIN_H_MIN} to ${TERRAIN_H_MAX} m.`);
    }
    if (data.site.floorY != null) {
      const floorY = Number(data.site.floorY);
      if (!Number.isFinite(floorY) || floorY < -8 || floorY > 12) {
        errors.push("Site floor elevation must be from -8 to 12 m.");
      }
    }
    if (data.site.autoSeat != null && typeof data.site.autoSeat !== "boolean") {
      errors.push("Site auto-seat must be true or false.");
    }
    if (data.site.geo != null) {
      if (typeof data.site.geo !== "object" || Array.isArray(data.site.geo)) {
        errors.push("Site geo must be an object.");
      } else if (!normalizeGeo(data.site.geo)) {
        errors.push("Site geo must include a finite latitude and longitude.");
      }
    }
    if (data.site.features != null && !Array.isArray(data.site.features)) {
      errors.push("Site features must be a list.");
    }
    (Array.isArray(data.site.features) ? data.site.features : []).forEach((feature, i) => {
      if (!feature || typeof feature !== "object" || Array.isArray(feature)) {
        errors.push(`Site feature ${i + 1} is not an object.`);
        return;
      }
      if (!SITE_FEATURE_KINDS.includes(feature.kind)) {
        errors.push(`Site feature ${i + 1} must be a boundary or a road.`);
      }
      if (!Array.isArray(feature.pts) || feature.pts.length < 2) {
        errors.push(`Site feature ${i + 1} needs at least two points.`);
      }
    });
    if (Array.isArray(data.site.features) && data.site.features.length > SITE_FEATURE_LIMIT) {
      errors.push(`Site features must be ${SITE_FEATURE_LIMIT} or fewer.`);
    }
    if (data.site.overlay != null) {
      if (typeof data.site.overlay !== "object" || Array.isArray(data.site.overlay)) {
        errors.push("Site overlay must be an object.");
      } else if (!normalizeOverlay(data.site.overlay)) {
        errors.push(`Site overlay must be a JPEG or PNG data URL of at most ${OVERLAY_IMAGE_MAX} characters, with a finite rectangle.`);
      }
    }
  }
  if (data.bunker != null && (typeof data.bunker !== "object" || Array.isArray(data.bunker))) {
    errors.push("Bunker must be an object.");
  }
  if (data.basement != null && (typeof data.basement !== "object" || Array.isArray(data.basement))) {
    errors.push("Basement must be an object.");
  } else if (data.basement) {
    const size = (key, label) => {
      if (data.basement[key] == null) return;
      const n = Number(data.basement[key]);
      if (!Number.isFinite(n) || n < 1 || n > 40) errors.push(`Basement ${label} must be from 1 to 40 m.`);
    };
    size("w", "width");
    size("d", "depth");
    for (const key of ["x", "z"]) {
      if (data.basement[key] == null) continue;
      const n = Number(data.basement[key]);
      if (!Number.isFinite(n) || n < -500 || n > 500) errors.push(`Basement ${key} must be from -500 to 500 m.`);
    }
    if (data.basement.height != null) {
      const height = Number(data.basement.height);
      if (!Number.isFinite(height) || height < 2 || height > 4) {
        errors.push("Basement height must be from 2 to 4 m.");
      }
    }
    if (data.basement.extend != null && !BASEMENT_EXTENDS.includes(data.basement.extend)) {
      errors.push("Basement extend must be none, north, south, east, or west.");
    }
    if (data.basement.ramp != null && !BASEMENT_RAMPS.includes(data.basement.ramp)) {
      errors.push("Basement ramp must be north, south, east, or west.");
    }
    if (data.basement.rampWidth != null) {
      const rampWidth = Number(data.basement.rampWidth);
      if (!Number.isFinite(rampWidth) || rampWidth < 2.4 || rampWidth > 6) {
        errors.push("Basement ramp width must be from 2.4 to 6 m.");
      }
    }
    if (data.basement.bays != null) {
      const bays = Number(data.basement.bays);
      if (!Number.isInteger(bays) || bays < 0 || bays > 8) {
        errors.push("Basement bays must be a whole number from 0 to 8.");
      }
    }
    for (const key of ["stairX", "stairZ", "stairRot"]) {
      if (data.basement[key] != null && !Number.isFinite(Number(data.basement[key]))) {
        errors.push(`Basement ${key} is not a finite number.`);
      }
    }
    if (data.basement.stairWidth != null) {
      const stairWidth = Number(data.basement.stairWidth);
      if (!Number.isFinite(stairWidth) || stairWidth < 0.7 || stairWidth > 1.5) {
        errors.push("Basement stair width must be from 0.7 to 1.5 m.");
      }
    }
  }
  if (data.equipment != null && !Array.isArray(data.equipment)) errors.push("Equipment must be a list.");
  (Array.isArray(data.equipment) ? data.equipment : []).forEach((e, i) => {
    if (!e || typeof e !== "object") {
      errors.push(`Equipment ${i + 1} is not an object.`);
      return;
    }
    if (!EQUIP_KINDS.includes(e.kind)) errors.push(`Equipment ${i + 1} is not a power object this app understands.`);
    for (const key of ["x", "z", "w", "d"]) {
      if (!Number.isFinite(Number(e[key]))) errors.push(`Equipment ${i + 1} has a ${key} that is not a finite number.`);
    }
    if (e.tilt != null && !Number.isFinite(Number(e.tilt))) errors.push(`Equipment ${i + 1} has a tilt that is not a finite number.`);
    if (e.azimuth != null && !Number.isFinite(Number(e.azimuth))) errors.push(`Equipment ${i + 1} has an azimuth that is not a finite number.`);
    if (e.rot != null && !Number.isFinite(Number(e.rot))) errors.push(`Equipment ${i + 1} has a rotation that is not a finite number.`);
    if (e.mount != null && !MOUNTS.includes(e.mount)) errors.push(`Equipment ${i + 1} must sit on the ground, a deck, or a flat area.`);
  });
  if (data.walls != null && !Array.isArray(data.walls)) errors.push("Walls must be a list.");
  return errors;
}

function savedSite(raw) {
  const site = cloneSite(raw);
  if (site?.sections) site.sections = site.sections.map(({ id, ...section }) => section);
  return site;
}

function loadedSite(raw) {
  const site = cloneSite(raw);
  if (site?.sections) site.sections = site.sections.map((section) => ({ ...section, id: uid("pad") }));
  return site;
}

export function serializePlan(state) {
  const walls = (state.walls || []).map((w) => ({
    a: [w.a[0], w.a[1]],
    b: [w.b[0], w.b[1]],
    ...writeWallPaint(w),
  }));
  const openings = [];
  for (const o of state.openings || []) {
    const wallIndex = state.walls.findIndex((w) => w.id === o.wallId);
    if (wallIndex < 0) continue;
    openings.push({
      type: o.type === "window" ? "window" : "door",
      wallIndex,
      t: o.t,
      width: o.width,
      height: o.height,
      sill: o.sill ?? 0,
    });
  }
  return {
    app: APP,
    version: SCHEMA_VERSION,
    title: state.title || "",
    unit: "m",
    dimMode: DIM_MODES.includes(state.dimMode) ? state.dimMode : "centreline",
    wallHeight: WALL_HEIGHT,
    wallThickness: WALL_THICK,
    pins: (state.pins || []).map((p) => [p[0], p[1]]),
    walls,
    openings,
    rooms: (state.rooms || []).map((r) => {
      const row = { name: r.name, labelAt: [r.centroid[0], r.centroid[1]] };
      if (normalizeCover(r.cover)) row.cover = normalizeCover(r.cover);
      return row;
    }),
    furniture: (state.furniture || []).map((f) => ({
      type: f.type,
      x: f.x,
      z: f.z,
      rot: f.rot || 0,
      w: f.w,
      d: f.d,
      h: Number.isFinite(Number(f.h)) ? Number(f.h) : (FURN[f.type]?.h ?? 0.8),
      hidden: !!f.hidden,
      auto: !!f.auto,
      name: f.name || "",
      locked: !!f.locked,
    })),
    decks: (state.decks || []).map((d) => {
      const row = {
        kind: d.kind === "veranda" ? "veranda" : "deck",
        name: d.name || "",
        x: d.x,
        z: d.z,
        w: d.w,
        d: d.d,
      };
      if (Number(d.rot)) row.rot = Number(d.rot);
      return row;
    }),
    ...( (state.floors || []).length
      ? {
          floors: (state.floors || []).map((f) => {
            const n = normalizeFloor(f);
            const row = {
              name: n.name || "Floor",
              x: n.x,
              z: n.z,
              w: n.w,
              d: n.d,
              thickness: n.thickness,
              elevation: n.elevation,
              cover: n.cover,
            };
            if (n.rot) row.rot = n.rot;
            return row;
          }),
        }
      : {}),
    steps: (state.steps || []).map((s) => ({
      x: s.x,
      z: s.z,
      rot: s.rot || 0,
      width: s.width,
      count: s.count,
      rise: s.rise,
      going: s.going,
    })),
    stumps: (state.stumps || []).map((s) => ({
      x: s.x,
      z: s.z,
      size: s.size ?? STUMP_SIZE,
      height: s.height ?? STUMP_HEIGHT,
    })),
    power: clonePower(state.power),
    materials: cloneMaterials(state.materials),
    insulation: cloneInsulation(state.insulation),
    roof: cloneRoof(state.roof),
    sun: cloneSun(state.sun),
    ...(state.site ? { site: savedSite(state.site) } : {}),
    ...(state.basement ? { basement: cloneBasement(state.basement) } : {}),
    ...(state.bunker ? { bunker: cloneBunker(state.bunker) } : {}),
    electrical: {
      fittings: (state.fittings || []).map((f) => {
        const row = {
          kind: FITTING_KINDS.includes(f.kind) ? f.kind : "point",
          x: f.x,
          z: f.z,
        };
        if (Number.isFinite(Number(f.mountH))) row.mountH = Number(f.mountH);
        return row;
      }),
      cables: (state.cables || []).map((c) => {
        const row = { a: [c.a[0], c.a[1]], b: [c.b[0], c.b[1]] };
        const type = cableType(c);
        if (type !== "power") row.type = type;
        return row;
      }),
    },
    plumbing: {
      fixtures: (state.fixtures || []).map((f) => ({
        kind: FIXTURE_KINDS.includes(f.kind) ? f.kind : "sink",
        x: f.x,
        z: f.z,
      })),
      pipes: (state.pipes || []).map((p) => ({
        type: pipeType(p),
        a: [p.a[0], p.a[1]],
        b: [p.b[0], p.b[1]],
      })),
    },
    ...(cloneMep(state.mep).wetWalls.length || cloneMep(state.mep).ducts.length || cloneMep(state.mep).nodes.length
      ? { mep: cloneMep(state.mep) }
      : {}),
    equipment: (state.equipment || []).map((e) => {
      const item = cleanEquipment(e);
      if (!item) return null;
      return {
        kind: item.kind,
        name: item.name,
        mount: item.mount,
        x: item.x,
        z: item.z,
        w: item.w,
        d: item.d,
        tilt: item.tilt,
        azimuth: item.azimuth,
        ...(Number(item.rot) ? { rot: Number(item.rot) } : {}),
      };
    }).filter(Boolean),
  };
}

export function deserializePlan(data) {
  const walls = (data.walls || []).map((w) => ({
    id: uid("w"),
    a: finitePair(w.a),
    b: finitePair(w.b),
    ...readWallPaint(w),
  }));
  const openings = (data.openings || []).map((o) => {
    const wall = walls[o.wallIndex];
    return {
      id: uid(o.type === "window" ? "win" : "d"),
      type: o.type === "window" ? "window" : "door",
      wallId: wall.id,
      t: Number(o.t),
      width: Number(o.width),
      height: Number(o.height),
      sill: Number(o.sill || 0),
    };
  });
  const labels = (data.rooms || []).map((r) => {
    const row = {
      name: String(r.name || "Room"),
      at: finitePair(r.labelAt),
    };
    if (normalizeCover(r.cover)) row.cover = normalizeCover(r.cover);
    return row;
  });
  const furniture = (data.furniture || []).map((f) => ({
    id: uid("f"),
    type: String(f.type || "plant"),
    x: Number(f.x),
    z: Number(f.z),
    rot: finiteNum(f.rot, 0),
    w: finiteNum(f.w, 0.45),
    d: finiteNum(f.d, 0.45),
    h: finiteNum(f.h, FURN[String(f.type || "plant")]?.h ?? 0.8),
    hidden: !!f.hidden,
    auto: !!f.auto,
    name: f.name ? String(f.name) : "",
    locked: !!f.locked,
  }));
  const pins = (data.pins || []).map((p) => finitePair(p));
  const decks = (data.decks || []).map((d) => ({
    id: uid("deck"),
    kind: d.kind === "veranda" ? "veranda" : "deck",
    name: d.name ? String(d.name) : d.kind === "veranda" ? "Veranda" : "Deck",
    x: Number(d.x),
    z: Number(d.z),
    w: Number(d.w),
    d: Number(d.d),
    rot: finiteNum(d.rot, 0),
  }));
  const floors = (data.floors || []).map((f) => {
    const n = normalizeFloor({
      ...f,
      x: Number(f.x),
      z: Number(f.z),
      w: Number(f.w),
      d: Number(f.d),
      rot: finiteNum(f.rot, 0),
    });
    return { id: uid("floor"), ...n };
  });
  const steps = (data.steps || []).map((s) => ({
    id: uid("steps"),
    x: Number(s.x),
    z: Number(s.z),
    rot: finiteNum(s.rot, 0),
    width: finiteNum(s.width, 1.2),
    count: Number(s.count),
    rise: finiteNum(s.rise, 0.15),
    going: finiteNum(s.going, 0.28),
  }));
  const stumps = (data.stumps || []).map((s) => ({
    id: uid("stump"),
    x: Number(s.x),
    z: Number(s.z),
    size: finiteNum(s.size, STUMP_SIZE),
    height: finiteNum(s.height, STUMP_HEIGHT),
  }));
  const equipment = (data.equipment || []).map((e) => {
    const item = cleanEquipment(e);
    return item ? { ...item, id: uid("eq") } : null;
  }).filter(Boolean);
  const electrical = data.electrical && typeof data.electrical === "object" ? data.electrical : {};
  const fittings = (electrical.fittings || []).map((f) => {
    const row = {
      id: uid("fit"),
      kind: FITTING_KINDS.includes(f.kind) ? f.kind : "point",
      x: Number(f.x),
      z: Number(f.z),
    };
    if (f.mountH != null && Number.isFinite(Number(f.mountH))) row.mountH = Number(f.mountH);
    return row;
  });
  const cables = (electrical.cables || []).map((c) => ({
    id: uid("cable"),
    a: finitePair(c.a),
    b: finitePair(c.b),
    type: cableType(c),
  }));
  const plumbing = data.plumbing && typeof data.plumbing === "object" && !Array.isArray(data.plumbing) ? data.plumbing : {};
  const fixtures = (plumbing.fixtures || []).map((f) => ({
    id: uid("fix"),
    kind: FIXTURE_KINDS.includes(f.kind) ? f.kind : "sink",
    x: Number(f.x),
    z: Number(f.z),
  }));
  const pipes = (plumbing.pipes || []).map((p) => ({
    id: uid("pipe"),
    a: finitePair(p.a),
    b: finitePair(p.b),
    type: pipeType(p),
  }));
  return {
    title: data.title ? String(data.title) : "",
    dimMode: DIM_MODES.includes(data.dimMode) ? data.dimMode : "centreline",
    walls,
    openings,
    labels,
    furniture,
    pins,
    decks,
    floors,
    steps,
    stumps,
    power: clonePower(data.power),
    materials: cloneMaterials(data.materials),
    insulation: cloneInsulation(data.insulation),
    roof: cloneRoof(data.roof),
    sun: cloneSun(data.sun),
    site: data.site ? loadedSite(data.site) : null,
    basement: data.basement ? cloneBasement(data.basement) : null,
    bunker: data.bunker ? cloneBunker(data.bunker) : null,
    fittings,
    cables,
    fixtures,
    pipes,
    equipment,
    mep: cloneMep(data.mep),
  };
}

export function importPlanData(data) {
  if (typeof data === "string") {
    try {
      data = JSON.parse(String(data).replace(/^\uFEFF/, ""));
    } catch {
      throw new PlanError("That file is not valid JSON.");
    }
  }
  const migrated = migratePlan(data);
  const errors = validatePlan(migrated);
  if (errors.length) throw new PlanError(errors);
  return deserializePlan(migrated);
}
