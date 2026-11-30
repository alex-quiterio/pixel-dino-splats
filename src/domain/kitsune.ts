import { hex, ramp, type Palette, type Rgb } from "@domain/palette";
import { createRng } from "@domain/rng";
import { clampBand, createSculptor, shadeBand, type ColorFn } from "@domain/sculpt";
import type { Splat } from "@domain/splat";
import { normalize, type Vec3 } from "@domain/vec3";

/**
 * body = the fox's coat, belly = its pale ruff, muzzle and tail tips, plate = vermilion lacquer (torii, bib);
 * extras = [marking x2, foxfire x3, stone x4, moss x2, blossom x3, gold, lacquer black x2, straw x2, paper,
 *           lantern x2, gravel x2, bark x2, iris]
 */
const kitsunePalette = (name: string, body: string[], belly: string[], fire: string[], iris: string): Palette => ({
  name,
  body: ramp(...body),
  belly: ramp(...belly),
  plate: ramp("#5a1006", "#a82410", "#dc4018", "#ff7a3c"),
  outline: hex("#120a10"),
  eyeWhite: hex("#fffaf0"),
  pupil: hex("#08040a"),
  extras: [
    ...ramp("#8a0618", "#e01e3a"),
    ...ramp(...fire),
    ...ramp("#2a2c30", "#505458", "#868884", "#bcbab0"),
    ...ramp("#22401c", "#4e8030"),
    ...ramp("#b85a76", "#f09cb2", "#ffdbe4"),
    hex("#e4b434"),
    ...ramp("#120e14", "#2c2830"),
    ...ramp("#9a7c40", "#d6bc7a"),
    hex("#f8f6ee"),
    ...ramp("#e8801c", "#ffe08c"),
    ...ramp("#8c887e", "#c6c0b2"),
    ...ramp("#261a16", "#4a362c"),
    hex(iris),
  ],
});

export const KITSUNE_PALETTES: readonly Palette[] = [
  kitsunePalette("kyubi", ["#6e300c", "#b85a1a", "#ec8e2c", "#ffc468"], ["#a8968a", "#d8cabc", "#f4ece2", "#ffffff"], ["#16408e", "#3c9cf0", "#cef6ff"], "#ffd040"),
  kitsunePalette("inari", ["#8a7e86", "#c4bab8", "#eae2da", "#fffaf2"], ["#a89c98", "#d8cec6", "#f4eee6", "#ffffff"], ["#16408e", "#3c9cf0", "#cef6ff"], "#f0a818"),
  kitsunePalette("yako", ["#12121c", "#232334", "#3a3a54", "#5e5e86"], ["#4e4e6c", "#8282a2", "#b4b4cc", "#e2e2f2"], ["#3a1666", "#a050f0", "#f2d4ff"], "#c8ff60"),
];

export const KITSUNE_VIEW = { target: [0, 2.4, -0.6] as Vec3, span: 9.8, pitch: 0.12 };

// rig groups (Splat.rig.group); tails are TAIL + k, foxfire FIRE + k
const HEAD = 1;
const EAR_L = 2;
const EAR_R = 3;
const EYE = 4;
const CHEST = 5;
const SHIDE = 6;
const LAMP = 7;
const PETAL = 8;
const TAIL = 10;
const FIRE = 30;
const TAILS = 9;
const ORBS = 7;

const DAIS_TOP = 0.42;
/** The fox (body, head, tails) is sculpted at 1x and then grown about the centre of the dais. */
const FOX_SCALE = 1.35;
const grow = (p: Vec3): Vec3 => [p[0] * FOX_SCALE, DAIS_TOP + (p[1] - DAIS_TOP) * FOX_SCALE, p[2] * FOX_SCALE];
const NECK_RAW: Vec3 = [0, 1.62 + DAIS_TOP, 0.3];
const TAIL_BASE: Vec3 = [0, 0.5 + DAIS_TOP, -0.72];
const EAR_BASE = (sd: number): Vec3 => [sd * 0.17, 2.2 + DAIS_TOP, 0.3];
const NECK = grow(NECK_RAW);
const TAIL_PIVOT = grow(TAIL_BASE);
const EAR_PIVOT = (sd: number): Vec3 => grow(EAR_BASE(sd));
const TORII_Z = -2.6;

const lerp3 = (a: Vec3, b: Vec3, f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
const argmax = (v: Vec3): 0 | 1 | 2 => {
  const [a, b, c] = [Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2])];
  return a >= b && a >= c ? 0 : b >= c ? 1 : 2;
};
const fract = (x: number) => x - Math.floor(x);

/** Where a tail's spine is at s (0 at the rump, 1 at the tip): nine tails fanned like a halo behind the fox. */
function tailSpine(k: number, s: number): Vec3 {
  const th = ((k - (TAILS - 1) / 2) / ((TAILS - 1) / 2)) * 1.42;
  const L = 2.75 - Math.abs(th) * 0.2;
  const rise = Math.sin(s * Math.PI * 0.62);
  const curl = s ** 3 * 0.45;
  return [
    TAIL_BASE[0] + Math.sin(th) * (L * s * 0.95 + curl),
    TAIL_BASE[1] + Math.cos(th) * L * rise * 0.95 + 0.2 * s - (Math.abs(th) > 1 ? curl * 0.6 : 0),
    TAIL_BASE[2] - 0.55 * s - 0.25 * Math.sin(Math.PI * s) + Math.abs(th) * 0.12 * s,
  ];
}
const tailRadius = (s: number) => 0.035 + 0.19 * Math.sin(Math.PI * Math.min(1, s * 1.08)) ** 0.8;

/** Foxfire: little flames circling the fox. */
function orbCentre(k: number, t: number): Vec3 {
  const a = (k / ORBS) * Math.PI * 2 + t * 0.45;
  return [Math.cos(a) * 2.55, 1.9 + DAIS_TOP + 0.5 * Math.sin(t * 1.3 + k * 1.7), 0.1 + Math.sin(a) * 1.9];
}

export function buildKitsune(seed: number, palette: Palette): Splat[] {
  const rng = createRng(seed + 21000);
  const { splats, shell, limb, dot, setDensity } = createSculptor(rng, 150);
  const X = palette.extras;
  const [MARK_D, MARK] = [X[0]!, X[1]!];
  const FOX_FIRE = X.slice(2, 5);
  const STONE = X.slice(5, 9);
  const [MOSS_D, MOSS] = [X[9]!, X[10]!];
  const PINK = X.slice(11, 14);
  const GOLD = X[14]!;
  const [LAC, LAC_L] = [X[15]!, X[16]!];
  const [STRAW, STRAW_L] = [X[17]!, X[18]!];
  const PAPER = X[19]!;
  const [LAMP_C, LAMP_L] = [X[20]!, X[21]!];
  const [GRAVEL, GRAVEL_L] = [X[22]!, X[23]!];
  const [BARK, BARK_L] = [X[24]!, X[25]!];
  const IRIS = X[26]!;
  const COAT = palette.body;
  const PALE = palette.belly;
  const PINK_IN = [PALE[1]!, X[12]!] as const; // inner ear: pale, blushing pink in the middle
  const RED = palette.plate;
  const dark = palette.name === "yako";
  const tipColour = (b: number): Rgb => (palette.name === "yako" ? FOX_FIRE[Math.min(2, Math.max(1, b - 1))]! : PALE[clampBand(b + 1)]!);

  const rig = (group: number, weight: number) => ({ group, weight });
  const tagFrom = (from: number, r: (s: Splat) => Splat["rig"]) => {
    for (let i = from; i < splats.length; i++) {
      const s = splats[i]!;
      const g = r(s);
      if (g) splats[i] = { ...s, rig: g };
    }
  };

  /** Long fur on an ellipsoid: each hair-clump splat is stretched along `flow`, laid over the surface. */
  function fur(c: Vec3, r: Vec3, dens: number, len: number, flow: Vec3, colour: ColorFn, rigAt?: (p: Vec3) => Splat["rig"], keep?: (n: Vec3, p: Vec3) => boolean): void {
    const avg = (r[0] + r[1] + r[2]) / 3;
    const count = Math.round(4 * Math.PI * avg * avg * dens);
    for (let k = 0; k < count; k++) {
      const u = rng.onSphere();
      const n = normalize([u[0] / r[0], u[1] / r[1], u[2] / r[2]]);
      const q: Vec3 = [c[0] + u[0] * r[0] * rng.range(0.97, 1.05), c[1] + u[1] * r[1] * rng.range(0.97, 1.05), c[2] + u[2] * r[2] * rng.range(0.97, 1.05)];
      if (keep && !keep(n, q)) continue;
      const fd = flow[0] * n[0] + flow[1] * n[1] + flow[2] * n[2];
      const t = normalize([flow[0] - n[0] * fd + n[0] * 0.15, flow[1] - n[1] * fd + n[1] * 0.15, flow[2] - n[2] * fd + n[2] * 0.15]);
      const ax = argmax(t);
      const dn = argmax(n);
      const L = len * rng.range(0.75, 1.3);
      const w = len * 0.34;
      const sc: [number, number, number] = [w, w, w];
      sc[ax] = L;
      if (dn !== ax) sc[dn] = w * 0.65;
      let b = shadeBand(n);
      const j = rng.next();
      if (j < 0.1) b = clampBand(b + 1);
      else if (j < 0.2) b = clampBand(b - 1);
      const p: Vec3 = [q[0] + t[0] * L * 0.4, q[1] + t[1] * L * 0.4, q[2] + t[2] * L * 0.4];
      const g = rigAt?.(p);
      splats.push({ position: p, scale: sc, color: colour(n, p, b), opacity: rng.range(0.85, 1), ...(g ? { rig: g } : {}) });
    }
  }
  /** Coat: soft streaks so the fur reads as locks, not a flat fill. */
  const coat: ColorFn = (_n, p, b) => {
    const lock = Math.sin(p[0] * 31 + p[1] * 13) * Math.sin(p[2] * 27 - p[1] * 9);
    const dorsal = p[2] < -0.25 && Math.abs(p[0]) < 0.22 + 0.1 * Math.sin(p[1] * 6) ? -1 : 0; // a darker saddle down the spine
    return COAT[clampBand(b + (lock > 0.55 ? 1 : lock < -0.7 ? -1 : 0) + dorsal)]!;
  };
  const pale: ColorFn = (_n, p, b) => PALE[clampBand(b + (Math.sin(p[0] * 29 + p[2] * 17) > 0.75 ? -1 : 0))]!;
  const headRig = (p: Vec3) => (p[1] > NECK_RAW[1] - 0.15 ? rig(HEAD, Math.min(1, (p[1] - NECK_RAW[1] + 0.15) / 0.4)) : undefined);
  const Y = DAIS_TOP;

  // ================= the fox, sitting tall on the dais, facing the visitor (+z)
  const down: Vec3 = [0, -1, -0.25];
  fur([0, 0.58 + Y, -0.28], [0.6, 0.55, 0.62], 800, 0.09, [0, -1, -0.5], coat); // haunches
  for (const sd of [-1, 1]) fur([sd * 0.36, 0.42 + Y, -0.1], [0.24, 0.38, 0.42], 800, 0.085, [0, -1, 0.3], coat); // thighs
  fur([0, 1.15 + Y, 0.08], [0.4, 0.6, 0.4], 850, 0.085, down, coat, (p) => (p[1] > 1.2 + Y ? rig(CHEST, 1) : undefined)); // body
  // long locks hanging from the chest ruff
  for (let k = 0; k < 90; k++) {
    const a = rng.range(-1.3, 1.3);
    const top: Vec3 = [Math.sin(a) * 0.3, rng.range(1.15, 1.5) + Y, 0.32 + Math.cos(a) * 0.22];
    const l = rng.range(0.15, 0.3);
    for (let f = 0; f <= 1; f += 0.2) dot([top[0] + Math.sin(a) * 0.03 * f, top[1] - l * f, top[2] + 0.04 * f], 0.026 * (1 - f * 0.5), PALE[clampBand(shadeBand([Math.sin(a), -0.3, Math.cos(a)]) + (f > 0.7 ? 1 : 0))]!, { tall: 1.8 });
  }
  // the great white ruff: chest, throat and collar
  fur([0, 1.3 + Y, 0.32], [0.34, 0.5, 0.24], 700, 0.12, [0, -1, 0.4], pale, (p) => rig(CHEST, Math.max(0, Math.min(1, (p[1] - 1.0 - Y) / 0.6))));
  fur([0, 1.6 + Y, 0.28], [0.44, 0.3, 0.36], 650, 0.14, [0, -1, 0.2], pale, headRig);
  // a braided red cord collar with a gold bell, as the shrine foxes wear
  {
    const from = splats.length;
    for (let i = 0; i < 900; i++) {
      const a = rng.range(0, Math.PI * 2);
      const tube = rng.range(0, Math.PI * 2);
      const R = 0.36 + 0.035 * Math.cos(tube);
      const p: Vec3 = [Math.cos(a) * R, 1.5 + Y + 0.035 * Math.sin(tube) - 0.06 * Math.sin(a), 0.28 + Math.sin(a) * R * 0.9];
      const braid = Math.sin(a * 26 + tube * 2) > 0;
      dot(p, 0.026, braid ? RED[3]! : RED[1]!);
    }
    shell([0, 1.35 + Y, 0.62], [0.085, 0.085, 0.085], (n) => (shadeBand(n) > 2 ? palette.eyeWhite : shadeBand(n) > 0 ? GOLD : STRAW), undefined, 0.025);
    for (let f = 0; f <= 1; f += 0.2) dot([0, 1.32 + Y, 0.7 + f * 0.01], 0.015, palette.pupil);
    tagFrom(from, () => rig(CHEST, 1));
  }
  // front legs: slim, straight, with neat paws and dark "stockings" on the golden fox
  for (const sd of [-1, 1]) {
    const legColour: ColorFn = (n, p, b) => (palette.name === "kyubi" && p[1] < 0.55 + Y ? palette.pupil : p[1] < 0.3 + Y ? PALE[b]! : coat(n, p, b));
    limb([[sd * 0.2, 1.0 + Y, 0.32], [sd * 0.21, 0.5 + Y, 0.42], [sd * 0.2, 0.1 + Y, 0.48]], 0.12, 0.08, legColour);
    shell([sd * 0.2, 0.07 + Y, 0.56], [0.1, 0.06, 0.14], legColour, undefined, 0.035);
    for (let k = 0; k < 4; k++) {
      const tx = sd * 0.2 + (k - 1.5) * 0.045;
      shell([tx, 0.05 + Y, 0.68], [0.03, 0.035, 0.035], legColour, undefined, 0.02);
      dot([tx, 0.03 + Y, 0.72], 0.012, palette.pupil);
    }
  }
  // hind feet tucked beside the haunches
  for (const sd of [-1, 1]) shell([sd * 0.5, 0.07 + Y, 0.22], [0.11, 0.06, 0.2], (n, p, b) => coat(n, p, b), undefined, 0.035);

  // ---- head: long elegant muzzle, cheek ruffs, almond eyes, crimson markings
  fur([0, 1.98 + Y, 0.4], [0.29, 0.26, 0.28], 1100, 0.07, [0, -0.4, -1], coat, () => rig(HEAD, 1));
  for (const sd of [-1, 1]) fur([sd * 0.27, 1.84 + Y, 0.3], [0.13, 0.13, 0.12], 1500, 0.075, [sd, -0.8, -0.3], pale, () => rig(HEAD, 1)); // cheek ruffs
  {
    const from = splats.length;
    const steps = 9;
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      const c: Vec3 = [0, 1.92 + Y - f * 0.06, 0.6 + f * 0.36];
      const r: Vec3 = [0.15 - f * 0.08, 0.13 - f * 0.065, 0.1];
      fur(c, r, 2000, 0.045, [0, 0, -1], (n, p, b) => (n[1] < -0.1 || Math.abs(n[0]) > 0.75 ? PALE[clampBand(b + 1)]! : coat(n, p, b)));
    }
    shell([0, 1.88 + Y, 0.99], [0.055, 0.042, 0.045], (n) => (shadeBand(n) > 2 ? STONE[1]! : palette.pupil), undefined, 0.02); // nose
    dot([0.015, 1.9 + Y, 1.03], 0.012, STONE[3]!);
    // the mouth: a long, sly line curling up at the corners
    for (const sd of [-1, 1]) {
      const pts: Vec3[] = [[sd * 0.04, 1.8 + Y, 0.96], [sd * 0.09, 1.79 + Y, 0.82], [sd * 0.14, 1.8 + Y, 0.68], [sd * 0.17, 1.84 + Y, 0.6]];
      for (let k = 0; k < pts.length - 1; k++) for (let f = 0; f < 1; f += 0.15) dot(lerp3(pts[k]!, pts[k + 1]!, f), 0.013, palette.pupil);
    }
    tagFrom(from, () => rig(HEAD, 1));
  }
  // eyes: almond-shaped, slanting up at the outer corner, gold with a slit pupil
  for (const sd of [-1, 1]) {
    const from = splats.length;
    const [ex, ey, ez] = [sd * 0.14, 2.03 + Y, 0.705]; // proud of the head fur, or the fur swallows them
    dot([ex, ey, ez], 0.085, palette.pupil, { tall: 0.55 });
    dot([ex + sd * 0.085, ey + 0.035, ez - 0.04], 0.05, palette.pupil, { tall: 0.6 });
    dot([ex, ey, ez + 0.02], 0.062, IRIS, { tall: 0.62 });
    dot([ex + sd * 0.055, ey + 0.022, ez - 0.01], 0.034, IRIS, { tall: 0.6 });
    dot([ex, ey, ez + 0.04], 0.015, palette.pupil, { tall: 2.6 });
    dot([ex - sd * 0.02, ey + 0.016, ez + 0.05], 0.014, palette.eyeWhite);
    tagFrom(from, () => rig(EYE, 1));
    // crimson markings: flame strokes rising from the inner eye over the brow, and a sweep on each cheek
    const mfrom = splats.length;
    const brow: Vec3[] = [[sd * 0.08, 2.09 + Y, 0.71], [sd * 0.12, 2.17 + Y, 0.67], [sd * 0.13, 2.26 + Y, 0.58], [sd * 0.1, 2.32 + Y, 0.48]];
    const cheek: Vec3[] = [[sd * 0.22, 1.97 + Y, 0.65], [sd * 0.3, 1.92 + Y, 0.56], [sd * 0.37, 1.9 + Y, 0.45]];
    for (const line of [brow, cheek]) {
      for (let k = 0; k < line.length - 1; k++) {
        for (let f = 0; f < 1; f += 0.12) {
          const w = 0.018 * (1 - ((k + f) / line.length) * 0.6);
          dot(lerp3(line[k]!, line[k + 1]!, f), w, k === 0 ? MARK_D : MARK);
        }
      }
    }
    tagFrom(mfrom, () => rig(HEAD, 1));
  }
  {
    // whiskers fanning from the muzzle, and black eyeliner flicks at the outer corners
    const from = splats.length;
    for (const sd of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const root: Vec3 = [sd * 0.07, 1.86 + Y + (k - 2) * 0.012, 0.9 - k * 0.025];
        const tip: Vec3 = [sd * (0.42 + k * 0.03), 1.83 + Y + (k - 2) * 0.05, 0.78 - k * 0.04];
        const mid: Vec3 = [(root[0] + tip[0]) / 2, (root[1] + tip[1]) / 2 + 0.02, (root[2] + tip[2]) / 2 + 0.02];
        for (let f = 0; f < 1; f += 0.015) dot(f < 0.5 ? lerp3(root, mid, f * 2) : lerp3(mid, tip, (f - 0.5) * 2), 0.009 * (1 - f * 0.5), dark ? PALE[2]! : palette.pupil);
      }
      const liner: Vec3[] = [[sd * 0.2, 2.05 + Y, 0.66], [sd * 0.26, 2.09 + Y, 0.6], [sd * 0.3, 2.13 + Y, 0.53]];
      for (let k = 0; k < liner.length - 1; k++) for (let f = 0; f < 1; f += 0.15) dot(lerp3(liner[k]!, liner[k + 1]!, f), 0.016 * (1 - (k + f) / 3), palette.pupil);
    }
    tagFrom(from, () => rig(HEAD, 1));
  }
  {
    // a flame-shaped jewel mark on the brow
    const from = splats.length;
    for (let f = 0; f <= 1; f += 0.1) dot([0, 2.17 + Y + f * 0.12, 0.71 - f * 0.06], 0.032 * (1 - f * 0.7), f < 0.3 ? MARK_D : MARK);
    dot([0, 2.19 + Y, 0.725], 0.016, GOLD);
    tagFrom(from, () => rig(HEAD, 1));
  }
  // ears: tall and pointed, dark-tipped, with pale tufts inside
  for (const sd of [-1, 1]) {
    const from = splats.length;
    const base = EAR_BASE(sd);
    const tip: Vec3 = [sd * 0.33, 2.82 + Y, 0.2];
    for (let i = 0; i < 1300; i++) {
      const v = Math.sqrt(rng.next()); // denser toward the base
      const f = 1 - v; // 0 at the base, 1 at the tip
      const w = 0.17 * (1 - f) + 0.01;
      const c = lerp3(base, tip, f);
      const u = rng.range(-1, 1);
      const front = rng.next() < 0.5;
      const p: Vec3 = [c[0] + u * w, c[1] - Math.abs(u) * 0.06, c[2] + (front ? 0.03 : -0.05) * (1 - f * 0.5)];
      const n = normalize([sd * 0.3, 0.2, front ? 1 : -1]);
      const b = shadeBand(n);
      const inner = front && Math.abs(u) < 0.62 && f < 0.82;
      const col = f > 0.86 ? (dark ? FOX_FIRE[0]! : palette.pupil) : inner ? (Math.abs(u) < 0.25 ? PINK_IN[1]! : PINK_IN[0]!) : COAT[b]!;
      dot(p, 0.035, col, { tall: 1.6 });
    }
    // tufts of pale fur curling out of the ear
    for (let k = 0; k < 10; k++) {
      const a: Vec3 = lerp3(base, tip, rng.range(0.05, 0.4));
      for (let f = 0; f <= 1; f += 0.25) dot([a[0] + rng.range(-0.05, 0.05), a[1] + f * 0.12, a[2] + 0.05 + f * 0.05], 0.022, PALE[3]!);
    }
    tagFrom(from, (s) => rig(sd < 0 ? EAR_L : EAR_R, Math.max(0, (s.position[1] - base[1]) / (tip[1] - base[1]))));
  }

  // ================= nine tails, fanned like a halo, each a river of fur ending in a glowing tip
  for (let k = 0; k < TAILS; k++) {
    const steps = 95;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const c = tailSpine(k, s);
      const ahead = tailSpine(k, Math.min(1, s + 0.02));
      const dir = normalize([ahead[0] - c[0], ahead[1] - c[1], ahead[2] - c[2]]);
      const ax = argmax(dir);
      const r = tailRadius(s);
      const count = Math.round(16 + r * r * 1200);
      for (let j = 0; j < count; j++) {
        const u = rng.onSphere();
        const rr = r * rng.range(0.75, 1.05);
        const p: Vec3 = [c[0] + u[0] * rr, c[1] + u[1] * rr, c[2] + u[2] * rr];
        const L = 0.13 * rng.range(0.7, 1.3);
        const w = 0.045;
        const sc: [number, number, number] = [w, w, w];
        sc[ax] = L;
        let b = shadeBand(u);
        if (rng.next() < 0.15) b = clampBand(b + (rng.next() < 0.5 ? 1 : -1));
        const streak = Math.sin(Math.atan2(u[2], u[0]) * 6 + s * 18 + k) > 0.6;
        const tipStart = 0.86 + 0.03 * Math.sin(Math.atan2(u[2], u[0]) * 5 + k);
        const rootShade = s < 0.35 ? 1 : 0; // tails darken where they overlap at the rump, so each one reads on its own
        const rim = Math.abs(u[0] * Math.cos(k) + u[2] * Math.sin(k)) > 0.9 && b < 3 ? 1 : 0;
        const colour = s > tipStart ? tipColour(b) : s > tipStart - 0.05 ? PALE[clampBand(b)]! : COAT[clampBand(b + (streak ? 1 : 0) - rootShade - rim)]!;
        splats.push({ position: p, scale: sc, color: colour, opacity: rng.range(0.85, 1), rig: rig(TAIL + k, s) });
      }
    }
    // wisps of fur flicking off the tip like a flame
    const tip = tailSpine(k, 1);
    for (let j = 0; j < 14; j++) {
      const f = rng.next();
      splats.push({ position: [tip[0] + rng.range(-0.05, 0.05), tip[1] + f * 0.2, tip[2] + rng.range(-0.05, 0.05)], scale: [0.02, 0.045, 0.02], color: f > 0.5 ? FOX_FIRE[2]! : PALE[3]!, opacity: 0.8 * (1 - f * 0.6), rig: rig(TAIL + k, 1) });
    }
  }

  // grow the fox (and its tails) up to full size on the dais
  for (let i = 0; i < splats.length; i++) {
    const sp = splats[i]!;
    splats[i] = { ...sp, position: grow(sp.position), scale: [sp.scale[0] * FOX_SCALE, sp.scale[1] * FOX_SCALE, sp.scale[2] * FOX_SCALE] };
  }

  // ================= the hoshi-no-tama: the fox's star pearl, resting before its paws, a cold flame on top
  {
    const c: Vec3 = [0, DAIS_TOP + 0.2, 1.12];
    const from = splats.length;
    for (let i = 0; i < 700; i++) {
      const u = rng.onSphere();
      const swirl = Math.sin(Math.atan2(u[2], u[0]) * 2 + u[1] * 6) > 0.55;
      const b = shadeBand(u);
      dot([c[0] + u[0] * 0.19, c[1] + u[1] * 0.19, c[2] + u[2] * 0.19], 0.035, swirl ? FOX_FIRE[1]! : b > 1 ? palette.eyeWhite : PALE[2]!);
    }
    dot([c[0] - 0.06, c[1] + 0.07, c[2] + 0.17], 0.03, palette.eyeWhite);
    // the flame: a teardrop curling up to a point
    for (let j = 0; j < 14; j++) {
      const f = j / 13;
      dot([c[0] + Math.sin(f * 4) * 0.04 * f, c[1] + 0.2 + f * 0.36, c[2]], 0.085 * (1 - f * 0.85), f < 0.35 ? FOX_FIRE[2]! : FOX_FIRE[1]!, { opacity: 0.85, tall: 1.3 });
    }
    dot([c[0], c[1] + 0.2, c[2]], 0.28, FOX_FIRE[0]!, { opacity: 0.25 });
    tagFrom(from, (sp) => (sp.position[1] > c[1] + 0.19 ? rig(LAMP, 0.5) : undefined));
    // a little lacquered stand under it
    shell([c[0], DAIS_TOP + 0.03, c[2]], [0.2, 0.04, 0.2], (n) => (shadeBand(n) > 2 ? RED[3]! : RED[1]!), undefined, 0.03);
  }

  // ================= foxfire (kitsunebi): cold flames circling the fox
  // each one a hitodama: a bright ball whose tail streams back along the path it just flew
  for (let k = 0; k < ORBS; k++) {
    const c = orbCentre(k, 0);
    const from = splats.length;
    dot(c, 0.075, FOX_FIRE[2]!);
    dot(c, 0.13, FOX_FIRE[1]!, { opacity: 0.75 });
    dot(c, 0.2, FOX_FIRE[0]!, { opacity: 0.3 });
    tagFrom(from, () => rig(FIRE + k, 0));
    for (let j = 1; j <= 14; j++) {
      const lag = j / 14;
      const trail = orbCentre(k, -lag * 0.9);
      splats.push({ position: trail, scale: [0.1 * (1 - lag * 0.75), 0.1 * (1 - lag * 0.75), 0.1 * (1 - lag * 0.75)], color: lag < 0.3 ? FOX_FIRE[2]! : FOX_FIRE[1]!, opacity: 0.85 * (1 - lag * 0.7), rig: rig(FIRE + k, lag) });
    }
  }

  // ================= the dais: fitted stone, mossy joints, one step down to the gravel
  setDensity(90);
  for (let i = 0; i < 4200; i++) {
    const a = rng.range(0, Math.PI * 2);
    const rr = Math.sqrt(rng.next()) * 1.35;
    const ring = Math.floor(rr / 0.34);
    const seg = Math.floor(((a / (Math.PI * 2)) * (6 + ring * 6)) + ring * 0.5);
    const joint = fract(rr / 0.34) < 0.08 || fract((a / (Math.PI * 2)) * (6 + ring * 6) + ring * 0.5) < 0.06;
    const tone = Math.sin(seg * 12.9898 + ring * 78.233) > 0.3 ? 2 : 3;
    dot([Math.cos(a) * rr, DAIS_TOP, Math.sin(a) * rr], 0.05, joint ? (rng.next() < 0.5 ? MOSS : MOSS_D) : STONE[tone]!, { tall: 0.4 });
  }
  for (let i = 0; i < 2600; i++) {
    const a = rng.range(0, Math.PI * 2);
    const y = rng.range(0, DAIS_TOP);
    const n: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const course = Math.floor(y / 0.14);
    const joint = fract(y / 0.14) < 0.12 || fract(a * 3 + course * 0.5) < 0.05;
    dot([Math.cos(a) * 1.37, y, Math.sin(a) * 1.37], 0.05, joint ? STONE[0]! : y < 0.1 && rng.next() < 0.4 ? MOSS_D : STONE[clampBand(shadeBand(n))]!);
  }
  // ================= raked gravel garden: concentric ripples round the dais, moss at the edges, stepping stones
  for (let gx = -5.4; gx <= 5.4; gx += 0.085) {
    for (let gz = -4.4; gz <= 3.6; gz += 0.085) {
      const x = gx + rng.range(-0.03, 0.03);
      const z = gz + rng.range(-0.03, 0.03);
      const e = (x / 5.4) ** 2 + ((z + 0.4) / 4.0) ** 2;
      if (e > 1) continue;
      const rr = Math.hypot(x, z);
      if (rr < 1.36) continue;
      const ripple = Math.sin(rr * 16);
      const edge = e > 0.82 + 0.06 * Math.sin(Math.atan2(z, x) * 7);
      const c = edge ? (rng.next() < 0.6 ? MOSS : MOSS_D) : ripple > 0.35 ? GRAVEL_L : ripple < -0.6 ? STONE[1]! : GRAVEL;
      dot([x, 0.02 + (edge ? 0 : Math.max(0, ripple) * 0.02), z], 0.06, c, { tall: 0.35 });
    }
  }
  for (let k = 0; k < 5; k++) {
    const z = 1.75 + k * 0.42;
    const x = Math.sin(k * 1.3) * 0.2;
    shell([x, 0.03, z], [0.3, 0.05, 0.17], (n) => STONE[clampBand(shadeBand(n))]!, undefined, 0.04);
  }

  // ================= the torii: vermilion pillars with black feet, a sweeping black kasagi, a name plaque
  {
    const red: ColorFn = (n, p, b) => (p[1] < 0.35 ? LAC : Math.sin(p[1] * 9) * Math.sin(p[0] * 30 + p[2] * 30) > 0.92 ? RED[clampBand(b - 1)]! : RED[clampBand(b)]!);
    for (const sd of [-1, 1]) {
      limb([[sd * 2.2, 0, TORII_Z], [sd * 2.12, 4.6, TORII_Z]], 0.19, 0.16, red);
      shell([sd * 2.2, 0.15, TORII_Z], [0.26, 0.17, 0.26], (n) => (shadeBand(n) > 2 ? LAC_L : LAC), undefined, 0.05); // kamaki (black base)
      // gold-capped wedge where the tie beam passes through
      shell([sd * 2.14, 3.75, TORII_Z], [0.2, 0.06, 0.2], (n) => (shadeBand(n) > 1 ? GOLD : RED[1]!), undefined, 0.035);
    }
    // nuki: the lower tie beam, poking out past the pillars
    for (let i = 0; i < 2400; i++) {
      const x = rng.range(-2.75, 2.75);
      const face = Math.floor(rng.next() * 4);
      const [y, z, n]: [number, number, Vec3] =
        face === 0 ? [3.85, TORII_Z + rng.range(-0.1, 0.1), [0, 1, 0]]
        : face === 1 ? [3.6, TORII_Z + rng.range(-0.1, 0.1), [0, -1, 0]]
        : face === 2 ? [rng.range(3.6, 3.85), TORII_Z + 0.1, [0, 0, 1]]
        : [rng.range(3.6, 3.85), TORII_Z - 0.1, [0, 0, -1]];
      dot([x, y, z], 0.045, RED[clampBand(shadeBand(n))]!);
    }
    // shimaki + kasagi: the red under-lintel and the black top lintel with its upswept ends
    const sweep = (x: number) => 0.32 * (Math.abs(x) / 3.0) ** 3;
    for (let i = 0; i < 5200; i++) {
      const x = rng.range(-3.05, 3.05);
      const black = rng.next() < 0.62;
      const [y0, y1, d] = black ? [4.78, 5.0, 0.2] : [4.6, 4.78, 0.16];
      const face = Math.floor(rng.next() * 3);
      const yy = face === 0 ? y1 : rng.range(y0, y1);
      const z = face === 0 ? TORII_Z + rng.range(-d, d) : TORII_Z + (face === 1 ? d : -d);
      const n: Vec3 = face === 0 ? [0, 1, 0] : [0, 0, face === 1 ? 1 : -1];
      const b = shadeBand(n);
      dot([x, yy + sweep(x), z], 0.045, black ? (b > 2 ? LAC_L : LAC) : RED[clampBand(b)]!);
    }
    // gakuzuka strut and the gaku plaque, black-framed, gold characters (abstract strokes)
    limb([[0, 3.85, TORII_Z], [0, 4.6, TORII_Z]], 0.09, 0.09, red);
    for (let i = 0; i < 900; i++) {
      const [u, v] = [rng.range(-0.22, 0.22), rng.range(3.95, 4.5)];
      const frame = Math.abs(u) > 0.18 || v < 3.99 || v > 4.46;
      const glyph = Math.abs(u) < 0.08 && (fract(v * 7) < 0.25 || Math.abs(u - Math.sin(v * 21) * 0.05) < 0.018);
      dot([u, v, TORII_Z + 0.13], 0.022, frame ? GOLD : glyph ? GOLD : LAC);
    }
    // shimenawa: a twisted straw rope swagged under the tie beam, with zigzag paper shide hanging from it
    const rope = (x: number) => 3.45 - 0.28 * (1 - (x / 2.0) ** 2);
    for (let i = 0; i < 2200; i++) {
      const x = rng.range(-2.0, 2.0);
      const a = rng.range(0, Math.PI * 2);
      const r = 0.1 + 0.04 * (1 - (x / 2) ** 2);
      const twist = Math.sin(a * 2 + x * 22) > 0;
      dot([x, rope(x) + Math.sin(a) * r, TORII_Z + 0.16 + Math.cos(a) * r], 0.035, twist ? STRAW_L : STRAW);
    }
    for (const sx of [-1.2, -0.4, 0.4, 1.2]) {
      const from = splats.length;
      const top = rope(sx) - 0.1;
      for (let j = 0; j < 4; j++) {
        const zig = j % 2 ? 0.06 : -0.06;
        for (let i = 0; i < 26; i++) dot([sx + zig + rng.range(-0.05, 0.05), top - j * 0.13 - rng.range(0, 0.12), TORII_Z + 0.2], 0.03, PAPER, { tall: 0.8 });
      }
      for (let f = 0; f < 1; f += 0.1) dot([sx + rng.range(-0.02, 0.02), top - 0.55 - f * 0.25, TORII_Z + 0.2], 0.012, STRAW_L); // straw tassel
      tagFrom(from, (s) => rig(SHIDE, Math.max(0, (top - s.position[1]) / 0.8)));
    }
  }

  // ================= stone lanterns (ishidoro) flanking the dais, candle-lit
  for (const sd of [-1, 1]) {
    const [lx, lz] = [sd * 3.0, -0.6];
    const stone: ColorFn = (n, p, b) => (Math.sin(p[0] * 23 + p[1] * 7) * Math.sin(p[2] * 19) > 0.6 ? (rng.next() < 0.5 ? MOSS : STONE[clampBand(b - 1)]!) : STONE[clampBand(b)]!);
    shell([lx, 0.12, lz], [0.42, 0.12, 0.42], stone, undefined, 0.05);
    limb([[lx, 0.2, lz], [lx, 1.35, lz]], 0.15, 0.12, stone);
    shell([lx, 1.4, lz], [0.36, 0.08, 0.36], stone, undefined, 0.05);
    // the fire box: square, with glowing windows
    const fire = splats.length;
    for (let i = 0; i < 1800; i++) {
      const face = Math.floor(rng.next() * 4);
      const [u, v] = [rng.range(-0.25, 0.25), rng.range(1.48, 1.98)];
      const window = Math.abs(u) < 0.15 && v > 1.56 && v < 1.9;
      const lattice = window && (Math.abs(u) < 0.012 || Math.abs(v - 1.73) < 0.012);
      const p: Vec3 = face === 0 ? [lx + u, v, lz + 0.25] : face === 1 ? [lx + u, v, lz - 0.25] : face === 2 ? [lx + 0.25, v, lz + u] : [lx - 0.25, v, lz + u];
      const n: Vec3 = face === 0 ? [0, 0, 1] : face === 1 ? [0, 0, -1] : face === 2 ? [1, 0, 0] : [-1, 0, 0];
      dot(p, 0.035, lattice ? STONE[0]! : window ? (v < 1.72 ? LAMP_L : LAMP_C) : stone(n, p, shadeBand(n)));
    }
    dot([lx, 1.7, lz], 0.18, LAMP_C, { opacity: 0.45 });
    tagFrom(fire, (s) => (s.color === LAMP_L || s.color === LAMP_C ? rig(LAMP, rng.next()) : undefined));
    // roof: a low pyramid with upturned corners and a jewel finial
    for (let i = 0; i < 2400; i++) {
      const [u, w] = [rng.range(-1, 1), rng.range(-1, 1)];
      const m = Math.max(Math.abs(u), Math.abs(w));
      const corner = Math.abs(u) > 0.85 && Math.abs(w) > 0.85;
      const p: Vec3 = [lx + u * 0.55, 2.3 - m * 0.3 + (corner ? 0.08 : 0), lz + w * 0.55];
      dot(p, 0.045, stone(normalize([u, 1.2, w]), p, shadeBand(normalize([u, 1.2, w]))));
    }
    shell([lx, 2.33, lz], [0.09, 0.07, 0.09], stone, undefined, 0.03);
    limb([[lx, 2.38, lz], [lx, 2.55, lz]], 0.07, 0.02, stone);
  }

  // ================= a gnarled cherry tree arching over the gate, in full blossom
  setDensity(55);
  {
    const bark: ColorFn = (_n, p, b) => (Math.sin(p[1] * 30 + Math.sin(p[0] * 8) * 3) > 0.5 ? BARK : b > 1 ? BARK_L : BARK);
    const tips: Vec3[] = [];
    function branch(from: Vec3, dir: Vec3, len: number, r: number, depth: number): void {
      const j = () => rng.range(-0.3, 0.3);
      const to: Vec3 = [from[0] + dir[0] * len, from[1] + dir[1] * len, from[2] + dir[2] * len];
      const mid: Vec3 = [(from[0] + to[0]) / 2 + j() * len * 0.3, (from[1] + to[1]) / 2 + j() * len * 0.2, (from[2] + to[2]) / 2 + j() * len * 0.3];
      limb([from, mid, to], r, r * 0.6, bark);
      if (depth === 0) {
        tips.push(to);
        return;
      }
      for (let k = 0; k < 2; k++) branch(to, normalize([dir[0] + (k - 0.5) * 1.1 + j(), dir[1] * 0.7 + j() * 0.5, dir[2] + j()]), len * 0.72, r * 0.6, depth - 1);
    }
    const base: Vec3 = [-4.3, 0, -2.2];
    limb([base, [-4.1, 1.2, -2.1], [-4.4, 2.4, -2.2], [-4.0, 3.3, -2.0]], 0.36, 0.2, bark);
    branch([-4.0, 3.3, -2.0], normalize([0.9, 0.5, 0.1]), 1.6, 0.18, 4);
    branch([-4.2, 2.6, -2.2], normalize([-0.4, 1, 0.3]), 1.3, 0.14, 3);
    branch([-4.1, 3.0, -2.1], normalize([0.6, 0.9, -0.5]), 1.2, 0.13, 3);
    for (const t of tips) {
      for (let i = 0; i < 70; i++) {
        const u = rng.onSphere();
        const r = rng.range(0.1, 0.42);
        const p: Vec3 = [t[0] + u[0] * r, t[1] + u[1] * r * 0.7, t[2] + u[2] * r];
        const b = shadeBand(u);
        dot(p, rng.range(0.035, 0.06), b > 2 ? PINK[2]! : b > 0 ? PINK[1]! : PINK[0]!, { opacity: 0.95 });
      }
    }
    for (let i = 0; i < 120; i++) dot([base[0] + rng.range(-1.2, 1.4), 0.03, base[2] + rng.range(-0.8, 1.2)], 0.04, PINK[rng.next() < 0.5 ? 1 : 2]!, { tall: 0.4 }); // fallen petals
  }
  // drifting petals, looping from the canopy down across the scene
  for (let k = 0; k < 160; k++) {
    const phase = rng.next();
    splats.push({ position: [rng.range(-4.5, 3.5), 5.6, rng.range(-3.2, 2.2)], scale: [0.04, 0.015, 0.03], color: PINK[k % 3 === 0 ? 2 : 1]!, opacity: 1, rig: rig(PETAL, phase) });
  }
  return splats;
}

const rotAxis = (p: Vec3, pivot: Vec3, axis: 0 | 1 | 2, a: number): Vec3 => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const d: [number, number, number] = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
  const [i, j] = axis === 0 ? [1, 2] : axis === 1 ? [2, 0] : [0, 1];
  const [u, v] = [d[i]!, d[j]!];
  d[i] = u * c - v * s;
  d[j] = u * s + v * c;
  return [pivot[0] + d[0], pivot[1] + d[1], pivot[2] + d[2]];
};

/** Tails ripple in slow waves, ears flick, the head tilts, foxfire circles, petals fall, paper streamers flutter. */
export function poseKitsune(splats: readonly Splat[], t: number): Splat[] {
  const turn = 0.22 * Math.sin(t * 0.4);
  const tilt = 0.1 * Math.sin(t * 0.55 + 1);
  const blink = (t % 4.3) < 0.14;
  const breathe = 0.015 * Math.sin(t * 1.6);
  const flick = (sd: number) => 0.35 * Math.max(0, Math.sin(t * 2.7 + sd * 1.9)) ** 14;
  return splats.map((s) => {
    const r = s.rig;
    if (!r) return s;
    const g = r.group;
    let p = s.position;
    if (g >= TAIL && g < TAIL + TAILS) {
      const k = g - TAIL;
      const w = r.weight;
      p = rotAxis(p, TAIL_PIVOT, 2, 0.16 * Math.sin(t * 1.1 + k * 0.8 - w * 2.4) * w);
      p = rotAxis(p, TAIL_PIVOT, 0, 0.12 * Math.sin(t * 0.8 + k * 1.3 - w * 1.8) * w);
      return { ...s, position: p };
    }
    if (g >= FIRE && g < FIRE + ORBS) {
      const k = g - FIRE;
      const lag = r.weight * 0.9; // trail pieces sit where the ball was a moment ago
      const now = orbCentre(k, t - lag);
      const then = orbCentre(k, -lag);
      const pulse = 1 + 0.2 * Math.sin(t * 9 + k * 2.1 + r.weight * 6) + 0.1 * Math.sin(t * 23 + k);
      const wob = r.weight * 0.06 * Math.sin(t * 7 + r.weight * 12);
      return { ...s, position: [p[0] + now[0] - then[0], p[1] + now[1] - then[1] + wob, p[2] + now[2] - then[2]], scale: [s.scale[0] * pulse, s.scale[1] * pulse, s.scale[2] * pulse] };
    }
    switch (g) {
      case HEAD:
      case EYE:
      case EAR_L:
      case EAR_R: {
        if (g === EAR_L || g === EAR_R) p = rotAxis(p, EAR_PIVOT(g === EAR_L ? -1 : 1), 0, -flick(g === EAR_L ? -1 : 1) * r.weight);
        const w = g === HEAD ? r.weight : 1;
        p = rotAxis(p, NECK, 2, tilt * w);
        p = rotAxis(p, NECK, 1, turn * w);
        const scale = g === EYE && blink ? ([s.scale[0], s.scale[1] * 0.1, s.scale[2]] as const) : s.scale;
        return { ...s, position: p, scale };
      }
      case CHEST:
        return { ...s, position: [p[0], p[1] + breathe * r.weight, p[2] + breathe * r.weight] };
      case SHIDE:
        return { ...s, position: [p[0] + Math.sin(t * 2.2 + p[0] * 3) * 0.08 * r.weight, p[1], p[2] + Math.sin(t * 1.7 + p[0]) * 0.05 * r.weight] };
      case LAMP: {
        const f = 1 + 0.12 * Math.sin(t * 11 + r.weight * 40) + 0.08 * Math.sin(t * 27 + r.weight * 13);
        return { ...s, scale: [s.scale[0] * f, s.scale[1] * f, s.scale[2] * f] };
      }
      case PETAL: {
        const f = fract(t * 0.06 + r.weight);
        const sway = Math.sin(f * 20 + r.weight * 30);
        return {
          ...s,
          position: [p[0] + f * 2.2 + sway * 0.3, p[1] - f * 5.5, p[2] + Math.cos(f * 13 + r.weight * 17) * 0.4],
          scale: [s.scale[0] * (0.6 + 0.4 * Math.abs(sway)), s.scale[1], s.scale[2]],
          opacity: Math.min(1, f * 12, (1 - f) * 12),
        };
      }
      default:
        return s;
    }
  });
}
