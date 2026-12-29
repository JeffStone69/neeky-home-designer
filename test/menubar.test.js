import assert from "node:assert/strict";
import test from "node:test";
import { shellHtml } from "../js/panels.js";

test("the top menubar groups file, export, design, and view actions", () => {
  const html = shellHtml();
  assert.match(html, /role="menubar"/);
  assert.match(html, /id="file-btn"/);
  assert.match(html, /id="export-btn"/);
  assert.match(html, /id="design-btn"/);
  assert.match(html, /id="view-btn"/);
  assert.match(html, /aria-controls="file-menu"/);
  assert.match(html, /aria-controls="export-menu"/);
  assert.match(html, /aria-controls="design-menu"/);
  assert.match(html, /aria-controls="view-menu"/);

  const file = html.slice(html.indexOf('id="file-menu"'), html.indexOf('id="export-menu"'));
  assert.match(file, /data-f="new"/);
  assert.match(file, /data-f="open"/);
  assert.match(file, /data-f="import-plans"/);
  assert.match(file, /data-f="save"/);
  assert.match(file, /data-f="wizard"/);
  assert.match(file, /data-f="templates"/);
  assert.match(file, /data-f="intro"/);
  assert.match(file, /data-f="services"/);
  assert.match(file, /data-f="stumps"/);
  assert.match(file, /data-f="ground"/);
  assert.doesNotMatch(file, /data-f="svg"/);
  assert.doesNotMatch(file, /data-f="glb"/);

  const exp = html.slice(html.indexOf('id="export-menu"'), html.indexOf('id="design-menu"'));
  assert.match(exp, /data-f="glb"/);
  assert.match(exp, /data-f="svg"/);
  assert.match(exp, /data-f="pdf"/);
  assert.match(exp, /data-f="dxf"/);
  assert.match(exp, /data-f="materials-json"/);
  assert.match(exp, /data-f="materials-csv"/);

  const design = html.slice(html.indexOf('id="design-menu"'), html.indexOf('id="view-menu"'));
  for (const id of ["furnish-menu-btn", "floor-menu-btn", "flooring-menu-btn", "gen-btn", "solar-btn", "materials-btn", "roof-btn", "sun-btn", "basement-btn", "bunker-btn", "electrical-btn", "plumbing-btn", "terrain-btn", "place-btn"]) {
    assert.match(design, new RegExp(`id="${id}"`));
  }

  const view = html.slice(html.indexOf('id="view-menu"'), html.indexOf('id="popover"'));
  assert.match(view, /data-view-menu="split"/);
  assert.match(view, /data-view-menu="plan"/);
  assert.match(view, /data-view-menu="model"/);
  assert.match(view, /data-view-menu="top"/);
  assert.match(view, /id="framing-btn"/);
  assert.match(view, /id="insulation-btn"/);
  assert.match(view, /id="barrier-btn"/);
  assert.match(view, /id="basement-view-btn"/);

  assert.match(html, /data-tool="wall"/);
  assert.match(html, /data-view="split"/);
  assert.match(html, /id="furnish-btn"/);
  assert.match(html, /id="undo-btn"/);
  assert.match(html, /id="redo-btn"/);
});
