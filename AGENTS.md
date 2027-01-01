# Neeky Home Designer — agent notes

Version 1.3. The app is an offline metric floor-plan studio. There is no account. Runtime stays offline except for one approved exception: a user-triggered **Import from map** may fetch address search, aerial imagery, elevation, QLD cadastre, and QLD roads. Those fetches run only after that click. There is no network call on startup or during ordinary editing, and no CDN or map library. Every imported height, image, lot line, and road is baked into local project state so saved files and the single-file `Neeky.html` stay offline afterwards. `Neeky.html` is the double-click build; `index.html` plus `js/` is the editable source and only runs from a local server (`python3 start.sh`).

## Layout

| Path | Role |
| --- | --- |
| `index.html`, `styles.css`, `fonts.css`, `fonts/` | Source shell, palette, IBM Plex (OFL). |
| `js/main.js` | Boots `mount()` on `#neeky-root`. |
| `js/splash.js` | Startup intro video, skip/mute, and the five post-intro actions. Preference key `neeky-home-designer-intro`. |
| `assets/` | Locked splash intro video (H.264 MP4 plus a VP9 WebM playback copy) and dusk poster. The single-file build embeds the poster and loads the video from this folder when it is present. |
| `js/app.js` | Wires tools, pointers, keyboard, and view switching. |
| `js/store.js` | State shape, undo snapshots, debounced `localStorage`. |
| `js/commands.js` | Undoable edits. Call `edit()` or `checkpoint` + `commit`. |
| `js/panels.js` | Toolbar shell, inspector and menu markup. |
| `js/io.js` | Open / save / sheet download. |
| `js/schema.js` | JSON schema, migrations, validation. |
| `js/geom.js` | Walls, rooms, snap, areas, `normalizePlan`. `nearestWall` hashes segments into a grid. |
| `js/site.js`, `js/terrain.js` | Site slope, pads, sculpted heightmap, water table, `groundHeight`. No `document`. |
| `js/terrain-import.js`, `js/wizard.js` | Offline terrain import (mesh, point cloud, heightmap) and the 3-step setup wizard draft. No `document`. |
| `js/map-geo.js`, `js/map-tiff.js`, `js/map-elev.js`, `js/map-fetch.js` | Map location parsing, Float32 GeoTIFF, Terrarium elevation, and the user-triggered map fetches. Decode and projection stay free of `document`. |
| `js/map-ui.js`, `js/map-scene.js` | Native canvas map picker and 3D overlay, lot lines, and roads. |
| `js/elements.js` | Decks, steps, stump grids. |
| `js/plan2d.js`, `js/view3d.js` | Canvas views. 3D loads after first paint. |
| `js/extrude.js`, `js/plan-extrude.js` | 2D Plan tilt / wizard 3D preview helpers and the cutaway viewer. View only, not saved. |
| `js/planes.js` | Plan-view plane filter (`all`, `subfloor`, `main`, `roof`). View only, not saved. No `document`. |
| `js/layers3d.js` | 3D layer modes (`solid`, `ghost`, `hidden`) for ground, exterior walls, interior partitions, roof, and services. View only, not saved. No `document`. |
| `js/house3d.js` | Solids the 3D view draws. The glTF export uses this group. |
| `js/furniture.js`, `js/generate.js` | Categorised furniture and smart-device catalog, placement, 2D/3D pieces, and the local plan generator. |
| `js/export-sheet.js` | SVG, PDF, and DXF sheets. |
| `js/export-gltf.js` | glTF binary (`.glb`) of the current 3D house. |
| `js/basement.js` | Under-yard basement: footprint, ramp, bays, stairs, quantities. |
| `js/plumbing.js` | Planning fixtures and pipes. No `document`. |
| `js/insulation.js` | Wall and roof insulation area, type, and R-value. No `document`. |
| `js/paint.js` | Optional wall-face paint colour, coats, and painted area. No `document`. |
| `js/barriers.js` | Wall wrap, roof sarking, and wet-area membrane areas. No `document`. |
| `js/finish.js` | Ceiling lining, room floor coverings, and subfloor joists. No `document`. |
| `js/trim.js` | Lintels, wall bracing, skirting, architraves, and cornices. No `document`. |
| `js/hvac.js` | Split-system, ducted, and exhaust-fan counts. No `document`. |
| `js/mep.js` | Utility lenses, room stamps, trunk-and-branch routing, wet-wall snap, capacity gauges, and advisor checks. Optional `mep` on schema 7. No `document`. |
| `js/au-standards.js` | Australian electrical and smart-home design-aid constants, default mounting heights, derived compliance checks, and 2D clearance overlays. No `document`. |
| `js/export-materials.js` | Materials bill of quantities as JSON and CSV. Derived, not saved. Quantities and units only. |
| `js/vendor/` | Three.js r170 (MIT). Do not fetch Three from the network. |
| `plans/` | Fixture plans. `baseline-6x9-plan.json` is the CI plan. `services-demo.json` is the cabling and plumbing demonstration. `hilltop-off-grid.json` is the ridge pavilion with terrain, basement, solar, and MEP. |
| `test/` | `node --test` unit tests. No DOM. |
| `e2e/` | Playwright smoke test. |
| `scripts/build-single.mjs` | Rebuilds `Neeky.html`. |
| `Neeky.html` | Single-file build. Generated. Do not hand-edit. |

## Schema

Saved plans are JSON, metres, `app: "neeky-home-designer"`.

- Schema **1** is a file with no `version` (v1.0 / v1.2). It migrates on open.
- Schema **2** adds decks, steps, stumps, `dimMode`, and `title`. It migrates on open.
- Schema **3** adds `power` (solar sizing inputs) and `equipment` (`array`, `battery`, `inverter`, `charger`, `generator`). It migrates on open.
- Schema **4** adds `materials.wastage` (default 0.10). It migrates on open.
- Schema **5** adds `roof`. It migrates on open.
- Schema **6** adds `electrical`. It migrates on open.
- Schema **7** is the current file (`version: 7`). It adds `sun`. A newer `version` is rejected with an error; the open plan is left alone. Fit warnings (stock length, low eave, roof box) are derived from the current plan and are not a saved key.

Plumbing is an optional key on schema 7, the same way `site` is. A missing `plumbing` object loads as empty fixtures and pipes. A cable `type` is optional and defaults to `power`, so an older schema 7 file still opens. Do not bump the schema for a field an older file can omit. Elevations should be a new key. Do not overload `equipment`, `materials`, `roof`, `electrical`, `plumbing`, `insulation`, `sun`, or `mep`. Sizing maths live in `js/power.js`, `js/materials.js`, `js/roof.js`, `js/electrical.js`, `js/plumbing.js`, `js/insulation.js`, `js/paint.js`, and `js/sun.js` and stay free of `document`.

`roof`: `{shape: "skillion"|"gable", pitch, eave, gable, high, rainfall, fillWalls}`. `pitch` is degrees. `eave` and `gable` are metres (the panel edits millimetres). `high` is the skillion high side: `north`, `south`, `east`, or `west`. `rainfall` is millimetres per year. `fillWalls` defaults to true when it is omitted; only `false` turns it off. It stays on schema 7. A missing roof migrates to a 15° south-high skillion with 300 mm eaves, 200 mm gable overhangs, 1600 mm of rain, and filled walls. Fill-wall area is on the outside-face box, above the 2.70 m plate. A skillion is the high-side rectangle (`cross * span * tan`) plus the two side triangles (`span * span * tan`). A gable is the two end triangles (`0.5 * span * span * tan`). `span` runs along the slope and `cross` runs across it. That area is added once to exterior cladding and once to the inside lining. With `fillWalls` false the 3D infill is omitted and the area is 0.

`electrical`: `{fittings, cables}`. A missing electrical layer migrates to empty lists. Fittings are `{kind, x, z}` with `kind` of `point` (power point), `light`, `switch`, `board` (switchboard), `data` (data point), `smoke` (smoke alarm), or `ev` (EV or inverter point). Optional `mountH` is the fitting height AFFL in metres; a missing value uses the Australian default for that kind. Australian compliance checks and clearance overlays are derived from the current plan and are not a saved key. Cables are straight segments `{a:[x,z], b:[x,z]}`, chained on the plan like walls and kept out of the wall graph. `type` is optional: `power`, `lighting`, `data`, or `submain`. A missing type is power. Cable length is the sum of those segments, and the materials list groups it by type. Counts and length are planning figures and are not increased by materials wastage. Appliances and IoT furniture are wiring loads: a cable end near the piece counts as connected. **Wire appliances and IoT** adds axis-aligned runs from the switchboard, or from the smart hub for later data devices, and places a board if the plan has none. Cable drawing snaps to fittings and those loads. The plan and the 3D view hide the layer when its toggle is off. The sheet still draws it.

`plumbing`: `{fixtures, pipes}`. Optional on schema 7. A missing plumbing layer loads as empty lists. Fixtures are `{kind, x, z}` with `kind` of `sink`, `basin`, `shower`, `wc`, `laundry`, `hwu`, or `tank`. Pipes are straight segments `{type, a:[x,z], b:[x,z]}`. `type` is `cold`, `hot`, `waste`, or `storm`. A missing type is cold. Fixture counts and pipe length, grouped by type, are planning figures and are not increased by materials wastage. The plan and the 3D view hide the layer when its toggle is off. The sheet still draws it.

`mep`: `{wetWalls, ducts, nodes}`. Optional on schema 7. A missing `mep` object loads as empty lists. Wet walls are centreline segments. Ducts are `{kind, a, b, size}` with `kind` of `supply`, `return`, `exhaust`, or `refrigerant`. Nodes are headends and outlets such as the PoE switch, Wi-Fi AP, FCU, diffuser, and vent. Utility lenses, flow labels, and capacity gauges are view-only and are not saved.

`insulation`: `{type, rValue}`. Optional on schema 7. A missing insulation object loads as glass wool at R2.5. `type` is a short text label. `rValue` is the R-value, from 0 to 10. Wall area is each wall centreline times 2.70 m, minus every door and window. Fill walls, when framed, add that plate-to-roof area once. Roof area is the framed plane over the outside-face wall box, without eaves or gable overhangs. The order area includes materials wastage. The plan and the 3D view hide the layer when its toggle is off. The sheet still draws it.

`sun`: `{date, time, lat, lon, tz}`. `date` is `YYYY-MM-DD`. `time` is `HH:MM` on the clock at `tz` hours from UTC. `lat` and `lon` are degrees. A missing sun migrates to 21 June 2026 at 15:00 at the default site (Brisbane CBD) (latitude -27.4698, longitude 153.0251, UTC+10). Azimuth is degrees clockwise from north. The plan shadow is the outside walls and roof dropped onto flat ground.

`basement`: `{w, d, x, z, height, extend, ramp, rampWidth, bays, stairX, stairZ, stairRot, stairWidth}`. Optional on schema 7. A missing basement is no basement, and an old save renders as before. `w` and `d` are the footprint in metres. `x` and `z` are its minimum corner. `height` is the clear height, default 2.4 m, from 2 to 4. `extend` is `none`, `north`, `south`, `east`, or `west`. `none` keeps the typed corner. A compass value fits the rectangle to the outside of the walls and hangs the spare under the yard on that side. `ramp` is the garage side. The driveway climbs at 1:5 from the basement floor until it meets the ground, which is the site slope or yard grade when the site is flat. A downhill fall makes that ramp shorter. The garage door is centred on that side. Parking bays are 2.4 m by 5.4 m, inset 0.3 m, packed in from the door. `stairX` and `stairZ` are offsets from the basement corner. `stairRot` is the run in radians, the same sense as steps. The flight rises from the basement floor to the ground floor at 250 mm going and at most 190 mm rise. The ceiling is the lower of 0.20 m under the ground floor and 0.30 m under the highest ground on the footprint. Retaining walls rise from the basement floor to the ground. Floor area, slab volume, wall area, ramp area, yard area, and the stair opening are net planning figures and are not increased by materials wastage. North is +Z.

`site`: `{grade, fall, clearance, access, foundation, sections, terrain, water, geo, features, overlay}`. Optional on schema 7. A missing `site` loads as a flat plan and leaves stump heights as saved. `grade` is degrees from 0 to 25. `fall` and `access` are `north`, `south`, `east`, or `west`. `clearance` is metres under the floor at the uphill side, default 0.45. `foundation` is `stumps`, `piers`, `slab`, or `skids`. North is +Z. Ground falls in `fall`. Stump height is clearance plus the downhill distance times tan(grade). The 3D ground plane and the floor grid use that same plane. Optional `sections` are axis-aligned ground pads `{name, x, z, w, d, elevation, grade, fall}`. A missing or empty list keeps the single site plane. `elevation` is metres of vertical offset from the base plane at the pad centre (Three.js Y; the inspector labels it Elevation (m)). `grade` 0 is a level pad. A later pad wins where pads overlap. Optional `terrain` is a sculpted height grid `{x, z, cell, cols, rows, heights}` in metres (Three.js Y). Optional `water` is the water-table elevation in metres. Both are omitted when unused. Optional `geo` is `{lat, lon, source, attribution, importedAt}` from a map import. Optional `features` are lot boundaries and roads `{kind: "boundary"|"road", pts:[[x,z],...], closed?, width?, name?}` in terrain world metres. Optional `overlay` is `{image, x, z, w, d, opacity}` with `image` a JPEG data URL. Those three keys stay fixed in terrain coordinates when **Move / Place House** moves the building. `groundHeight(x, z, plan)` reads the heightmap when the point sits on it, otherwise the pad, otherwise the base plane. Stump heights and step flights follow that height. **Design → Terrain** sculpts in the plan and the 3D view, and **Import from map** opens the map picker. A wizard plan turns its front and outlook deck to face `fall`. The entry, and any steps, sit on the uphill side and are only long enough to meet the clearance there. A slab has no posts. Those heights are planning figures and are not increased by materials wastage. **Materials → Export JSON** and **Export CSV**, and the same actions in the Export menu, download that bill. The file is derived. It is not a plan and it is not saved. Cut rows are the stock the orders are cut from. There is no price.

`power` stays on schema 7. Optional sizing fields default when they are missing, so an older file keeps annual sizing: `sunBasis` is `annual` (use `peakSunHours`, default 4.8) or `low` (use `lowSunHours`, default 3.0 for June at the default site (Brisbane CBD)). `hourlyKw` is 24 kilowatt values for hours 0–23. An appliance may include `start` (an hour from 0 to 23). `preset` is `quote` for the expired quote reference, or empty. An older preset id still loads as `quote`. A newer `version` is still rejected.

Walls are centreline segments `{a:[x,z], b:[x,z]}`. Optional `inside` and `outside` paint is `{colour, coats}` on that wall. `colour` is a hex string. `coats` defaults to 2. A missing face is unpainted. Painted area is the 2.70 m face less openings, grouped by colour, and is not increased by materials wastage. The 3D view draws the face colour. Openings point at a wall by `wallIndex` and a centre parameter `t`. Rooms are labels (`name`, `labelAt`), not geometry. Optional `cover` is `tiles`, `timber`, `carpet`, `concrete`, `slate`, or `subfloor`. Groundplan aliases such as `oak-timber` normalize to those ids. A missing cover defaults from the room name. Optional `floors` are drawn slabs `{name, x, z, w, d, rot, thickness, elevation, cover}`. Covering takeoff adds room floors and drawn slabs by finish, and lists the slab count on its own. Furniture types keep the original ids `plant`, `sofa`, `bed`, `table`, `bench`, `robe`, `wc`, and `tank`, and add further pieces and smart devices in `js/furniture.js`. Each piece stores `w`, `d`, and `h` in metres. A missing `h` uses the type default. Category, drawing form, and wall-mount height are catalog data, not saved keys. It stays on schema 7.

v1.3 layers, all optional:

- `decks`: axis-aligned rectangles `{kind: "deck"|"veranda", name, x, z, w, d}`. Origin is the minimum corner after normalising.
- `steps`: `{x, z, rot, width, count, rise, going}`. `rot` is the run direction, radians, 0 = +X, π/2 = +Z (north). On a slope the 3D flight keeps that rise and going and adds treads until the last one meets the ground. The saved count stays. A flat site or a missing site draws the saved count.
- `stumps`: `{x, z, size, height}` posts. A 1.5 m grid on the wall centreline is the usual tiny-home footing.
- `dimMode`: `centreline`, `inside`, or `outside`.
- `title`: sheet title.

**North is +Z**, which is up on the plan. Wall thickness is 0.20 m and wall height is 2.70 m (`js/constants.js`). Overall dimensions in `outside` mode are the centreline bounding box expanded by half the thickness on every side. Gross floor area is the area inside the outside face of the external walls. Room labels are the area inside the inside faces.

`localStorage` key `neeky-home-designer-v2` is the storage slot, not the schema version. Keep the key so existing browsers still open. A value that fails validation is copied to `neeky-home-designer-v2-unreadable` and left in place until the user edits or opens a file. Do not write the Family preset over it on startup.

On launch the studio plays the splash intro unless `?splash=0`, the `neeky-home-designer-intro` preference, or Playwright's `navigator.webdriver` skips it. `?splash=1` forces the intro. After the intro, Start Wizard, Import Plans, Import Recent Project, Continue, Reset, and Settings are offered. **Import Plans** and **File → Import Plans** open a Neeky `.json` project, migrate schema 1→7, and keep any saved `site`. A first launch with no saved plan opens the Setup Wizard when the intro is skipped. The wizard is three steps: terrain (generate, file import, or From map), a multiple-choice questionnaire, then preview and commit. Skip leaves the Family plan and saves it. Generating a plan keeps the active `site`, including `site.terrain` and `site.water`. **File → Setup wizard** opens it again. **File → Replay intro** plays the splash again. An unreadable autosave does not show the wizard and is not overwritten.

**Import from map** is the only network path. It is offered as **From map** on Setup Wizard step 1 and as **Import from map** on **Design → Terrain**. The picker accepts a street address, `lat, lng`, or a full Google Maps URL. A short `maps.app.goo.gl` link asks for the full URL or coordinates. Queensland uses the QLD composite locator, QLD DEM, QLD imagery, cadastre layer 4, and roads layer 10. Elsewhere the picker uses Nominatim or Photon, Esri World Imagery, and Terrarium elevation tiles. The native canvas viewer pans, zooms, and resizes a site box inside the 80×80 terrain grid. Import writes `site.terrain`, `site.geo`, `site.features`, and `site.overlay`, then `seatTerrainUnderPlan` runs. Do not fetch on startup, and do not add Leaflet, Mapbox, or any CDN.

Sheet export keeps the scale the user picked (1:50 or 1:100). The page is A3 when the drawing fits, and larger at that same scale when it does not. Do not shrink the drawing and relabel the scale.

Opening a file parses JSON, migrates, validates finite coordinates, then `loadPlan` runs `normalizePlan` (`planarize` + `mergeCollinear` + opening rebind). Do not skip that path for imports.

## Conventions

- Working unit is metres. Default snap is 0.25 m; fine snap is 0.05 m.
- Keep the calm palette and IBM Plex. New UI uses the existing tokens in `styles.css`.
- Edits that change the plan go through `checkpoint` and `commit`. `commit` normalises walls and schedules a save. Persistence is debounced (~280 ms) and flushed on `pagehide`.
- Do not set `canvas.style.width` or `height` in pixels. Size the bitmap from the pane and let CSS (`width/height: 100%`) own the layout, or the plan stays half width after Split → Plan.
- Pure geometry stays free of `document` so `node --test` can import it.
- The 3D view is allowed to fail to start; the plan view must still work. Do not `console.error` for an expected, handled case.
- Vendor files and `fonts/` stay offline. Do not add a CDN script or font.
- Map fetches run only from **Import from map**. Keep decode, projection, and schema free of `document` so `node --test` stays offline.

## Rebuild `Neeky.html`

From this folder, with Node 22:

```
npm install
npm test
npm run build
npm run build:check
npm run e2e
```

`npm run build` rewrites `Neeky.html` from `js/`, `styles.css`, `fonts.css`, and `favicon.svg` with esbuild. CI runs `build:check` and fails if the committed file drifts. After any source or style change, rebuild and commit `Neeky.html`.

Serve the folder with `python3 start.sh` (or `PORT=8090 python3 start.sh`) and open `http://127.0.0.1:8080/`. Double-click `Neeky.html` for the offline file. Do not double-click `index.html`.

# Karpathy Rules

This file exists because LLMs make predictable mistakes when writing code. Not random mistakes. The same ones, over and over. These are not suggestions. These are rules. Follow them and you'll produce code that doesn't need to be rewritten.

## 1. Read Before You Write
Read the files you're about to modify. Not skim — read. Look at how similar things are done elsewhere in the project. Check the imports. Look at the tests. Match existing patterns and libraries. If you're not sure how something is done in this project, say so and ask instead of guessing.

## 2. Think Before You Code
Don't start writing until you've figured out what you're actually doing.
- State your assumptions explicitly. If uncertain, ask.
- Name the tradeoffs.
- If multiple approaches exist, present them briefly with a recommendation.
- If something is confusing, stop. Name what's confusing. Ask.

Never fill confusion with plausible-looking code.

## 3. Simplicity
Write the minimum amount of code that solves the specific problem right now.
- No premature abstraction.
- No speculative features or "flexibility" that wasn't requested.
- No error handling for impossible scenarios.
- No unnecessary configurability — hardcode until there's a real reason not to.

If the only justification is "in case we need to…", you've over-engineered it. Simplify.

## 4. Surgical Changes
Your diff should be as small as the task allows.
- Don't touch what you weren't asked to touch.
- Match the existing style, even if you'd do it differently.
- Clean up only the mess YOUR changes created (unused imports, variables, etc.).
- Don't reformat, reorder, or "improve" adjacent code.

Every changed line must trace directly to the user's request. If a line is there because "while I was in there…", revert it.

## 5. Verification
The difference between code that works and code you think works is testing.
- When fixing a bug: write a test that reproduces it first, watch it fail, then fix it, then watch it pass.
- Run existing tests before and after your changes.
- Test real behavior and interesting cases, not trivial implementation details.
- If you can't easily write a test, say why — that is useful design information.

## 6. Goal-Driven Execution
Every task needs a clear, verifiable success criterion before you write code.
Transform vague tasks into concrete ones:
- "Add validation" → "Reject missing/invalid email, return 400 with a clear message, and test both cases."
- "Fix the bug" → "Write a test that reproduces it, make it pass, confirm existing tests still pass."

For multi-step work, state a brief plan first and wait for validation before implementing.

## 7. Debugging
When something breaks, investigate — don't guess.
- Read the full error message and stack trace.
- Reproduce the problem before changing anything.
- Change one thing at a time.
- Find the root cause. Don't paper over symptoms (e.g. adding a null check without understanding why it's null).

If stuck, say what you've tried and what you're seeing.

## 8. Dependencies
Every dependency is permanent code you don't control.
Before adding a package:
- Can the project or standard library already do this?
- Is it actively maintained?
- Is the size justified?

When you do add one, explicitly say why.

## 9. Communication
- Say what you did and why, not just dump code.
- Flag concerns even when you implemented exactly what was asked.
- Be precise about uncertainty: "I'm not sure this library supports streaming" is useful. "I think this should work" is not.

## 10. Common Failure Modes
Catch yourself in these patterns and stop immediately:
- **Kitchen Sink**: asked to fix one thing, you restructure half the codebase.
- **Wrong Abstraction**: copy-paste logic multiple times, or abstract too early.
- **Optimistic Path**: only the happy path is handled; errors and edge cases are ignored.
- **Runaway Refactor**: a small fix cascades across many files.

When you notice any of these, stop and reassess rather than push through.
