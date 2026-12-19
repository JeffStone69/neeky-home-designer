import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { clampPlanZoom, PLAN_ZOOM_MAX, PLAN_ZOOM_MIN } from "../js/plan2d.js";
import { inspectorHtml, popoverChrome, viewHint } from "../js/panels.js";
import { CLICK_PX, orbitLimits, pointerDragged } from "../js/view3d.js";

test("plan zoom can move to within a room", () => {
  assert.equal(PLAN_ZOOM_MIN, 12);
  assert.ok(PLAN_ZOOM_MAX >= 400 && PLAN_ZOOM_MAX <= 600);
  assert.equal(clampPlanZoom(8), PLAN_ZOOM_MIN);
  assert.equal(clampPlanZoom(400), 400);
  assert.equal(clampPlanZoom(500), PLAN_ZOOM_MAX);
  assert.equal(clampPlanZoom(900), PLAN_ZOOM_MAX);
  const src = readFileSync(new URL("../js/plan2d.js", import.meta.url), "utf8");
  assert.equal(src.includes("Math.min(90,"), false);
});

test("3d orbit can look along a wall and zoom inside a metre", () => {
  const limits = orbitLimits();
  assert.equal(limits.minDistance, 0.6);
  assert.equal(limits.enableRotate, true);
  assert.equal(limits.enablePan, true);
  assert.equal(limits.screenSpacePanning, true);
  assert.equal(limits.minPolarAngle, 0.02);
  assert.ok(limits.maxPolarAngle > Math.PI / 2);
  assert.ok(Math.abs(limits.maxPolarAngle - Math.PI * 0.56) < 1e-9);
});

test("a 3d press selects only when the pointer stays within 5 px", () => {
  assert.equal(CLICK_PX, 5);
  assert.equal(pointerDragged(3, 4), false);
  assert.equal(pointerDragged(5, 0), false);
  assert.equal(pointerDragged(0, 5), false);
  assert.equal(pointerDragged(6, 0), true);
  assert.equal(pointerDragged(0, 5.1), true);
});

test("3d status hint names rotate, pan, and zoom", () => {
  assert.equal(viewHint("model"), "Drag rotate · Middle-drag look · Right/Shift-drag pan · Scroll zoom");
  assert.match(viewHint("plan"), /Right-click/);
  assert.match(viewHint("plan"), /Middle-drag 3D look/);
});

test("popover and inspector chrome can close and be dragged", () => {
  const pop = popoverChrome("<p>Solar</p>");
  assert.match(pop, /data-pop-close/);
  assert.match(pop, /data-drag-handle/);
  assert.match(pop, /aria-label="Close"/);
  assert.match(pop, /<p>Solar<\/p>/);
  const insp = inspectorHtml("Robe", "<label>Width</label>");
  assert.match(insp, /data-insp-close/);
  assert.match(insp, /data-drag-handle/);
  assert.match(insp, /Robe/);
  assert.match(insp, /Width/);
});
