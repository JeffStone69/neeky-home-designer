# Neeky Home Designer

...a plant in every corner

A calm metric floor-plan studio. Draw walls in metres, snap to a grid, then orbit the same plan as a 3D house. This folder is the whole app: no account. After you unzip it, the studio stays offline except when you click **Import from map**. That one action can look up an address, aerial imagery, elevation, and, in Queensland, lot lines and roads. The imported site is stored in the plan, so the saved file and `Neeky.html` stay offline afterwards.

Version 1.3.

## Download

On this GitHub page choose **Code → Download ZIP**, or take the zip on the latest Release. Unzip it anywhere.

## Open it

**Double-click `Neeky.html`.** That one file is the studio (code, fonts, and 3D library included). It works offline. You do not need the script for that.

If a browser blocks the double-clicked file, start the local server from this folder:

```
python3 start.sh
```

Then open http://127.0.0.1:8080/ . On Windows, double-click `start.bat` instead. Needs Python 3.

If port 8080 is already taken (the FLUX desk uses it too), pick another:

```
PORT=8090 python3 start.sh
```

Do not open `index.html` by double-click. The editable source uses JavaScript modules, and browsers only load those from the local server above.

## Units

- Working unit is **metres** only.
- Snap is **0.25 m**. Hold Alt, or click **Snap** in the status strip, for **0.05 m**.
- Walls 0.20 m thick × 2.70 m high. Doors 0.90 × 2.10 m. Windows 1.20 × 1.20 m on a 0.90 m sill.

## Files you save

Plans autosave in this browser (`localStorage`, key `neeky-home-designer-v2`). A different browser, or the double-clicked file versus the local server, keeps a separate plan. If a saved plan cannot be read, the raw copy stays under `neeky-home-designer-v2-unreadable` and is not replaced until you edit or open another file.

The top bar keeps drawing tools, Furnish, view modes, and undo close at hand. **File**, **Export**, **Design**, and **View** group the rest. **File → Save** downloads `neeky-plan.json` (schema 7). **File → Load** checks the file, migrates older plans, and repairs T-junctions before drawing. **File → Setup wizard** opens the startup wizard again. **Export → Download .glb** saves the current 3D house as a glTF binary: the walls, floors, roof, and the other solids in that view. With the framing view on, the file is the studs, plates, noggins, and rafters instead. **Plan SVG** and **Plan PDF** are drawn at 1:50 or 1:100, on A3 when the plan fits and on a larger sheet at that same scale when it does not, with dimensions, a north arrow, and a title block. **DXF** is the same drawing in metres for CAD. Design panels such as Solar, Materials, Roof, and Electrical open from **Design**. Framing, insulation, wrap, and the basement overlay sit in **View**.

The status strip switches dimensions between **outside** faces, **inside** faces, and wall **centrelines**, and always shows gross floor area (outside faces). North is up on the plan.

## Setup

On launch the studio plays a short intro. Click, Escape, Enter, or Space skips it. Sound starts muted so the browser can autoplay, and the Sound control turns the soundtrack on. When the intro ends, choose Start Wizard, Import Plans, Import Recent Project, Continue, Reset, or Settings. **Import Plans** opens a Neeky `.json` project. Tick **Don't show intro on startup** to skip it next time; **File → Replay intro** plays it again. The Setup Wizard customizes a build: rooms, foundation, entry, and extras first, then the site. Flat ground is the default, and a slope is one site option among hills, a ridge, a valley, a coastal slope, an offline import of `.glb`, `.obj`, `.ply`, `.stl`, `.las`, or a PNG/JPG heightmap, or **From map**. Open it any time from **Setup** in the top bar or **File → Setup wizard**. The first visit, when this browser has no saved plan and the intro is skipped, also opens it. **Design → Terrain → Import from map** opens the same picker. Search a street address, paste `lat, lng`, or paste a full Google Maps URL. A short `maps.app.goo.gl` link asks for the full URL. The canvas picker pans and zooms, and you drag the site box. Import stores the height grid, aerial overlay, and, in Queensland, lot boundaries and roads in the plan. Step 1 is the questionnaire for size, rooms, layout, foundation, and extras. Preset chips only fill the fields. Step 2 chooses the site. Step 3 previews the plan in 3D, with orbit, pan, and zoom, or as a flat 2D drawing; **Commit / Start Designing** replaces the workspace. **Skip** leaves the current plan. **File → Import Plans** opens a saved project. The floor stays level. Stump heights follow the slope, and the 3D view draws the ground and the floor grid on that same plane. The front and deck face downhill. The entry is on the uphill side, with only enough steps to meet the ground there.

**File → Ground section** drags a terrain section on the plan. Select it to set **Elevation (m)** — vertical height, Three.js Y — and, if needed, the pad grade and fall. A level pad can sit beside a steeper slope. Stumps and steps follow the local ground. **Design → Terrain** opens the sculpt tools: Raise, Lower, Level, Smooth, Ramp, and Wand, with brush radius and step height. After a map import the same panel shows elevation, aerial overlay, lot boundaries, and roads, with an overlay opacity slider. Drag on the plan or on the 3D ground. The plan shows elevation shading, contours, and water. A water table fills ground below the set elevation. Reset terrain, and every stroke, stay on undo. Middle-mouse drag looks around in 3D, and from the plan it opens Split and starts that 3D look. **Plan** returns to the 2D drawing. Left-drag still draws or orbits, and right-drag still pans in 3D. **3D Plan** tilts the 2D Plan pane into a cutaway extrusion: drag to rotate, right-drag or Shift-drag to pan, and scroll to zoom. **Reset to Top-Down 2D** returns to the drawing tools.

## Generate

**Generate** is local and deterministic. Type a brief (`2 bedroom apartment, 75 m², open living kitchen`) or pick Studio / Two-bed / Family. Tick **Plants, Sofa, Bed, Table, Blue-tongue** to place those pieces. Skip on the first visit loads the Family 160 m² plan.

## Solar

**Solar** sizes an off-grid or hybrid system from daily energy (typed in, or watts × hours), peak sun hours, battery days, losses, panel wattage, and the area you can fill. Size the array on the lowest-sun month (3.0 peak sun hours for June at the default site (Brisbane CBD)) or on the 4.8 hour year-round average. Both figures can be edited. An hourly load from 00:00 to 23:00, or a start hour on an appliance, draws the day's kilowatts and the peak the inverter and backup generator have to cover. **Tiny home** loads the sample appliance list. **Quote reference (planning ref)** loads an expired quote's figures for comparison: 20 kWh/day (7,300 kWh/year), 13 × 500 W, tilt 20°, azimuth 333°, a 9.999 kW hybrid inverter, and a 16.64 kWh battery with 15.97 kWh usable. It is not an approved purchase, and there is no price. The panel still reports panel count, array output, battery kilowatt-hours, inverter kilowatts, and a backup generator. Tick an EV charger (for example 7 kW) to include that load. Place the array, battery, inverter, charger, and generator on the plan. They are saved in the file and drawn as simple boxes in 3D. The roof caps the panel count at what fits on the planes after a 200 mm edge setback. An array still sits on the ground, on a deck, or on a flat area.

The plan SVG and PDF include the estimate. It is a planning figure only. A licensed electrician or CEC-accredited designer has to confirm it before anything is bought or installed.

## Materials

**Materials** counts studs, plates, noggins, lintels, bracing, wall lining, external cladding, floor sheets, insulation, paint, wrap, sarking, wet-area membrane, ceiling, floor coverings, subfloor joists, trim, and HVAC from the walls, openings, and rooms already on the plan. **Wrap** shows the weather and moisture barrier layer. Select a room to set tiles, timber, or carpet. Select a wall to set an inside and outside paint colour and coat count. The 3D view draws those face colours. Painted area is the wall face less openings, grouped by colour. Insulation fills the wall cavities, skipping doors and windows, and the framed roof over the wall box. Fill walls are included when the roof frames them. Type and R-value are edited on the Materials panel. **Insul** shows or hides that layer on the plan and in 3D. Stump, pier, and skid heights are listed as well, including when a slope makes them differ. A slab is noted instead of posts. Those post counts are not increased by the wastage setting. Studs are at 600 mm centres with two extra studs at each door and window. One noggin of the same section sits at mid-height between each pair of studs, and stops at a door or window. Lining and floor sheets are 2400 × 1200. When the roof fills the walls, the upper plate-to-roof area is added once to lining and once to cladding. The same list adds roof rafters, battens, roofing sheets, and ridge or apron flashing, using the one wastage setting, which starts at 10%. There is no price. **Export JSON** and **Export CSV**, on the Materials panel and in the Export menu, download the same list as quantities and units for another project to import. Cut rows are the stock those orders are cut from. Stump, pier, and skid heights stay exact, and a slab line has no posts. A framing or cut-list member longer than the longest stock length, 6 m, is flagged, and the cut list still joins it. The same planning note is on the panel, in the export, and on the plan SVG and PDF. The warnings are on that panel, in the export, and on the sheet. They are not saved.

## Roof

**Roof** is a skillion or a gable over the outside-face bounding box. Set the pitch in degrees, the eave and gable overhangs in millimetres, and, for a skillion, which side is high. **Fill walls** closes the gap between the wall top and the roof: a skillion gets the high side and both triangular sides, and a gable gets both end triangles. Turn it off to leave that infill out of the 3D view and out of the materials count. The outline is drawn on the plan and the slope is drawn in 3D. The panel reports each plane's area and the compass direction it faces, the fill-wall area, gutter length, a downpipe count, and a rainwater estimate from an editable annual rainfall. It also warns when the low eave is under the 2.10 m door or below the floor, and when the walls close into a shape the roof's bounding box does not follow. It is a planning figure only, with the same note as Solar and Materials.

## Sun

**Sun** sets a date, a clock time, and a latitude and longitude. The default is 15:00 on 21 June 2026 at the default site (Brisbane CBD) (latitude -27.4698, longitude 153.0251, UTC+10). The plan draws the shadow of the walls and roof on flat ground, and a sun mark by the north arrow. The 3D view lights the house from that sun, so the same moment casts a shadow there too. The plan SVG and PDF include the shadow and the same planning note as Solar, Materials, and Roof.

## Basement

The plan view has a collapsible plane rail on the left. **All** draws the whole plan. **Subfloor** keeps stumps, the basement, ground sections, and the ground grid. **Main** keeps walls, rooms, openings, furniture, decks, steps, and the electrical, plumbing, and HVAC pieces on the floor. **Roof** keeps the roof outline, eaves, and ridge. Switching planes does not change the saved file. A click only hits what that plane draws. Collapse the rail when you want the full canvas.

**Basement** adds an under-yard level. Width, depth, and an X/Z offset place the rectangle, or a compass extension fits it to the house and hangs the spare past the walls. The clear height starts at 2.4 m. A garage ramp drops in at 1:5 on the side you pick, meeting a sloping site or the yard on a flat one, with a door on that wall. Parking bays are marked at 2.4 m by 5.4 m. An internal stair runs up to the ground floor. **Below** ghosts that overlay on the plan. The same lines are on the SVG, PDF, and DXF. The materials list and the JSON and CSV bill add the floor, slab, walls, ramp, yard, stair opening, and bay count. Those areas are net. There is no price. An old plan with no basement is unchanged.

## Electrical

**Electrical** places power points, lights, switches, a switchboard, data points, smoke alarms, and an EV point on the plan. Cable runs chain from click to click as power, lighting, data, or submain, each with its own colour. **Show cabling** hides or shows that layer on the plan and in 3D, and draws switchboard, wet-area, and battery clearance overlays. The Electrical panel lists derived Australian standards checks: mandatory items as errors, guidance as warnings. Trade mounting heights are defaults only. The note on that panel is a design aid — verify with a licensed electrician or certifier. `docs/au-electrical-smart-standards.md` records the clauses and sources. The materials list counts the fittings and groups the cable length by type. The same quantities are on the plan SVG, PDF, and DXF, and in the materials JSON and CSV. They are a planning estimate only. A licensed electrician has to confirm them before anything is bought or installed. The existing planning note on the materials list stays.

**MEP** adds utility lenses on the plan rail: All, Power, Data, Water, and Air. Keys 1–5 switch the lens when you are not typing. A lens dims the architecture so flow paths, headends, and room outlets stand out. **MEP** on the toolbar stamps a selected room (Kitchen, Bathroom, Creator Study, Living & Dining, Primary Bedroom), auto-routes services from the headends, and shows live capacity gauges and advisor notes. The same gauges appear when a room is selected. Saved plans stay on schema 7; `mep` is optional.

**Plumbing** places a kitchen sink, basin, shower, WC, laundry tub, hot-water unit, and a rainwater tank. Pipe runs chain the same way, as cold supply, hot supply, waste, or stormwater. **Show plumbing** hides or shows that layer on the plan and in 3D. The materials list counts the fixtures and groups the pipe length by type, without the wastage allowance, and says a licensed plumber has to confirm them. The same figures are on the sheet and in the materials export. **File → Services demonstration** opens a house with both layers already routed. **File → Hilltop Off-Grid Retreat** opens a ridge pavilion with terrain sections, an under-croft garage, rainwater tanks, and off-grid solar. The setup wizard can start from those plans too.

## Furniture

Every room starts with a plant. Hide one from the status strip, or move it. **Furnish** opens a catalog grouped by room: living, kitchen, bedroom, bathroom, laundry, office, entry, outdoor, garage, and smart-home devices. Search or pick a category, then drag a piece onto the plan. The original sofa, bed, table, bench, robe, WC, plant, and **Blue-tongue** tank keep the same type names, so an older plan still opens.

**Deck** drags an outdoor platform (the object menu can turn it into a veranda). **Steps** and **Stumps** are site layers, not walls. **File → Stump grid under house** drops posts on a 1.5 m grid along the wall centrelines. A sample is `plans/baseline-6x9-plan.json` (6 m × 9 m, with a 2 m north deck). `plans/services-demo.json` is the cabling and plumbing demonstration. `plans/hilltop-off-grid.json` is the hilltop retreat.

The tank is 1.80 × 0.60 m. It snaps to a wall, shows a lizard on the plan, and will not sit in a doorway. Delete furniture the same way as a wall: Delete tool or Backspace.

Select an object to edit its size in the floating inspector. Right-click (or long-press, or **Tools**) for rotate, nudge, duplicate, lock, and the rest.

## Layout

| Path | What it is |
| --- | --- |
| `Neeky.html` | Double-click studio. One file, rebuilt from the source. |
| `index.html`, `js/`, `styles.css` | Same studio as separate files, for editing. Serve with `start.sh` / `start.bat`. |
| `js/vendor/three.module.js` | Three.js r170 (MIT), bundled so the 3D view works offline. |
| `fonts/` | IBM Plex (OFL). See `fonts/OFL.txt`. |
| `plans/` | Example plans, including the Baseline tiny home. |
| `assets/` | Splash intro video and dusk poster. Keep this folder beside `Neeky.html` to play the video from the single-file build. If the video is missing, the dusk still is shown. |
| `LICENSE`, `NOTICE` | MIT for the app. Fonts stay under their own OFL. |

## Rebuild the single file

Editing `js/` or `styles.css` does not change `Neeky.html` until you rebuild it. Needs Node 22.

```
npm install
npm test
npm run build
```

`npm run build:check` fails if `Neeky.html` has drifted. `npm run e2e` serves the folder and opens the Baseline plan in a browser.
