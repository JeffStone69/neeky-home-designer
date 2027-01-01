import { basementModel, rectCorners, stairCorners } from "./basement.js";
import { APP_VERSION_LABEL, WALL_HEIGHT, WALL_THICK } from "./constants.js";
import { deckCorners, normalizeDeck, stepCorners } from "./elements.js";
import {
  dimensionBox,
  fmt,
  fmtArea,
  grossFloorArea,
  internalArea,
  pointInPoly,
  sceneBounds,
  wallLen,
} from "./geom.js";
import { CABLE, cableType, fittingMark, fittingOutline, loadSpec, wiredPieces } from "./electrical.js";
import { PIPE, fixtureMark, fixtureOutline, pipeType } from "./plumbing.js";
import { insulationRuns } from "./insulation.js";
import { materialsSheetLines } from "./materials.js";
import { equipmentCorners, powerSheetLines, wrapWords } from "./power.js";
import { roofFitCount, roofModel } from "./roof.js";
import { planShadow, sunSheetLines } from "./sun.js";
import { fitWarnings } from "./warnings.js";

const A3 = { w: 420, h: 297 };

function round(n) {
  return Math.round(n * 1000) / 1000;
}

export function planEntities(state) {
  const entities = [];
  const line = (layer, a, b) => entities.push({ kind: "line", layer, a: [...a], b: [...b] });
  const poly = (layer, pts) => entities.push({ kind: "poly", layer, pts: pts.map((p) => [...p]) });
  const text = (layer, at, value, h = 0.18) => entities.push({ kind: "text", layer, at: [...at], text: String(value), h });

  if (state.site?.overlay?.image) {
    entities.push({
      kind: "image",
      layer: "OVERLAY",
      image: state.site.overlay.image,
      x: state.site.overlay.x,
      z: state.site.overlay.z,
      w: state.site.overlay.w,
      d: state.site.overlay.d,
      opacity: state.site.overlay.opacity ?? 0.72,
    });
  }
  for (const feature of state.site?.features || []) {
    if (!feature?.pts?.length) continue;
    if (feature.kind === "boundary") {
      if (feature.closed === false) {
        for (let i = 0; i < feature.pts.length - 1; i++) line("BOUNDARY", feature.pts[i], feature.pts[i + 1]);
      } else poly("BOUNDARY", feature.pts);
    } else if (feature.kind === "road") {
      for (let i = 0; i < feature.pts.length - 1; i++) line("ROAD", feature.pts[i], feature.pts[i + 1]);
    }
  }
  const basement = basementModel(state);
  if (basement) {
    poly("BASEMENT", rectCorners(basement.rect));
    text("BASEMENT", [basement.rect.x + basement.rect.w / 2, basement.rect.z + basement.rect.d / 2], "Basement", 0.28);
    for (const strip of basement.yard) poly("YARD", rectCorners(strip));
    for (const bay of basement.bays) {
      poly("BAY", [
        [bay.x, bay.z],
        [bay.x + bay.w, bay.z],
        [bay.x + bay.w, bay.z + bay.d],
        [bay.x, bay.z + bay.d],
      ]);
    }
    poly("RAMP", basement.ramp.polygon);
    const rampMid = basement.ramp.polygon.reduce((acc, p) => [acc[0] + p[0] / 4, acc[1] + p[1] / 4], [0, 0]);
    text("RAMP", rampMid, "Ramp", 0.2);
    const stairPts = stairCorners(basement.stair);
    poly("STAIR", stairPts);
    const steps = basement.stair.count;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const a = [
        stairPts[0][0] + (stairPts[3][0] - stairPts[0][0]) * t,
        stairPts[0][1] + (stairPts[3][1] - stairPts[0][1]) * t,
      ];
      const b = [
        stairPts[1][0] + (stairPts[2][0] - stairPts[1][0]) * t,
        stairPts[1][1] + (stairPts[2][1] - stairPts[1][1]) * t,
      ];
      line("STAIR", a, b);
    }
  }
  const shadow = planShadow(state.walls, state.roof, state.sun);
  if (shadow) poly("SHADOW", shadow);
  const roof = roofModel(state.walls, state.roof);
  if (roof) {
    poly("ROOF", roof.outline);
    if (roof.ridge) line("ROOF", roof.ridge[0], roof.ridge[1]);
  }
  for (const d of state.decks || []) {
    const c = deckCorners(d);
    poly(d.kind === "veranda" ? "VERANDA" : "DECK", c);
    const r = normalizeDeck(d);
    text("LABELS", [r.x + r.w / 2, r.z + r.d / 2], d.name || (d.kind === "veranda" ? "Veranda" : "Deck"), 0.22);
  }
  for (const s of state.steps || []) {
    const c = stepCorners(s);
    poly("STEPS", c);
    const ang = s.rot || 0;
    const len = (s.count || 1) * (s.going || 0.28);
    for (let i = 1; i < (s.count || 1); i++) {
      const t = (i * (s.going || 0.28)) / len;
      const along = [c[0][0] + (c[3][0] - c[0][0]) * (i / s.count), c[0][1] + (c[3][1] - c[0][1]) * (i / s.count)];
      const along2 = [c[1][0] + (c[2][0] - c[1][0]) * (i / s.count), c[1][1] + (c[2][1] - c[1][1]) * (i / s.count)];
      void t;
      void ang;
      line("STEPS", along, along2);
    }
  }
  for (const eq of state.equipment || []) {
    const pts = equipmentCorners(eq);
    const w = Math.abs(pts[2][0] - pts[0][0]);
    const d = Math.abs(pts[2][1] - pts[0][1]);
    if (w < 0.05 || d < 0.05) continue;
    const layer = eq.kind === "array" ? "ARRAY" : String(eq.kind || "power").toUpperCase();
    poly(layer, pts);
    text("LABELS", [(pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2], eq.name || eq.kind || "Power", 0.18);
  }
  for (const s of state.stumps || []) {
    const h = (s.size || 0.15) / 2;
    poly("STUMPS", [
      [s.x - h, s.z - h],
      [s.x + h, s.z - h],
      [s.x + h, s.z + h],
      [s.x - h, s.z + h],
    ]);
  }
  for (const cable of state.cables || []) {
    if (!cable?.a || !cable?.b) continue;
    const type = cableType(cable);
    const spec = CABLE[type];
    entities.push({
      kind: "line",
      layer: `CABLE-${type.toUpperCase()}`,
      a: [...cable.a],
      b: [...cable.b],
      color: spec.color,
      dash: spec.sheetDash,
    });
  }
  for (const fitting of state.fittings || []) {
    if (!Number.isFinite(Number(fitting.x)) || !Number.isFinite(Number(fitting.z))) continue;
    poly("ELECTRICAL", fittingOutline(fitting));
    text("ELECTRICAL", [fitting.x, fitting.z], fittingMark(fitting.kind), 0.2);
  }
  for (const piece of wiredPieces(state.furniture)) {
    const spec = loadSpec(piece.type);
    text("ELECTRICAL", [piece.x, piece.z], spec.mark, 0.16);
  }
  for (const pipe of state.pipes || []) {
    if (!pipe?.a || !pipe?.b) continue;
    const type = pipeType(pipe);
    const spec = PIPE[type];
    entities.push({
      kind: "line",
      layer: `PIPE-${type.toUpperCase()}`,
      a: [...pipe.a],
      b: [...pipe.b],
      color: spec.color,
      dash: spec.sheetDash,
    });
  }
  for (const fixture of state.fixtures || []) {
    if (!Number.isFinite(Number(fixture.x)) || !Number.isFinite(Number(fixture.z))) continue;
    poly("PLUMBING", fixtureOutline(fixture));
    text("PLUMBING", [fixture.x, fixture.z], fixtureMark(fixture.kind), 0.2);
  }
  for (const run of insulationRuns(state)) line("INSULATION", run.a, run.b);
  for (const w of state.walls || []) line("WALLS", w.a, w.b);
  for (const op of state.openings || []) {
    const wall = state.walls.find((w) => w.id === op.wallId);
    if (!wall) continue;
    const L = wallLen(wall) || 1;
    const t0 = op.t - op.width / 2 / L;
    const t1 = op.t + op.width / 2 / L;
    const p0 = [wall.a[0] + (wall.b[0] - wall.a[0]) * t0, wall.a[1] + (wall.b[1] - wall.a[1]) * t0];
    const p1 = [wall.a[0] + (wall.b[0] - wall.a[0]) * t1, wall.a[1] + (wall.b[1] - wall.a[1]) * t1];
    line("GAPS", p0, p1);
    if (op.type === "door" && op.width <= 1.25) {
      const mx = (p0[0] + p1[0]) / 2;
      const mz = (p0[1] + p1[1]) / 2;
      const ang = Math.atan2(wall.b[1] - wall.a[1], wall.b[0] - wall.a[0]);
      let nx = -Math.sin(ang);
      let nz = Math.cos(ang);
      const inside = (state.rooms || []).some((r) => pointInPoly([mx + nx * 0.35, mz + nz * 0.35], r.points));
      if (!inside) {
        nx = -nx;
        nz = -nz;
      }
      const hinge = p0;
      const closed = Math.atan2(p1[1] - hinge[1], p1[0] - hinge[0]);
      let delta = Math.atan2(nz, nx) - closed;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const stepsN = 6;
      let prev = p1;
      for (let i = 1; i <= stepsN; i++) {
        const a = closed + delta * (i / stepsN);
        const q = [hinge[0] + Math.cos(a) * op.width, hinge[1] + Math.sin(a) * op.width];
        line("OPENINGS", prev, q);
        prev = q;
      }
      line("OPENINGS", hinge, prev);
    }
  }
  for (const room of state.rooms || []) {
    text("ROOMS", room.centroid, room.name, 0.22);
    text("ROOMS", [room.centroid[0], room.centroid[1] - 0.28], fmtArea(internalArea(room)), 0.16);
  }
  const mode = state.dimMode || "centreline";
  const box = dimensionBox(state.walls, mode);
  if (box && box.w > 0.2) {
    const gap = 0.45;
    const z = box.minZ - gap;
    line("DIMS", [box.minX, box.minZ], [box.minX, z - 0.12]);
    line("DIMS", [box.maxX, box.minZ], [box.maxX, z - 0.12]);
    line("DIMS", [box.minX, z], [box.maxX, z]);
    text("DIMS", [(box.minX + box.maxX) / 2, z - 0.28], fmt(box.w), 0.2);
    const x = box.minX - gap;
    line("DIMS", [box.minX, box.minZ], [x - 0.12, box.minZ]);
    line("DIMS", [box.minX, box.maxZ], [x - 0.12, box.maxZ]);
    line("DIMS", [x, box.minZ], [x, box.maxZ]);
    text("DIMS", [x - 0.28, (box.minZ + box.maxZ) / 2], fmt(box.h), 0.2);
  }
  return entities;
}

function materialsSheetLinesWithWarnings(state) {
  const lines = materialsSheetLines(state);
  const extra = fitWarnings(state).flatMap((warning) => wrapWords(warning.text, 40));
  if (!lines.length || !extra.length) return lines;
  return [lines[0], ...extra, ...lines.slice(1)];
}

export function layoutSheet(state, opts = {}) {
  const scale = opts.scale === 100 ? 100 : 50;
  const date = opts.date || "";
  const entities = planEntities(state);
  const extra = [];
  for (const e of entities) {
    if (e.kind === "line") extra.push(e.a, e.b);
    else if (e.kind === "poly") extra.push(...e.pts);
    else if (e.kind === "text") extra.push(e.at);
    else if (e.kind === "image") extra.push([e.x, e.z], [e.x + e.w, e.z + e.d]);
  }
  const b = sceneBounds(state.walls, extra) || { minX: 0, minZ: 0, maxX: 10, maxZ: 8, w: 10, h: 8 };
  const pad = 1.1;
  const worldW = Math.max(b.w + pad * 2, 1);
  const worldH = Math.max(b.h + pad * 2, 1);
  const margin = 14;
  const titleW = 86;
  const titleH = 52;
  const gap = 8;
  const mmPerM = 1000 / scale;
  const drawW = worldW * mmPerM;
  const drawH = worldH * mmPerM;
  const fitsA3 = drawW <= A3.w - margin * 2 - titleW - gap && drawH <= A3.h - margin * 2;
  const paperW = fitsA3 ? A3.w : Math.max(A3.w, Math.ceil(margin * 2 + drawW + titleW + gap));
  const paperH = fitsA3 ? A3.h : Math.max(A3.h, Math.ceil(margin * 2 + drawH));
  const availW = paperW - margin * 2 - titleW - gap;
  const availH = paperH - margin * 2;
  const originX = margin + (availW - drawW) / 2;
  const originY = margin + (availH - drawH) / 2;
  const minX = b.minX - pad;
  const maxZ = b.maxZ + pad;
  const map = (p) => [originX + (p[0] - minX) * mmPerM, originY + (maxZ - p[1]) * mmPerM];

  const items = [];
  const fill = (pts, color) => items.push({ op: "fill", pts, color });
  const stroke = (pts, color, width, dash) => items.push({ op: "stroke", pts, color, width, close: false, dash });
  const strokeClosed = (pts, color, width) => items.push({ op: "stroke", pts: [...pts, pts[0]], color, width });
  const label = (x, y, text, size, anchor = "start", weight = 500) =>
    items.push({ op: "text", x, y, text, size, anchor, color: "#1c1917", weight });

  items.push({ op: "fill", pts: [[0, 0], [paperW, 0], [paperW, paperH], [0, paperH]], color: "#f7f4ec" });
  for (const e of entities) {
    if (e.kind === "image" && e.layer === "OVERLAY") {
      const a = map([e.x, e.z + e.d]);
      const b = map([e.x + e.w, e.z]);
      items.push({ op: "image", x: a[0], y: a[1], w: b[0] - a[0], h: b[1] - a[1], href: e.image, opacity: e.opacity ?? 0.72 });
    }
  }
  for (const e of entities) {
    if (e.kind === "poly" && e.layer === "SHADOW") fill(e.pts.map(map), "#d4cbb8");
  }
  for (const e of entities) {
    if (e.kind === "poly" && e.layer === "BOUNDARY") stroke([...e.pts.map(map), map(e.pts[0])], "#6b4a2a", 0.3, [1.6, 1.1]);
    else if (e.kind === "line" && e.layer === "BOUNDARY") stroke([map(e.a), map(e.b)], "#6b4a2a", 0.3, [1.6, 1.1]);
    else if (e.kind === "line" && e.layer === "ROAD") stroke([map(e.a), map(e.b)], "#4a453c", 0.55);
  }
  stroke([[margin / 2, margin / 2], [paperW - margin / 2, margin / 2], [paperW - margin / 2, paperH - margin / 2], [margin / 2, paperH - margin / 2], [margin / 2, margin / 2]], "#d4cdc0", 0.3);

  for (const e of entities) {
    if (e.kind === "poly" && e.layer === "ARRAY") {
      const pts = e.pts.map(map);
      fill(pts, "#d5e6dc");
      strokeClosed(pts, "#2f5d50", 0.4);
    }
  }
  for (const e of entities) {
    if (e.kind === "poly" && (e.layer === "DECK" || e.layer === "VERANDA")) {
      const pts = e.pts.map(map);
      fill(pts, e.layer === "VERANDA" ? "#e4ebe6" : "#e7dcc8");
      strokeClosed(pts, "#6b6459", 0.35);
    }
  }
  for (const e of entities) {
    if (e.kind === "poly" && e.layer === "STEPS") {
      const pts = e.pts.map(map);
      fill(pts, "#efe6d6");
      strokeClosed(pts, "#6b6459", 0.3);
    } else if (e.kind === "line" && e.layer === "STEPS") {
      stroke([map(e.a), map(e.b)], "#6b6459", 0.25);
    }
  }
  for (const e of entities) {
    if (e.kind === "poly" && ["BATTERY", "INVERTER", "CHARGER", "GENERATOR"].includes(e.layer)) {
      const pts = e.pts.map(map);
      fill(pts, "#2f5d50");
      strokeClosed(pts, "#1c1917", 0.3);
    }
  }
  for (const e of entities) {
    if (e.kind === "poly" && e.layer === "STUMPS") {
      const pts = e.pts.map(map);
      fill(pts, "#6b6459");
    }
  }
  for (const e of entities) {
    if (e.kind === "poly" && e.layer === "ROOF") strokeClosed(e.pts.map(map), "#6b6459", 0.35);
    else if (e.kind === "line" && e.layer === "ROOF") stroke([map(e.a), map(e.b)], "#6b6459", 0.3);
  }
  for (const e of entities) {
    if (e.kind === "poly" && (e.layer === "BASEMENT" || e.layer === "YARD")) {
      const pts = e.pts.map(map);
      if (e.layer === "BASEMENT") fill(pts, "#e7eeea");
      stroke([...pts, pts[0]], "#2f5d50", 0.35, [1.8, 1.1]);
    } else if (e.kind === "poly" && e.layer === "RAMP") {
      const pts = e.pts.map(map);
      fill(pts, "#e7e1d4");
      stroke([...pts, pts[0]], "#6b6459", 0.35, [1.4, 0.9]);
    } else if (e.kind === "poly" && e.layer === "BAY") {
      stroke([...e.pts.map(map), map(e.pts[0])], "#2f5d50", 0.25, [0.8, 0.6]);
    } else if (e.kind === "poly" && e.layer === "STAIR") {
      const pts = e.pts.map(map);
      fill(pts, "#efe6d6");
      strokeClosed(pts, "#6b6459", 0.3);
    } else if (e.kind === "line" && e.layer === "STAIR") {
      stroke([map(e.a), map(e.b)], "#6b6459", 0.2);
    }
  }
  for (const e of entities) {
    if (e.kind === "line" && e.layer === "INSULATION") {
      stroke([map(e.a), map(e.b)], "#d4a07a", Math.max(0.35, 0.08 * mmPerM));
    }
  }
  for (const e of entities) {
    if (e.kind === "line" && e.layer === "WALLS") {
      stroke([map(e.a), map(e.b)], "#1c1917", Math.max(0.6, WALL_THICK * mmPerM));
    }
  }
  for (const e of entities) {
    if (e.kind === "line" && String(e.layer).startsWith("CABLE")) {
      stroke([map(e.a), map(e.b)], e.color || "#FBBF24", 0.45, e.dash);
    }
    if (e.kind === "line" && String(e.layer).startsWith("PIPE")) {
      stroke([map(e.a), map(e.b)], e.color || "#06B6D4", 0.5, e.dash);
    }
  }
  for (const e of entities) {
    if (e.kind === "poly" && e.layer === "ELECTRICAL") {
      const pts = e.pts.map(map);
      fill(pts, "#f7f4ec");
      strokeClosed(pts, "#2f5d50", 0.4);
    }
    if (e.kind === "poly" && e.layer === "PLUMBING") {
      const pts = e.pts.map(map);
      fill(pts, "#f7f4ec");
      strokeClosed(pts, "#06B6D4", 0.4);
    }
  }
  for (const e of entities) {
    if (e.kind === "line" && e.layer === "GAPS") {
      stroke([map(e.a), map(e.b)], "#f7f4ec", Math.max(0.8, WALL_THICK * mmPerM + 0.4));
    }
  }
  for (const e of entities) {
    if (e.kind === "line" && (e.layer === "OPENINGS" || e.layer === "GAPS")) {
      stroke([map(e.a), map(e.b)], "#2f5d50", 0.35);
    } else if (e.kind === "line" && e.layer === "DIMS") {
      stroke([map(e.a), map(e.b)], "#6b6459", 0.25);
    }
  }
  for (const e of entities) {
    if (e.kind !== "text") continue;
    const p = map(e.at);
    const size = Math.max(2.2, e.h * mmPerM);
    label(p[0], p[1], e.text, e.layer === "ROOMS" && e.h > 0.2 ? size : size, "middle", e.layer === "ROOMS" && e.h > 0.2 ? 600 : 400);
  }

  const nx = paperW - margin - titleW / 2;
  const ny = margin + 8;
  items.push({
    op: "fill",
    pts: [
      [nx, ny + 14],
      [nx + 4, ny + 2],
      [nx, ny + 5],
      [nx - 4, ny + 2],
    ],
    color: "#1c1917",
  });
  label(nx, ny - 1, "N", 4, "middle", 600);

  const tbx = paperW - margin - titleW;
  const tby = paperH - margin - titleH;
  stroke(
    [
      [tbx, tby],
      [tbx + titleW, tby],
      [tbx + titleW, tby + titleH],
      [tbx, tby + titleH],
      [tbx, tby],
    ],
    "#1c1917",
    0.4,
  );
  const gfa = state.walls?.length ? grossFloorArea(state.walls) : 0;
  const mode = state.dimMode || "centreline";
  const modeLabel = mode === "outside" ? "outside faces" : mode === "inside" ? "inside faces" : "centrelines";
  const rows = [
    [`Neeky Home Designer ${APP_VERSION_LABEL}`, 600],
    ["...a plant in every corner", 400],
    [state.title || "Untitled plan", 500],
    [`Scale 1:${scale}    metres`, 400],
    [`Dimensions: ${modeLabel}`, 400],
    [`GFA ${fmtArea(gfa)}`, 500],
    [`Walls ${WALL_THICK.toFixed(2)} m × ${WALL_HEIGHT.toFixed(2)} m`, 400],
    [date ? `Date ${date}` : "Offline sheet", 400],
  ];
  rows.forEach((row, i) => label(tbx + 3, tby + 6 + i * 5.6, row[0], 3.1, "start", row[1]));

  const rowH = 3.8;
  let stackTop = tby - 3;
  const placeBox = (lines) => {
    if (!lines.length) return;
    const boxH = lines.length * rowH + 2.4;
    const x0 = tbx;
    const y1 = stackTop;
    const y0 = y1 - boxH;
    fill(
      [
        [x0, y0],
        [x0 + titleW, y0],
        [x0 + titleW, y1],
        [x0, y1],
      ],
      "#efeae0",
    );
    stroke(
      [
        [x0, y0],
        [x0 + titleW, y0],
        [x0 + titleW, y1],
        [x0, y1],
        [x0, y0],
      ],
      "#1c1917",
      0.35,
    );
    lines.forEach((text, i) => label(x0 + 2, y0 + 2.6 + i * rowH, text, 2.45, "start", i === 0 ? 600 : 400));
    stackTop = y0 - 3;
  };
  placeBox(sunSheetLines(state.sun, state.walls));
  placeBox(powerSheetLines(state.power, state.equipment, {
    roofFit: roofFitCount(state.walls, state.roof, state.power?.panelArea),
  }));
  placeBox(materialsSheetLinesWithWarnings(state));
  return { w: paperW, h: paperH, scale, items };
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function toSvg(model) {
  const parts = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${model.w}mm" height="${model.h}mm" viewBox="0 0 ${model.w} ${model.h}">`,
  ];
  for (const item of model.items) {
    if (item.op === "fill" || item.op === "stroke") {
      const d =
        item.pts.map((p, i) => `${i ? "L" : "M"}${round(p[0])} ${round(p[1])}`).join(" ") +
        (item.op === "fill" || item.close ? " Z" : "");
      if (item.op === "fill") parts.push(`<path d="${d}" fill="${item.color}"/>`);
      else {
        const dash = item.dash ? ` stroke-dasharray="${item.dash.join(" ")}"` : "";
        parts.push(
          `<path d="${d}" fill="none" stroke="${item.color}" stroke-width="${item.width}" stroke-linecap="butt" stroke-linejoin="miter"${dash}/>`,
        );
      }
    } else if (item.op === "text") {
      const anchor = item.anchor === "middle" ? "middle" : item.anchor === "end" ? "end" : "start";
      parts.push(
        `<text x="${round(item.x)}" y="${round(item.y)}" fill="${item.color || "#1c1917"}" font-family="IBM Plex Sans, Helvetica, Arial, sans-serif" font-size="${item.size}" font-weight="${item.weight || 500}" text-anchor="${anchor}" dominant-baseline="middle">${escapeXml(item.text)}</text>`,
      );
    } else if (item.op === "image" && item.href) {
      parts.push(
        `<image href="${escapeXml(item.href)}" x="${round(item.x)}" y="${round(item.y)}" width="${round(item.w)}" height="${round(item.h)}" opacity="${item.opacity ?? 0.72}" preserveAspectRatio="none"/>`,
      );
    }
  }
  parts.push(`</svg>`);
  return parts.join("\n");
}

function ascii(s) {
  return String(s)
    .replace(/²/g, "2")
    .replace(/×/g, "x")
    .replace(/[^\x20-\x7e]/g, "");
}

function pdfEscape(s) {
  return ascii(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function rgb(hex) {
  const n = String(hex || "#1c1917").replace("#", "");
  const r = parseInt(n.slice(0, 2), 16) / 255;
  const g = parseInt(n.slice(2, 4), 16) / 255;
  const b = parseInt(n.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

function dataUrlBytes(href) {
  const match = String(href || "").match(/^data:image\/jpeg;base64,(.+)$/i);
  if (!match) return null;
  const bin = atob(match[1]);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function jpegSize(bytes) {
  if (!bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 8 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = bytes[i + 1];
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { h: (bytes[i + 5] << 8) | bytes[i + 6], w: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + len;
  }
  return null;
}

function binaryString(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

export function toPdf(model) {
  const pt = (mm) => (mm * 72) / 25.4;
  const W = pt(model.w);
  const H = pt(model.h);
  const x = (mm) => pt(mm).toFixed(2);
  const y = (mm) => (H - pt(mm)).toFixed(2);
  const cmds = [];
  const images = [];
  for (const item of model.items) {
    if (item.op === "image") {
      const bytes = dataUrlBytes(item.href);
      const size = jpegSize(bytes);
      if (bytes && size) {
        const name = `Im${images.length + 1}`;
        images.push({ name, bytes, w: size.w, h: size.h });
        const iw = pt(item.w);
        const ih = pt(item.h);
        cmds.push("q");
        cmds.push(`${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${x(item.x)} ${y(item.y + item.h)} cm`);
        cmds.push(`/${name} Do`);
        cmds.push("Q");
      }
      continue;
    }
    if (item.op === "fill" || item.op === "stroke") {
      const pts = item.pts;
      if (!pts?.length) continue;
      cmds.push(`${x(pts[0][0])} ${y(pts[0][1])} m`);
      for (let i = 1; i < pts.length; i++) cmds.push(`${x(pts[i][0])} ${y(pts[i][1])} l`);
      if (item.op === "fill") {
        cmds.push("h");
        cmds.push(`${rgb(item.color)} rg`);
        cmds.push("f");
      } else {
        cmds.push(`${rgb(item.color)} RG`);
        cmds.push(`${pt(item.width || 0.3).toFixed(2)} w`);
        cmds.push("S");
      }
    } else if (item.op === "text") {
      const size = pt(item.size || 3);
      let tx = pt(item.x);
      const text = pdfEscape(item.text);
      if (item.anchor === "middle") tx -= size * 0.27 * text.length;
      else if (item.anchor === "end") tx -= size * 0.5 * text.length;
      const ty = H - pt(item.y) - size * 0.35;
      cmds.push("BT");
      cmds.push(`/F1 ${size.toFixed(2)} Tf`);
      cmds.push(`${rgb(item.color)} rg`);
      cmds.push(`${tx.toFixed(2)} ${ty.toFixed(2)} Td`);
      cmds.push(`(${text}) Tj`);
      cmds.push("ET");
    }
  }
  return buildPdf(W, H, cmds.join("\n"), images);
}

function buildPdf(w, h, stream, images = []) {
  const body = stream;
  const xobjects = images.map((img, i) => `/${img.name} ${6 + i} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w.toFixed(2)} ${h.toFixed(2)}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >>${images.length ? ` /XObject << ${xobjects} >>` : ""} >> >>`,
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...images.map(
      (img) =>
        `<< /Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n${binaryString(img.bytes)}\nendstream`,
    ),
  ];
  let pdf = "%PDF-1.4\n";
  const xref = [0];
  objects.forEach((obj, i) => {
    xref.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < xref.length; i++) pdf += `${String(xref[i]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return pdf;
}

function dxfPair(code, value) {
  return `${code}\n${value}\n`;
}

export function toDxf(state) {
  const entities = planEntities(state);
  let out = "";
  out += dxfPair(0, "SECTION");
  out += dxfPair(2, "HEADER");
  out += dxfPair(9, "$INSUNITS");
  out += dxfPair(70, 6);
  out += dxfPair(9, "$MEASUREMENT");
  out += dxfPair(70, 1);
  out += dxfPair(0, "ENDSEC");
  out += dxfPair(0, "SECTION");
  out += dxfPair(2, "ENTITIES");
  const line = (layer, a, b) => {
    out += dxfPair(0, "LINE");
    out += dxfPair(8, layer);
    out += dxfPair(10, round(a[0]));
    out += dxfPair(20, round(a[1]));
    out += dxfPair(30, 0);
    out += dxfPair(11, round(b[0]));
    out += dxfPair(21, round(b[1]));
    out += dxfPair(31, 0);
  };
  for (const e of entities) {
    if (e.kind === "line") line(e.layer, e.a, e.b);
    else if (e.kind === "poly") {
      const pts = e.pts;
      for (let i = 0; i < pts.length; i++) line(e.layer, pts[i], pts[(i + 1) % pts.length]);
    } else if (e.kind === "text") {
      out += dxfPair(0, "TEXT");
      out += dxfPair(8, e.layer);
      out += dxfPair(10, round(e.at[0]));
      out += dxfPair(20, round(e.at[1]));
      out += dxfPair(30, 0);
      out += dxfPair(40, round(e.h || 0.2));
      out += dxfPair(1, ascii(e.text).slice(0, 80));
    }
  }
  out += dxfPair(0, "ENDSEC");
  out += dxfPair(0, "EOF");
  return out;
}
