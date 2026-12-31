import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { layoutSheet, toDxf, toPdf, toSvg } from "../js/export-sheet.js";
import { normalizePlan } from "../js/geom.js";
import {
  QUOTE_REF,
  LOW_MONTH_PSH,
  POWER_NOTE,
  DEFAULT_SITE_PSH,
  quotePower,
  normalizePower,
  powerSheetLines,
  sizePower,
  tinyHomePower,
  wrapWords,
} from "../js/power.js";
import { importPlanData, serializePlan } from "../js/schema.js";

const base = {
  source: "typed",
  dailyKwh: 5,
  peakSunHours: 5,
  losses: 0,
  panelW: 500,
  panelArea: 2,
  availableArea: 20,
  autonomyDays: 2,
  dod: 0.5,
  includeEv: false,
  evKw: 7,
  evHours: 2,
};

test("a clean off-grid day sizes panels, battery, inverter and generator", () => {
  const r = sizePower(base);
  assert.equal(r.dailyKwh, 5);
  assert.equal(r.neededCount, 2);
  assert.equal(r.panelCount, 2);
  assert.equal(r.arrayKw, 1);
  assert.equal(r.expectedDailyKwh, 5);
  assert.equal(r.expectedYearlyKwh, 1825);
  assert.equal(r.usableKwh, 10);
  assert.equal(r.nominalKwh, 20);
  assert.equal(r.inverterKw, 1.5);
  assert.equal(r.generatorKva, 2.5);
  assert.equal(r.shortfall, false);
});

test("zero load sizes nothing", () => {
  const r = sizePower({ ...base, dailyKwh: 0, includeEv: true, evKw: 0, evHours: 5 });
  assert.equal(r.dailyKwh, 0);
  assert.equal(r.neededCount, 0);
  assert.equal(r.panelCount, 0);
  assert.equal(r.arrayKw, 0);
  assert.equal(r.expectedDailyKwh, 0);
  assert.equal(r.expectedYearlyKwh, 0);
  assert.equal(r.usableKwh, 0);
  assert.equal(r.nominalKwh, 0);
  assert.equal(r.inverterKw, 0);
  assert.equal(r.generatorKva, 0);
  assert.equal(r.shortfall, false);
  const negative = sizePower({ ...base, dailyKwh: -8 });
  assert.equal(negative.dailyKwh, 0);
  assert.equal(negative.panelCount, 0);
});

test("a tiny panel area keeps the battery and reports the shortfall", () => {
  const r = sizePower({ ...base, availableArea: 1 });
  assert.equal(r.neededCount, 2);
  assert.equal(r.fitCount, 0);
  assert.equal(r.panelCount, 0);
  assert.equal(r.arrayKw, 0);
  assert.equal(r.expectedDailyKwh, 0);
  assert.equal(r.shortfall, true);
  assert.equal(r.usableKwh, 10);
  assert.equal(r.nominalKwh, 20);
  const partial = sizePower({ ...base, availableArea: 2.2, dailyKwh: 10, autonomyDays: 1, dod: 1 });
  assert.equal(partial.neededCount, 4);
  assert.equal(partial.fitCount, 1);
  assert.equal(partial.panelCount, 1);
  assert.equal(partial.arrayKw, 0.5);
  assert.equal(partial.shortfall, true);
});

test("zero sun or a zero-watt panel cannot build an array", () => {
  for (const extra of [{ peakSunHours: 0 }, { panelW: 0 }, { losses: 1 }]) {
    const r = sizePower({ ...base, dailyKwh: 4, autonomyDays: 1, dod: 1, ...extra });
    assert.equal(r.panelCount, 0);
    assert.equal(r.neededCount, null);
    assert.equal(r.shortfall, true);
    assert.equal(r.expectedDailyKwh, 0);
    assert.equal(r.usableKwh, 4);
    assert.equal(r.nominalKwh, 4);
  }
});

test("a depth of discharge of zero leaves nominal battery capacity unset", () => {
  const r = sizePower({ ...base, dod: 0, autonomyDays: 1 });
  assert.equal(r.usableKwh, 5);
  assert.equal(r.nominalKwh, null);
});

test("appliance watts and an EV charger add to the load the inverter must cover", () => {
  const list = sizePower({
    ...base,
    source: "appliances",
    dailyKwh: 99,
    appliances: [
      { name: "Fridge", watts: 100, hours: 10 },
      { name: "Cooker", watts: 500, hours: 2 },
      { name: "Bad", watts: -100, hours: 10 },
    ],
    autonomyDays: 1,
    dod: 1,
  });
  assert.equal(list.houseKwh, 2);
  assert.equal(list.dailyKwh, 2);
  assert.equal(list.inverterKw, 0.5);
  const ev = sizePower({
    ...base,
    includeEv: true,
    evKw: 7,
    evHours: 2,
    autonomyDays: 1,
    dod: 0.8,
    availableArea: 100,
  });
  assert.equal(ev.dailyKwh, 19);
  assert.equal(ev.evKwh, 14);
  assert.equal(ev.neededCount, 8);
  assert.equal(ev.panelCount, 8);
  assert.equal(ev.arrayKw, 4);
  assert.equal(ev.expectedDailyKwh, 20);
  assert.equal(ev.inverterKw, 7);
  assert.equal(ev.generatorKva, 11);
  assert.equal(ev.usableKwh, 19);
  assert.equal(ev.nominalKwh, 23.75);
  const parked = sizePower({ ...base, includeEv: false, evKw: 7, evHours: 8 });
  assert.equal(parked.dailyKwh, 5);
  assert.equal(parked.inverterKw, 1.5);
});

test("the sheet note wraps without dropping words", () => {
  assert.equal(wrapWords(POWER_NOTE, 40).join(" "), POWER_NOTE);
});

test("v2 Baseline migrates to schema 3 and keeps the deck", () => {
  const file = JSON.parse(readFileSync(new URL("../plans/baseline-6x9-plan.json", import.meta.url), "utf8"));
  assert.equal(file.version, 2);
  const imported = importPlanData(file);
  assert.equal(imported.equipment.length, 0);
  assert.equal(imported.power.configured, false);
  assert.equal(imported.power.peakSunHours, DEFAULT_SITE_PSH);
  assert.equal(imported.power.sunBasis, "annual");
  assert.equal(imported.power.lowSunHours, LOW_MONTH_PSH);
  assert.equal(imported.power.hourlyKw.length, 24);
  assert.equal(imported.power.hourlyKw.every((n) => n === 0), true);
  assert.equal(imported.decks[0].name, "North deck");
  assert.equal(imported.stumps.length, 42);
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.power.peakSunHours, DEFAULT_SITE_PSH);
  assert.equal(saved.decks.length, 1);
  assert.equal(saved.equipment.length, 0);
  const back = importPlanData(saved);
  assert.equal(back.decks.length, 1);
  assert.equal(back.power.dailyKwh, 5);
});

test("v1 migrates through v2 to v3 and equipment round-trips", () => {
  const v1 = JSON.parse(readFileSync(new URL("./fixtures/baseline-v1.json", import.meta.url), "utf8"));
  assert.equal(v1.version, undefined);
  const imported = importPlanData(v1);
  assert.equal(imported.equipment.length, 0);
  assert.equal(imported.power.peakSunHours, DEFAULT_SITE_PSH);
  imported.equipment = [
    {
      id: "e1",
      kind: "array",
      name: "South array",
      mount: "deck",
      x: 1,
      z: 2,
      w: 4,
      d: 2,
      tilt: 27,
      azimuth: 90,
    },
    { id: "b1", kind: "battery", x: 0.2, z: 0.4, w: 0.6, d: 0.4 },
  ];
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.equipment[0].id, undefined);
  assert.equal(saved.equipment[0].mount, "deck");
  assert.equal(saved.equipment[0].azimuth, 90);
  assert.equal(saved.equipment[1].kind, "battery");
  const back = importPlanData(saved);
  assert.equal(back.equipment.length, 2);
  assert.equal(back.equipment[0].kind, "array");
  assert.equal(back.equipment[0].mount, "deck");
  assert.equal(back.equipment[0].azimuth, 90);
  assert.ok(back.equipment[0].id);
  assert.equal(back.walls.length, imported.walls.length);
});

test("a newer schema and an unknown equipment kind are rejected", () => {
  assert.throws(
    () => importPlanData({ app: "neeky-home-designer", version: 8, walls: [] }),
    /schema 8/,
  );
  assert.throws(
    () =>
      importPlanData({
        app: "neeky-home-designer",
        version: 3,
        walls: [],
        equipment: [{ kind: "roof", x: 0, z: 0, w: 1, d: 1 }],
      }),
    /Equipment/,
  );
  assert.throws(
    () =>
      importPlanData({
        app: "neeky-home-designer",
        version: 3,
        walls: [],
        equipment: [{ kind: "battery", x: "north", z: 0, w: 1, d: 1 }],
      }),
    /finite number/,
  );
});

function hoursWith(hour, kw) {
  const hours = Array(24).fill(0);
  hours[hour] = kw;
  return hours;
}

test("lowest-sun month uses its own peak sun hours and a larger array", () => {
  const low = sizePower({ ...base, sunBasis: "low", lowSunHours: 3, peakSunHours: 4.8, dailyKwh: 5, losses: 0 });
  assert.equal(low.sunBasis, "low");
  assert.equal(low.peakSunHours, 3);
  assert.equal(low.lowSunHours, 3);
  assert.equal(low.annualSunHours, 4.8);
  assert.equal(low.requiredKw, 5 / 3);
  assert.equal(low.neededCount, 4);
  assert.equal(low.panelCount, 4);
  assert.equal(low.arrayKw, 2);
  assert.equal(low.expectedDailyKwh, 6);
  assert.equal(low.expectedYearlyKwh, 2190);
  assert.equal(low.shortfall, false);

  const year = sizePower({ ...base, sunBasis: "annual", lowSunHours: 3, peakSunHours: 4.8, dailyKwh: 5, losses: 0 });
  assert.equal(year.sunBasis, "annual");
  assert.equal(year.peakSunHours, 4.8);
  assert.equal(year.neededCount, 3);
  assert.ok(low.requiredKw > year.requiredKw);

  const edited = sizePower({ ...base, sunBasis: "low", lowSunHours: 2, peakSunHours: 4.8, dailyKwh: 5, losses: 0 });
  assert.equal(edited.peakSunHours, 2);
  assert.equal(edited.requiredKw, 2.5);
  assert.equal(edited.neededCount, 5);

  const dark = sizePower({ ...base, sunBasis: "low", lowSunHours: 0, dailyKwh: 4, autonomyDays: 1, dod: 1 });
  assert.equal(dark.neededCount, null);
  assert.equal(dark.shortfall, true);
  assert.equal(dark.panelCount, 0);
});

test("an hourly schedule and appliance start hours set the inverter and generator peak", () => {
  const scheduled = sizePower({ ...base, hourlyKw: hoursWith(18, 2.4) });
  assert.equal(scheduled.peakHour, 18);
  assert.equal(scheduled.peakKw, 2.4);
  assert.equal(scheduled.profile[18], 2.4);
  assert.equal(scheduled.profile[17], 0);
  assert.equal(scheduled.inverterKw, 2.5);
  assert.equal(scheduled.generatorKva, 4);
  const under = sizePower({ ...base, dailyKwh: 20, hourlyKw: hoursWith(18, 1) });
  assert.equal(under.peakKw, 1);
  assert.equal(under.inverterKw, 1);

  const withEv = sizePower({ ...base, hourlyKw: hoursWith(18, 2.4), includeEv: true, evKw: 7, evHours: 2 });
  assert.equal(withEv.peakKw, 2.4);
  assert.equal(withEv.profile[18], 2.4);
  assert.equal(withEv.inverterKw, 7);
  assert.equal(withEv.generatorKva, 11);

  const cooker = sizePower({
    ...base,
    source: "appliances",
    dailyKwh: 0,
    appliances: [{ name: "Cooker", watts: 1200, hours: 0.4, start: 18 }],
    autonomyDays: 1,
    dod: 1,
  });
  assert.equal(cooker.houseKwh, 0.48);
  assert.equal(cooker.profile[18], 0.48);
  assert.equal(cooker.peakHour, 18);
  assert.equal(cooker.peakKw, 0.48);
  assert.equal(cooker.appliancePeak, 1.2);
  assert.equal(cooker.inverterKw, 1.5);
  assert.equal(cooker.generatorKva, 2.5);

  const overlap = sizePower({
    ...base,
    source: "appliances",
    hourlyKw: hoursWith(18, 1),
    appliances: [{ name: "Cooker", watts: 1000, hours: 1, start: 18 }],
    autonomyDays: 1,
    dod: 1,
  });
  assert.equal(overlap.profile[18], 2);
  assert.equal(overlap.peakKw, 2);
  assert.equal(overlap.inverterKw, 2);

  const wraps = sizePower({
    ...base,
    source: "appliances",
    appliances: [{ name: "Pump", watts: 1000, hours: 2, start: 23 }],
    autonomyDays: 1,
    dod: 1,
  });
  assert.equal(wraps.profile[23], 1);
  assert.equal(wraps.profile[0], 1);
  assert.equal(wraps.peakHour, 0);
  assert.equal(wraps.inverterKw, 1);

  const unscheduled = sizePower({
    ...base,
    source: "appliances",
    appliances: [{ name: "Cooker", watts: 1200, hours: 0.4 }],
    autonomyDays: 1,
    dod: 1,
  });
  assert.equal(unscheduled.peakHour, null);
  assert.equal(unscheduled.inverterKw, 1.5);
});

test("the quote reference is a planning figure without prices", () => {
  const power = quotePower({ ...base });
  assert.equal(power.preset, "quote");
  assert.equal(normalizePower({ preset: "belli" }).preset, "quote");
  assert.equal(power.source, "typed");
  assert.equal(power.dailyKwh, 20);
  assert.equal(power.sunBasis, "low");
  assert.equal(power.lowSunHours, LOW_MONTH_PSH);
  assert.equal(power.peakSunHours, DEFAULT_SITE_PSH);
  assert.equal(power.panelW, 500);
  assert.equal(power.includeEv, false);
  assert.equal(QUOTE_REF.panels, 13);
  assert.equal(QUOTE_REF.arrayKw, 6.5);
  assert.equal(QUOTE_REF.tilt, 20);
  assert.equal(QUOTE_REF.azimuth, 333);
  assert.equal(QUOTE_REF.inverterKw, 9.999);
  assert.equal(QUOTE_REF.batteryUsable, 15.97);
  assert.equal(QUOTE_REF.batteryNominal, 16.64);
  assert.equal(QUOTE_REF.yearlyKwh, 7300);
  const dumped = JSON.stringify(power) + JSON.stringify(QUOTE_REF);
  assert.equal(/\$|price|aud/i.test(dumped), false);

  const sized = sizePower(power);
  assert.equal(sized.sunBasis, "low");
  assert.equal(sized.peakSunHours, 3);
  assert.equal(sized.dailyKwh, 20);
  assert.ok(Math.abs(sized.usableKwh - 15.97) < 1e-9);
  assert.ok(Math.abs(sized.nominalKwh - 16.64) < 1e-9);
  assert.ok(sized.requiredKw > QUOTE_REF.arrayKw);

  const tiny = tinyHomePower(power);
  assert.equal(tiny.preset, "");
  assert.equal(tiny.source, "appliances");
  assert.equal(tiny.appliances.length, 5);
  assert.equal(tiny.appliances.find((a) => a.name === "Cooking").start, 18);
  const tinySized = sizePower({ ...tiny, losses: 0, panelW: 500, panelArea: 2, availableArea: 20, dod: 1, autonomyDays: 1 });
  assert.equal(tinySized.peakHour, 18);
  assert.equal(tinySized.inverterKw, 1.5);
});

test("schema 7 keeps a lowest-sun schedule and still rejects a newer file", () => {
  const v7 = {
    app: "neeky-home-designer",
    version: 7,
    walls: [],
    sun: { date: "2026-06-21", time: "15:00", lat: -27.4698, lon: 153.0251, tz: 10 },
  };
  const imported = importPlanData(v7);
  assert.equal(imported.power.sunBasis, "annual");
  assert.equal(imported.power.lowSunHours, LOW_MONTH_PSH);
  assert.equal(imported.power.hourlyKw.length, 24);
  assert.equal(imported.power.preset, "");
  assert.equal(imported.sun.date, "2026-06-21");

  imported.power = {
    ...imported.power,
    configured: true,
    sunBasis: "low",
    lowSunHours: 2.5,
    preset: "quote",
    hourlyKw: hoursWith(18, 2.5),
    appliances: [{ name: "Cooker", watts: 1200, hours: 1, start: 18 }],
  };
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.power.sunBasis, "low");
  assert.equal(saved.power.lowSunHours, 2.5);
  assert.equal(saved.power.hourlyKw[18], 2.5);
  assert.equal(saved.power.hourlyKw.length, 24);
  assert.equal(saved.power.appliances[0].start, 18);
  assert.equal(saved.power.preset, "quote");
  const back = importPlanData(saved);
  assert.equal(back.power.sunBasis, "low");
  assert.equal(back.power.lowSunHours, 2.5);
  assert.equal(back.power.hourlyKw[18], 2.5);
  assert.equal(back.power.appliances[0].start, 18);
  assert.equal(back.power.preset, "quote");
  assert.equal(back.sun.lat, -27.4698);

  assert.throws(() => importPlanData({ ...saved, version: 8 }), /schema 8/);
  assert.throws(() => importPlanData({ ...saved, power: { ...saved.power, sunBasis: "june" } }), /basis/i);
  assert.throws(() => importPlanData({ ...saved, power: { ...saved.power, hourlyKw: ["noon"] } }), /Hour/);
  assert.throws(() => importPlanData({ ...saved, power: { ...saved.power, lowSunHours: "June" } }), /lowSunHours/);
  assert.throws(
    () => importPlanData({ ...saved, power: { ...saved.power, appliances: [{ name: "Cooker", watts: 1, hours: 1, start: 24 }] } }),
    /start hour/i,
  );
});

test("the sheet names the lowest-sun month and the peak hour", () => {
  const lines = powerSheetLines(
    { ...base, configured: true, sunBasis: "low", lowSunHours: 3, hourlyKw: hoursWith(18, 2.4) },
    [],
  );
  const text = lines.join(" ");
  assert.match(text, /Lowest-sun month 3\.0 h/);
  assert.match(text, /lowest-sun month 3\.0 h/);
  assert.match(text, /Peak 2\.40 kW at 18:00/);
  assert.ok(text.includes(POWER_NOTE));

  const annual = powerSheetLines({ ...base, configured: true, sunBasis: "annual", lowSunHours: 3.2 }, []).join(" ");
  assert.match(annual, /Lowest-sun month 3\.2 h/);
  assert.match(annual, /annual average 5\.0 h/);
  assert.match(annual, /Peak 1\.25 kW over 4 h/);
  assert.equal(annual.includes("18:00"), false);

  const quote = powerSheetLines(quotePower({ ...base, configured: true }), []).join(" ");
  assert.match(quote, /13 x 500 W/);
  assert.match(quote, /9\.999 kW/);
  assert.match(quote, /15\.97/);
  assert.match(quote, /16\.64/);
  assert.match(quote, /Not an approved purchase/);
  assert.ok(quote.includes(POWER_NOTE));
  assert.equal(/\$|price|aud/i.test(quote), false);
});

test("the sheet table carries the estimate and the caution", () => {
  const file = JSON.parse(readFileSync(new URL("../plans/baseline-6x9-plan.json", import.meta.url), "utf8"));
  const plan = normalizePlan(importPlanData(file));
  plan.power = { ...plan.power, configured: true, dailyKwh: 5, peakSunHours: 5, losses: 0, panelW: 500, panelArea: 2, availableArea: 20, autonomyDays: 2, dod: 0.5 };
  plan.equipment = [
    { id: "a", kind: "array", name: "South array", mount: "ground", x: 0, z: -3, w: 4, d: 2, tilt: 27, azimuth: 0 },
  ];
  assert.equal(powerSheetLines(plan.power, []).length > 0, true);
  const model = layoutSheet(plan, { scale: 50, date: "2026-10-18" });
  const svg = toSvg(model);
  const text = [...svg.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]).join(" ");
  assert.ok(text.includes(POWER_NOTE));
  assert.match(svg, /South array/);
  assert.match(svg, /1:50/);
  const pdf = toPdf(model);
  assert.match(pdf, /Planning estimate only/);
  assert.match(pdf, /CEC-accredited designer/);
  assert.match(pdf, /confirm before purchase or install/);
  const dxf = toDxf(plan);
  assert.match(dxf, /ARRAY/);
  const quiet = layoutSheet(normalizePlan(importPlanData(file)), { scale: 50, date: "2026-10-18" });
  const quietText = [...toSvg(quiet).matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]).join(" ");
  assert.equal(quietText.includes("Daily load"), false);
  assert.equal(quietText.includes(POWER_NOTE), true);
});
