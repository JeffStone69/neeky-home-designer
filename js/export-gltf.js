import { GLTFExporter } from "./vendor/GLTFExporter.js";
import { buildHouse } from "./house3d.js";

export function houseGlb(plan) {
  const exporter = new GLTFExporter();
  return exporter.parseAsync(buildHouse(plan), { binary: true });
}
