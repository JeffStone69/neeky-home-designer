// Off-grid / hybrid planning estimate. Not a CEC design.
//
// Daily load is the typed kWh, or the appliance list (watts × hours / 1000).
// An included EV charger adds evKw × evHours to that energy, and its kilowatts
// are a continuous load the inverter has to cover on their own.
//
// Array kW = daily kWh / (peak sun hours × (1 − losses)).
// Losses default to 20% for temperature, inverter, cabling, soiling, mismatch.
// Panel count is the required count, or fewer when the available area cannot
// fit that many modules. Expected kWh uses the panels that fit, × sun hours ×
// (1 − losses). The year is 365 of those days.
//
// Battery usable kWh = daily load × autonomy days.
// Nominal kWh = usable / depth of discharge. 0.80 is a LiFePO4 planning
// figure; lead-acid is nearer 0.50. A depth of discharge of 0 cannot be sized.
//
// With no hourly schedule, household peak kW is the daily household energy
// spread over 4 hours, and at least the largest appliance when the list is in
// use. A 24-hour schedule, or an appliance with a start hour, replaces that
// 4-hour spread with the busiest hour. The inverter is the larger of that
// peak, the largest single appliance, and the EV charger kilowatts, rounded
// up to 0.5 kW.
// Backup generator kVA = inverter kW × 1.25 / 0.8, rounded up to 0.5 kVA
// (25% headroom, 0.8 power factor).
//
// Array sizing uses either the year-round peak sun hours or the lowest-sun
// month. June at the default site (Brisbane CBD) is the short month.

// Default site (Brisbane CBD), about 27.5°S.
// Bureau of Meteorology mean daily solar exposure along this coast is about
// 18 MJ/m², which is 5.0 kWh/m² on the horizontal (1 kWh/m² = 3.6 MJ/m²).
// A fixed array tilted near the latitude and facing north collects a similar
// amount over the year. 4.8 peak sun hours is that year-round planning figure.
// June is about 3.0 peak sun hours.
export const DEFAULT_SITE_PSH = 4.8;
export const LOW_MONTH_PSH = 3;

// Expired quote reference, kept as planning figures only. No prices.
// 7,300 kWh/year is 20.0 kWh/day. 13 × 500 W is 6.5 kW. Battery depth of
// discharge is the usable share of the nominal pack (15.97 / 16.64).
export const QUOTE_REF = {
  dailyKwh: 20,
  yearlyKwh: 7300,
  panels: 13,
  panelW: 500,
  arrayKw: 6.5,
  tilt: 20,
  azimuth: 333,
  inverterKw: 9.999,
  batteryNominal: 16.64,
  batteryUsable: 15.97,
};

// Fixed tilt near |latitude| for the default site (Brisbane CBD, about 27.5°S).
export const ARRAY_TILT = 27;

export const POWER_NOTE =
  "Planning estimate only. Have a licensed electrician / CEC-accredited designer confirm before purchase or install.";

export const EQUIP_KINDS = ["array", "battery", "inverter", "charger", "generator"];
export const MOUNTS = ["ground", "deck", "flat"];

export const EQUIP = {
  array: { w: 4, d: 2, h: 0.05, label: "Solar array" },
  battery: { w: 0.6, d: 0.4, h: 1.1, label: "Battery" },
  inverter: { w: 0.5, d: 0.22, h: 0.7, label: "Inverter" },
  charger: { w: 0.36, d: 0.18, h: 0.45, label: "EV charger" },
  generator: { w: 0.9, d: 0.55, h: 0.55, label: "Generator" },
};

export const TINY_HOME_APPLIANCES = [
  { name: "Fridge", watts: 80, hours: 24, start: 0 },
  { name: "Lights", watts: 40, hours: 5, start: 18 },
  { name: "Laptop", watts: 60, hours: 6, start: 9 },
  { name: "Water pump", watts: 400, hours: 0.5, start: 7 },
  { name: "Cooking", watts: 1200, hours: 0.4, start: 18 },
];

const HOUSE_PEAK_HOURS = 4;
const GEN_HEADROOM = 1.25;
const GEN_PF = 0.8;

function finite(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function copyHours(raw) {
  const out = emptyHours();
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < 24 && i < raw.length; i++) out[i] = Math.max(0, finite(raw[i], 0));
  return out;
}

function normalizeStart(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(23, Math.max(0, Math.round(n)));
}

function emptyHours() {
  return Array(24).fill(0);
}

export function defaultPower() {
  return {
    configured: false,
    source: "typed",
    dailyKwh: 5,
    appliances: [],
    sunBasis: "annual",
    peakSunHours: DEFAULT_SITE_PSH,
    lowSunHours: LOW_MONTH_PSH,
    hourlyKw: emptyHours(),
    preset: "",
    autonomyDays: 2,
    losses: 0.2,
    panelW: 440,
    panelArea: 2,
    availableArea: 18,
    dod: 0.8,
    includeEv: false,
    evKw: 7,
    evHours: 2,
  };
}

export function normalizePower(raw) {
  const d = defaultPower();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
  const appliances = Array.isArray(raw.appliances)
    ? raw.appliances
        .filter((a) => a && typeof a === "object")
        .map((a) => ({
          name: String(a.name || "").slice(0, 32),
          watts: Math.max(0, finite(a.watts, 0)),
          hours: Math.max(0, finite(a.hours, 0)),
          start: normalizeStart(a.start),
        }))
    : [];
  return {
    configured: raw.configured === true,
    source: raw.source === "appliances" ? "appliances" : "typed",
    dailyKwh: Math.max(0, finite(raw.dailyKwh, d.dailyKwh)),
    appliances,
    sunBasis: raw.sunBasis === "low" ? "low" : "annual",
    peakSunHours: Math.max(0, finite(raw.peakSunHours, d.peakSunHours)),
    lowSunHours: Math.max(0, finite(raw.lowSunHours, d.lowSunHours)),
    hourlyKw: copyHours(raw.hourlyKw),
    preset: raw.preset === "quote" || raw.preset === "belli" ? "quote" : "",
    autonomyDays: Math.max(0, finite(raw.autonomyDays, d.autonomyDays)),
    losses: Math.min(1, Math.max(0, finite(raw.losses, d.losses))),
    panelW: Math.max(0, finite(raw.panelW, d.panelW)),
    panelArea: Math.max(0, finite(raw.panelArea, d.panelArea)),
    availableArea: Math.max(0, finite(raw.availableArea, d.availableArea)),
    dod: Math.min(1, Math.max(0, finite(raw.dod, d.dod))),
    includeEv: raw.includeEv === true,
    evKw: Math.max(0, finite(raw.evKw, d.evKw)),
    evHours: Math.min(24, Math.max(0, finite(raw.evHours, d.evHours))),
  };
}

export function clonePower(power) {
  const p = normalizePower(power);
  return {
    ...p,
    appliances: p.appliances.map((a) => ({ ...a })),
    hourlyKw: p.hourlyKw.slice(),
  };
}

export function quotePower(prev) {
  return normalizePower({
    ...normalizePower(prev),
    configured: true,
    source: "typed",
    dailyKwh: QUOTE_REF.dailyKwh,
    sunBasis: "low",
    lowSunHours: LOW_MONTH_PSH,
    peakSunHours: DEFAULT_SITE_PSH,
    panelW: QUOTE_REF.panelW,
    autonomyDays: QUOTE_REF.batteryUsable / QUOTE_REF.dailyKwh,
    dod: QUOTE_REF.batteryUsable / QUOTE_REF.batteryNominal,
    preset: "quote",
    hourlyKw: emptyHours(),
    includeEv: false,
  });
}

export function tinyHomePower(prev) {
  return normalizePower({
    ...normalizePower(prev),
    configured: true,
    source: "appliances",
    appliances: TINY_HOME_APPLIANCES.map((a) => ({ ...a })),
    preset: "",
    hourlyKw: emptyHours(),
  });
}

function roundUp(n, step) {
  if (!(n > 0)) return 0;
  return (Math.ceil(n / step - 1e-9) * step * 1000) / 1000;
}

function applianceKwh(list) {
  let sum = 0;
  for (const a of list || []) {
    sum += (Math.max(0, Number(a.watts) || 0) * Math.max(0, Number(a.hours) || 0)) / 1000;
  }
  return sum;
}

function maxApplianceKw(list) {
  let m = 0;
  for (const a of list || []) m = Math.max(m, Math.max(0, Number(a.watts) || 0) / 1000);
  return m;
}

function loadProfile(p) {
  const hours = p.hourlyKw.slice();
  if (p.source !== "appliances") return hours;
  for (const a of p.appliances) {
    if (a.start == null) continue;
    const kw = Math.max(0, Number(a.watts) || 0) / 1000;
    let left = Math.max(0, Number(a.hours) || 0);
    if (!(kw > 0) || !(left > 0)) continue;
    let h = a.start;
    let guard = 0;
    while (left > 1e-9 && guard < 48) {
      const slice = Math.min(1, left);
      hours[h] += kw * slice;
      left -= slice;
      h = (h + 1) % 24;
      guard += 1;
    }
  }
  return hours;
}

function profilePeak(hours) {
  let peakKw = 0;
  let peakHour = null;
  for (let i = 0; i < hours.length; i++) {
    if (hours[i] > peakKw) {
      peakKw = hours[i];
      peakHour = i;
    }
  }
  return { peakKw, peakHour };
}

export function formatHour(hour) {
  if (hour == null || !Number.isFinite(Number(hour))) return "";
  return `${String(hour).padStart(2, "0")}:00`;
}

export function peakSummary(r) {
  if (r.peakHour != null) return `Peak ${formatNum(r.peakKw)} kW at ${formatHour(r.peakHour)}`;
  const spread = r.houseKwh / HOUSE_PEAK_HOURS;
  if (r.housePeak > spread + 1e-9) return `Peak ${formatNum(r.housePeak)} kW`;
  return `Peak ${formatNum(r.housePeak)} kW over ${HOUSE_PEAK_HOURS} h`;
}

export function sizePower(raw, opts = {}) {
  const p = normalizePower(raw);
  const houseKwh = p.source === "appliances" ? applianceKwh(p.appliances) : p.dailyKwh;
  const evKwh = p.includeEv ? p.evKw * p.evHours : 0;
  const dailyKwh = houseKwh + evKwh;
  const sizingPsh = p.sunBasis === "low" ? p.lowSunHours : p.peakSunHours;
  const derate = p.losses >= 1 ? 0 : 1 - p.losses;
  const panelKw = p.panelW / 1000;
  let requiredKw = 0;
  let neededCount = 0;
  if (dailyKwh > 0) {
    if (!(sizingPsh > 0) || !(derate > 0) || !(panelKw > 0)) {
      requiredKw = Infinity;
      neededCount = null;
    } else {
      requiredKw = dailyKwh / (sizingPsh * derate);
      neededCount = Math.ceil(requiredKw / panelKw - 1e-9);
    }
  }
  const fitCount = p.panelArea > 0 ? Math.floor((p.availableArea + 1e-9) / p.panelArea) : 0;
  const roofFit =
    opts.roofFit == null || !Number.isFinite(Number(opts.roofFit))
      ? null
      : Math.max(0, Math.floor(Number(opts.roofFit) + 1e-9));
  const uncapped = neededCount == null ? 0 : Math.min(neededCount, Math.max(0, fitCount));
  const panelCount = roofFit == null ? uncapped : Math.min(uncapped, roofFit);
  const arrayKw = panelCount * panelKw;
  const expectedDailyKwh = arrayKw * sizingPsh * derate;
  const usableKwh = dailyKwh * p.autonomyDays;
  let nominalKwh = 0;
  if (usableKwh > 0) nominalKwh = p.dod > 0 ? usableKwh / p.dod : null;
  const profile = loadProfile(p);
  const { peakKw, peakHour } = profilePeak(profile);
  const appliancePeak = p.source === "appliances" ? maxApplianceKw(p.appliances) : 0;
  const housePeak = Math.max(peakHour == null ? houseKwh / HOUSE_PEAK_HOURS : peakKw, appliancePeak);
  const evPeak = p.includeEv ? p.evKw : 0;
  const inverterKw = roundUp(Math.max(housePeak, evPeak), 0.5);
  const generatorKva = roundUp((inverterKw * GEN_HEADROOM) / GEN_PF, 0.5);
  return {
    dailyKwh,
    houseKwh,
    evKwh,
    sunBasis: p.sunBasis,
    peakSunHours: sizingPsh,
    lowSunHours: p.lowSunHours,
    annualSunHours: p.peakSunHours,
    profile,
    peakKw,
    peakHour,
    housePeak,
    appliancePeak,
    preset: p.preset,
    losses: p.losses,
    panelW: p.panelW,
    requiredKw,
    neededCount,
    fitCount,
    roofFit,
    roofCapped: roofFit != null && panelCount < uncapped,
    panelCount,
    arrayKw,
    expectedDailyKwh,
    expectedYearlyKwh: expectedDailyKwh * 365,
    autonomyDays: p.autonomyDays,
    usableKwh,
    dod: p.dod,
    nominalKwh,
    inverterKw,
    generatorKva,
    includeEv: p.includeEv,
    evKw: p.evKw,
    shortfall: dailyKwh > 0 && (neededCount == null || panelCount < neededCount),
  };
}

export function powerIsActive(power, equipment) {
  return !!(power?.configured || (equipment || []).length);
}

export function formatNum(n, digits = 2) {
  if (n == null || !Number.isFinite(Number(n))) return "-";
  const f = 10 ** digits;
  return (Math.round(Number(n) * f) / f).toFixed(digits);
}

export function powerStatusLine(power, equipment, opts) {
  if (!powerIsActive(power, equipment)) return "";
  const r = sizePower(power, opts);
  const battery = r.nominalKwh == null ? r.usableKwh : r.nominalKwh;
  return `solar ${formatNum(r.arrayKw)} kW · battery ${formatNum(battery)} kWh`;
}

export function powerInspectorText(power, opts) {
  const r = sizePower(power, opts);
  const nominal = r.nominalKwh == null ? "-" : `${formatNum(r.nominalKwh)} kWh`;
  const basis = r.sunBasis === "low" ? "lowest-sun month" : "annual";
  const peak = r.peakHour == null ? `${formatNum(r.housePeak)} kW` : `${formatNum(r.peakKw)} kW at ${formatHour(r.peakHour)}`;
  return `${r.panelCount} panels · ${formatNum(r.arrayKw)} kW · ${basis} ${formatNum(r.peakSunHours, 1)} h · peak ${peak} · ${formatNum(r.expectedDailyKwh)} kWh/day · battery ${formatNum(r.usableKwh)} / ${nominal} · inverter ${formatNum(r.inverterKw)} kW · generator ${formatNum(r.generatorKva)} kVA`;
}

export function wrapWords(text, max) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) cur = w;
    else if (`${cur} ${w}`.length <= max) cur = `${cur} ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function powerSheetLines(power, equipment, opts) {
  if (!powerIsActive(power, equipment)) return [];
  const r = sizePower(power, opts);
  const nominal = r.nominalKwh == null ? "-" : `${formatNum(r.nominalKwh)} kWh`;
  const lines = [
    "Power",
    `Daily load ${formatNum(r.dailyKwh)} kWh`,
    `Lowest-sun month ${formatNum(r.lowSunHours, 1)} h`,
    `Sizing ${r.sunBasis === "low" ? "lowest-sun month" : "annual average"} ${formatNum(r.peakSunHours, 1)} h`,
    peakSummary(r),
    `Panels ${r.panelCount} x ${formatNum(r.panelW, 0)} W`,
    `Array ${formatNum(r.arrayKw)} kW`,
    `Expected ${formatNum(r.expectedDailyKwh)} kWh/day`,
    `Year ${formatNum(r.expectedYearlyKwh, 0)} kWh`,
    `Battery ${formatNum(r.usableKwh)} usable`,
    `Nominal ${nominal}`,
    `DoD ${formatNum(r.dod * 100, 0)}%`,
    `Inverter ${formatNum(r.inverterKw)} kW`,
    `Generator ${formatNum(r.generatorKva)} kVA`,
  ];
  if (r.roofFit != null) lines.push(`Roof fits ${r.roofFit} panels`);
  if (r.roofCapped) lines.push(`Roof caps the array at ${r.panelCount} of ${r.neededCount == null ? "-" : r.neededCount}`);
  else if (r.shortfall) lines.push(`Fits ${r.panelCount} of ${r.neededCount == null ? "-" : r.neededCount} panels`);
  if (r.preset === "quote") {
    lines.push(`Quote ${QUOTE_REF.panels} x ${formatNum(QUOTE_REF.panelW, 0)} W`);
    lines.push(`Tilt ${QUOTE_REF.tilt} deg, azimuth ${QUOTE_REF.azimuth}`);
    lines.push(`Quote inverter ${formatNum(QUOTE_REF.inverterKw, 3)} kW`);
    lines.push(`Quote battery ${formatNum(QUOTE_REF.batteryUsable)} / ${formatNum(QUOTE_REF.batteryNominal)} kWh`);
    lines.push("Not an approved purchase.");
  }
  lines.push(...wrapWords(POWER_NOTE, 40));
  return lines;
}

export function normalizeEquip(e) {
  const w = Number(e?.w) || 0;
  const d = Number(e?.d) || 0;
  return {
    ...e,
    x: w < 0 ? (Number(e.x) || 0) + w : Number(e.x) || 0,
    z: d < 0 ? (Number(e.z) || 0) + d : Number(e.z) || 0,
    w: Math.abs(w),
    d: Math.abs(d),
  };
}

function rotateEquipPoint(x, z, cx, cz, rot) {
  if (!rot) return [x, z];
  const dx = x - cx;
  const dz = z - cz;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [cx + dx * c - dz * s, cz + dx * s + dz * c];
}

export function equipmentCorners(eq) {
  const r = normalizeEquip(eq);
  const rot = Number(r.rot) || 0;
  const cx = r.x + r.w / 2;
  const cz = r.z + r.d / 2;
  return [
    [r.x, r.z],
    [r.x + r.w, r.z],
    [r.x + r.w, r.z + r.d],
    [r.x, r.z + r.d],
  ].map(([x, z]) => rotateEquipPoint(x, z, cx, cz, rot));
}

export function pointInEquipment(p, eq) {
  const r = normalizeEquip(eq);
  const rot = Number(r.rot) || 0;
  const cx = r.x + r.w / 2;
  const cz = r.z + r.d / 2;
  const local = rotateEquipPoint(p[0], p[1], cx, cz, -rot);
  return local[0] >= r.x - 1e-6 && local[0] <= r.x + r.w + 1e-6 && local[1] >= r.z - 1e-6 && local[1] <= r.z + r.d + 1e-6;
}

export function cleanEquipment(raw) {
  if (!raw || typeof raw !== "object") return null;
  const kind = EQUIP_KINDS.includes(raw.kind) ? raw.kind : null;
  if (!kind) return null;
  const spec = EQUIP[kind];
  const rect = normalizeEquip({
    x: finite(raw.x, 0),
    z: finite(raw.z, 0),
    w: finite(raw.w, spec.w),
    d: finite(raw.d, spec.d),
  });
  let azimuth = finite(raw.azimuth, 0);
  azimuth = ((azimuth % 360) + 360) % 360;
  return {
    kind,
    name: String(raw.name || spec.label).slice(0, 40),
    mount: MOUNTS.includes(raw.mount) ? raw.mount : "ground",
    x: rect.x,
    z: rect.z,
    w: rect.w,
    d: rect.d,
    tilt: Math.min(90, Math.max(0, finite(raw.tilt, kind === "array" ? ARRAY_TILT : 0))),
    azimuth,
    rot: finite(raw.rot, 0),
  };
}
