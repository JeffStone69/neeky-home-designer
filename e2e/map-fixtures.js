export const MAP_ORIGIN = { lat: -26.4811, lon: 152.871 };

// 64×64 green-to-brown gradient. Embedded so CI does not need ffmpeg.
const AERIAL_JPEG = Buffer.from(
  "/9j//gAQTGF2YzYwLjMxLjEwMgD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABXAAEBAQEAAAAAAAAAAAAAAAADAAUBAQEBAQEBAQEAAAAAAAAAAAACBAADBQYBEAEBAAAAAAAAAAAAAAAAAAACABEAAwEAAAAAAAAAAAAAAAAAAAIBA//AABEIAEAAQAMBEgACEgADEgD/2gAMAwEAAhEDEQA/AMAGQC8q0NpDmwM2ICUC1oLSvNgZsQEoFrQWlebAzYgJQLWhtK82BmxASAWtBaV5sDNiAlBtaC0rzYGbEBKDa0NpXmwM2ICUC/GoWpXmwM2MIGUC9C0Fp8HmwM2ICQC1obSvNgZsQEoFrQWlebAzYgJQLWgtK82BmxASgWtDaV5sDNiAlBtaC0rzYGbEBIBa0FpXmwM2ICUC1obSvNgZsYQEoF6DUDU+EzY55sQEoFrQWlmbHPNiAlAtaG0szY55sQEgFrQWlmbHPNiAlBtaC0szY55sQEoNrQ2lmbHPNiAlAtaC0szY55sQEgFrQWlmbHPNjDAkAvRtBafCZsDNiAlAs1A1K82BmxASg2tBaV5sDNiAlAtaG0rzYGbEBIDa0FpXmwM2OgSAWtBaV5sDNiAlAtaG0rzYGbEBKBa0FpXmwM2P/9k=",
  "base64",
);

function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
}
function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
}

export function writeSlopeTiff(width, height) {
  const values = [];
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) values.push(120 + i * 0.08 + j * 0.05);
  }
  const payload = Buffer.alloc(width * height * 4);
  values.forEach((v, i) => payload.writeFloatLE(v, i * 4));
  const tags = [
    [256, 3, 1, u16(width)],
    [257, 3, 1, u16(height)],
    [258, 3, 1, u16(32)],
    [259, 3, 1, u16(1)],
    [262, 3, 1, u16(1)],
    [277, 3, 1, u16(1)],
    [339, 3, 1, u16(3)],
    [273, 4, 1, null],
    [278, 3, 1, u16(height)],
    [279, 4, 1, u32(payload.length)],
  ];
  const ifdSize = 2 + tags.length * 12 + 4;
  const payloadOff = 8 + ifdSize;
  const packed = tags.map(([tag, type, count, raw]) => {
    const valueField = Buffer.alloc(4);
    if (raw && raw.length <= 4 && tag !== 273) raw.copy(valueField);
    else if (tag === 273) u32(payloadOff).copy(valueField);
    return { tag, type, count, valueField };
  });
  const header = Buffer.concat([Buffer.from("II"), u16(42), u32(8)]);
  const ifd = [u16(tags.length)];
  for (const entry of packed) ifd.push(u16(entry.tag), u16(entry.type), u32(entry.count), entry.valueField);
  ifd.push(u32(0));
  return Buffer.concat([header, ...ifd, payload]);
}

export function aerialJpeg() {
  return AERIAL_JPEG;
}

export function cadastreGeojson() {
  const { lat, lon } = MAP_ORIGIN;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { lotplan: "1RP100" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [lon - 0.00018, lat - 0.00016],
              [lon + 0.00018, lat - 0.00016],
              [lon + 0.00018, lat + 0.00016],
              [lon - 0.00018, lat + 0.00016],
              [lon - 0.00018, lat - 0.00016],
            ],
          ],
        },
      },
    ],
  };
}

export function roadsGeojson() {
  const { lat, lon } = MAP_ORIGIN;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { road_name_full: "Belli Road" },
        geometry: {
          type: "LineString",
          coordinates: [
            [lon - 0.0003, lat - 0.00022],
            [lon + 0.0003, lat - 0.0002],
          ],
        },
      },
    ],
  };
}

export async function mockMapRoutes(page) {
  const jpeg = aerialJpeg();
  const tiff = writeSlopeTiff(81, 81);
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
  };
  await page.route(/spatial-gis\.information\.qld\.gov\.au|spatial-img\.information\.qld\.gov\.au|server\.arcgisonline\.com|elevation-tiles-prod|nominatim\.openstreetmap|photon\.komoot/, async (route) => {
    const url = route.request().url();
    if (url.includes("QldCompositeLocator")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: cors,
        body: JSON.stringify({
          candidates: [{ address: "Belli Park QLD", location: { x: MAP_ORIGIN.lon, y: MAP_ORIGIN.lat } }],
        }),
      });
    }
    if (url.includes("QldDem")) {
      return route.fulfill({ status: 200, contentType: "image/tiff", headers: cors, body: tiff });
    }
    if (url.includes("LatestStateProgram") || url.includes("World_Imagery")) {
      return route.fulfill({ status: 200, contentType: "image/jpeg", headers: cors, body: jpeg });
    }
    if (url.includes("LandParcelPropertyFramework")) {
      return route.fulfill({
        status: 200,
        contentType: "application/geo+json",
        headers: cors,
        body: JSON.stringify(cadastreGeojson()),
      });
    }
    if (url.includes("RoadsAndTracks")) {
      return route.fulfill({
        status: 200,
        contentType: "application/geo+json",
        headers: cors,
        body: JSON.stringify(roadsGeojson()),
      });
    }
    return route.fulfill({ status: 404, headers: cors, body: "missing mock" });
  });
}
