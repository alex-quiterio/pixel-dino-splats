import { expect, test } from "bun:test";
import { buildScene } from "@application/buildScene";
import { rasterRows, renderPixelFrame } from "@application/renderPixelFrame";
import { prepareScene, renderScene } from "@application/renderScene";
import { CREATURES } from "@domain/creatures";
import { PALETTES, paletteColors } from "@domain/palette";
import { quatAlong, quatMatrix, type Quat, type Splat } from "@domain/splat";
import { encodePly } from "@infrastructure/ply/encodePly";
import { encodePng } from "@infrastructure/png/encodePng";

for (const creature of CREATURES) {
  test(`${creature.id}: same seed grows the same creature`, () => {
    expect(buildScene(creature, 1).splats).toEqual(buildScene(creature, 1).splats);
  });

  test(`${creature.id}: frames only contain palette colours (true pixel art)`, () => {
    const scene = buildScene(creature, 0);
    const f = renderScene(scene, { size: 64, yaw: 0.5, t: 0.7 });
    const allowed = new Set(paletteColors(scene.palette).map((c) => c.join(",")));
    let opaque = 0;
    for (let i = 0; i < f.data.length; i += 4) {
      if (f.data[i + 3] === 0) continue;
      opaque++;
      expect(allowed.has(`${f.data[i]},${f.data[i + 1]},${f.data[i + 2]}`)).toBe(true);
    }
    expect(opaque).toBeGreaterThan(300);
  });

  test(`${creature.id}: pose is a pure function of time`, () => {
    const { splats } = buildScene(creature, 0);
    expect(creature.pose(splats, 1.3)).toEqual(creature.pose(splats, 1.3));
  });
}

for (const creature of CREATURES) {
  test(`${creature.id}: bands rendered separately stitch into exactly the full frame`, () => {
    const scene = buildScene(creature, 0);
    const view = { size: 80, yaw: 1.1, t: 2.3 };
    const full = renderScene(scene, view).data;
    const cuts = [0, 17, 18, 40, 80];
    const stitched = new Uint8ClampedArray(full.length);
    for (let k = 0; k < cuts.length - 1; k++) {
      const band = renderScene(scene, { ...view, rows: [cuts[k]!, cuts[k + 1]!] });
      expect(band.height).toBe(cuts[k + 1]! - cuts[k]!);
      stitched.set(band.data, cuts[k]! * 80 * 4);
    }
    expect(Bun.deepEquals(stitched, full)).toBe(true);
  });
}

test("ply has header + 17 floats per splat", () => {
  const scene = buildScene(CREATURES[0]!, 0);
  const ply = encodePly(scene.splats);
  const text = new TextDecoder().decode(ply.subarray(0, 600));
  expect(text.startsWith("ply\n")).toBe(true);
  expect(ply.length).toBe(text.indexOf("end_header\n") + 11 + scene.splats.length * 17 * 4);
});

test("png has signature", () => {
  expect(Array.from(encodePng(1, 1, new Uint8ClampedArray([0, 0, 0, 255])).subarray(0, 4))).toEqual([137, 80, 78, 71]);
});

test("quatAlong points a splat's x axis along the given direction", () => {
  for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0.3, -0.5, 0.8]] as const) {
    const n = Math.hypot(...d);
    for (const roll of [0, 1.1]) {
      const m = quatMatrix(quatAlong(d, roll));
      for (let i = 0; i < 3; i++) expect(m[i]![0]).toBeCloseTo(d[i]! / n, 6);
    }
  }
});

test("a rotated splat draws a stroke along its long axis", () => {
  const pal = PALETTES[0]!;
  const stroke = (rotation?: Quat): Splat[] => [{ position: [0, 0, 0], scale: [2, 0.08, 0.08], color: pal.body[2]!, opacity: 1, ...(rotation ? { rotation } : {}) }];
  const extent = (splats: Splat[]) => {
    const f = renderPixelFrame(splats, pal, { width: 64, height: 64, yaw: 0, pitch: 0, target: [0, 0, 0], span: 10 });
    let [w, h] = [0, 0];
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (f.data[(y * 64 + x) * 4 + 3]) { w = Math.max(w, Math.abs(x - 31.5)); h = Math.max(h, Math.abs(y - 31.5)); }
    return { w, h };
  };
  const flat = extent(stroke());
  const upright = extent(stroke(quatAlong([0, 1, 0])));
  expect(flat.w).toBeGreaterThan(flat.h * 3);
  expect(upright.h).toBeGreaterThan(upright.w * 3);
});

test("a frame prepared for a strip only keeps splats that reach it, and draws the same strip", () => {
  const scene = buildScene(CREATURES.find((c) => c.id === "kitsune")!, 0);
  const view = { size: 128, yaw: 0.7, t: 1.9 };
  const full = renderScene(scene, view).data;
  const all = prepareScene(scene, view).P.count;
  const strip = prepareScene(scene, { ...view, rows: [40, 72] });
  expect(strip.P.count).toBeLessThan(all);
  expect(Bun.deepEquals(rasterRows(strip, [40, 72]).data, full.slice(40 * 128 * 4, 72 * 128 * 4))).toBe(true);
});

test("a tilted stroke leans the same way on screen as in the world", () => {
  const pal = PALETTES[0]!;
  // a stroke rising to the right: its upper end must land up and to the right on screen (screen y points down)
  const splats: Splat[] = [{ position: [0, 0, 0], scale: [2, 0.08, 0.08], color: pal.body[2]!, opacity: 1, rotation: quatAlong([1, 1, 0]) }];
  const f = renderPixelFrame(splats, pal, { width: 64, height: 64, yaw: 0, pitch: 0, target: [0, 0, 0], span: 10 });
  const lit = (x: number, y: number) => f.data[(y * 64 + x) * 4 + 3]! > 0;
  expect(lit(38, 25)).toBe(true); // up-right
  expect(lit(25, 38)).toBe(true); // down-left
  expect(lit(38, 38)).toBe(false); // down-right
  expect(lit(25, 25)).toBe(false); // up-left
});
