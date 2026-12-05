import { hex, ramp, type Palette, type Rgb } from "@domain/palette";
import { createRng } from "@domain/rng";
import { clampBand, createSculptor, shadeBand, type ColorFn } from "@domain/sculpt";
import type { Splat } from "@domain/splat";
import { cross, normalize, type Vec3 } from "@domain/vec3";

/**
 * body = Anubis's black skin, belly = Set's red-ochre skin, plate = gold;
 * extras = [lapis x2, turquoise x2, carnelian x2, sandstone x4, sand x2, linen x2, fire x3, Anubis iris, Set iris]
 */
const egyptPalette = (name: string, anubis: string[], set: string[], stone: string[], sand: string[], fire: string[], irises: [string, string]): Palette => ({
  name,
  body: ramp(...anubis),
  belly: ramp(...set),
  plate: ramp("#6a4208", "#b07a14", "#e8b030", "#fff0a0"),
  outline: hex("#0e0a08"),
  eyeWhite: hex("#fffaf0"),
  pupil: hex("#060406"),
  extras: [
    ...ramp("#142a6e", "#3062d0"),
    ...ramp("#0e6a66", "#40ccb6"),
    ...ramp("#7a1408", "#d4401c"),
    ...ramp(...stone),
    ...ramp(...sand),
    ...ramp("#b4ac96", "#f4eee0"),
    ...ramp(...fire),
    hex(irises[0]),
    hex(irises[1]),
  ],
});

export const ANUBIS_SET_PALETTES: readonly Palette[] = [
  egyptPalette("duat", ["#0c0a12", "#1c1a2a", "#34324e", "#5e5e8a"], ["#4a1208", "#8a2a12", "#c4501e", "#ee8a48"], ["#5a4030", "#9a7650", "#cfa874", "#f0d8a4"], ["#c89858", "#e8c088"], ["#a8280a", "#f08a18", "#fff09a"], ["#ffcc30", "#ff3018"]),
  egyptPalette("khamsin", ["#100814", "#24142c", "#40284e", "#6e4a7e"], ["#3a0a10", "#7a1a1e", "#b8342c", "#ec6a48"], ["#5a2c34", "#9a5a52", "#d4886a", "#f4c08c"], ["#c8704c", "#eaa070"], ["#a8280a", "#f08a18", "#fff09a"], ["#ffd040", "#ffe040"]),
  egyptPalette("eclipse", ["#06060c", "#121626", "#262e4a", "#4a5a86"], ["#2a0c22", "#5a1a3a", "#902e52", "#c85a78"], ["#1e2236", "#3a4260", "#66729a", "#a4b0d0"], ["#4a5478", "#7a86aa"], ["#1a3a8a", "#3aa0f0", "#d0f6ff"], ["#a0f0ff", "#ff4060"]),
];

export const ANUBIS_SET_VIEW = { target: [0, 3.8, -0.4] as Vec3, span: 10.4, pitch: 0.1 };

// ---- scene layout
/** Top of the temple platform: everyone stands on it. */
const F = 0.32;
const SCALE_Z = 0.55;
const FULCRUM: Vec3 = [0, F + 3.05, SCALE_Z];
const BEAM_HALF = 1.0;
const PAN_DROP = 1.05;
const BRAZIER_X = 3.05;
const BRAZIER_Z = 1.75;
const FLAME_BASE = F + 1.12;

interface God {
  readonly pos: Vec3;
  readonly yaw: number;
  /** Which local x side faces the scales. */
  readonly inner: 1 | -1;
}
const ANUBIS: God = { pos: [-2.0, 0, 0.05], yaw: 0.42, inner: 1 };
const SET: God = { pos: [2.0, 0, 0.05], yaw: -0.42, inner: -1 };

/** The gods are sculpted at 1x, standing on the platform, then grown to temple scale. */
const GOD_SCALE = 1.22;
/** ...and their heads are grown a little more about the neck, for presence. */
const HEAD_SCALE = 1.25;
const toWorld = (g: God, p: Vec3): Vec3 => {
  const [c, s] = [Math.cos(g.yaw) * GOD_SCALE, Math.sin(g.yaw) * GOD_SCALE];
  return [p[0] * c + p[2] * s + g.pos[0], F + (p[1] - F) * GOD_SCALE + g.pos[1], -p[0] * s + p[2] * c + g.pos[2]];
};
const toLocal = (g: God, w: Vec3): Vec3 => {
  const [c, s] = [Math.cos(g.yaw) / GOD_SCALE, Math.sin(g.yaw) / GOD_SCALE];
  const [dx, dz] = [w[0] - g.pos[0], w[2] - g.pos[2]];
  return [dx * c - dz * s, F + (w[1] - g.pos[1] - F) / GOD_SCALE, dx * s + dz * c];
};

const NECK_L: Vec3 = [0, F + 2.86, 0.02];
const EAR_BASE_L = (sd: number): Vec3 => [sd * 0.11, F + 3.24, -0.04];
const headGrow = (p: Vec3): Vec3 => [NECK_L[0] + (p[0] - NECK_L[0]) * HEAD_SCALE, NECK_L[1] + (p[1] - NECK_L[1]) * HEAD_SCALE, NECK_L[2] + (p[2] - NECK_L[2]) * HEAD_SCALE];
const TAIL_ROOT_L: Vec3 = [0, F + 1.72, -0.24];

// rig groups (Splat.rig.group)
const A_HEAD = 1;
const A_EYE = 2;
const A_EAR_L = 3;
const A_EAR_R = 4;
const A_CHEST = 5;
const S_HEAD = 11;
const S_EYE = 12;
const S_CHEST = 13;
const S_TAIL = 14;
const S_GLOW = 15;
const BEAM = 20;
const PAN_L = 21;
const PAN_R = 22;
const PLUMB = 23;
const FLAME = 30;
const EMBER = 31;
const SAND = 32;
const SUN = 33;

const lerp3 = (a: Vec3, b: Vec3, f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
const fract = (x: number) => x - Math.floor(x);
const hash2 = (i: number, j: number) => fract(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** A carved hieroglyph cell: is (cu, cv) in [0,1]^2 part of the sign picked for cell (i, j)? */
function glyph(i: number, j: number, cu: number, cv: number): boolean {
  const kind = Math.floor(hash2(i, j) * 7);
  const [x, y] = [cu - 0.5, cv - 0.5];
  switch (kind) {
    case 0: // sun / ring
      return Math.abs(Math.hypot(x, y) - 0.28) < 0.08;
    case 1: // reed stroke
      return Math.abs(x) < 0.08 && Math.abs(y) < 0.38;
    case 2: // water ripple
      return Math.abs(y - 0.12 * Math.sin(cu * 19)) < 0.07 && Math.abs(x) < 0.4;
    case 3: // ankh
      return (Math.abs(Math.hypot(x / 0.7, y - 0.22) - 0.15) < 0.06) || (Math.abs(y) < 0.05 && Math.abs(x) < 0.3) || (Math.abs(x) < 0.06 && y < 0 && y > -0.42);
    case 4: // bird: body, head, legs
      return Math.hypot(x / 1.5, y + 0.02) < 0.2 || Math.hypot(x - 0.22, y - 0.2) < 0.09 || (Math.abs(x + 0.02) < 0.04 && y < -0.15 && y > -0.42);
    case 5: // eye of Horus
      return Math.abs(Math.hypot(x / 1.6, y / 0.8) - 0.22) < 0.06 || Math.hypot(x, y) < 0.08 || (Math.abs(x + 0.1) < 0.04 && y < -0.15 && y > -0.4);
    default: // two loaves
      return (Math.abs(y - 0.2) < 0.08 || Math.abs(y + 0.2) < 0.08) && Math.abs(x) < 0.3;
  }
}

/** Elbow position for a two-bone arm from shoulder s to wrist w, bent toward `bend`. */
function elbowFor(s: Vec3, w: Vec3, l1: number, l2: number, bend: Vec3): Vec3 {
  const d = Math.hypot(w[0] - s[0], w[1] - s[1], w[2] - s[2]);
  const dir = normalize([w[0] - s[0], w[1] - s[1], w[2] - s[2]]);
  const along = Math.max(0, Math.min(d, (d * d + l1 * l1 - l2 * l2) / (2 * d || 1)));
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bd = bend[0] * dir[0] + bend[1] * dir[1] + bend[2] * dir[2];
  const b = normalize([bend[0] - dir[0] * bd, bend[1] - dir[1] * bd, bend[2] - dir[2] * bd]);
  return [s[0] + dir[0] * along + b[0] * h, s[1] + dir[1] * along + b[1] * h, s[2] + dir[2] * along + b[2] * h];
}

/** Scales of Ma'at: where a beam end sits for a given tilt. */
const beamEnd = (sd: number, tilt: number): Vec3 => [FULCRUM[0] + sd * BEAM_HALF * Math.cos(tilt), FULCRUM[1] + sd * BEAM_HALF * Math.sin(tilt), FULCRUM[2]];
const beamTilt = (t: number) => 0.11 * Math.sin(t * 0.62) + 0.035 * Math.sin(t * 1.7 + 1);

export function buildAnubisSet(seed: number, palette: Palette): Splat[] {
  const rng = createRng(seed + 31000);
  const { splats, shell, limb, dot, setDensity } = createSculptor(rng, 600);
  const X = palette.extras;
  const [LAPIS_D, LAPIS] = [X[0]!, X[1]!];
  const [TURQ_D, TURQ] = [X[2]!, X[3]!];
  const [CARN_D, CARN] = [X[4]!, X[5]!];
  const STONE = X.slice(6, 10);
  const [SAND_D, SAND_L] = [X[10]!, X[11]!];
  const [LINEN_D, LINEN] = [X[12]!, X[13]!];
  const FIRE = X.slice(14, 17);
  const [A_IRIS, S_IRIS] = [X[17]!, X[18]!];
  const GOLD = palette.plate;
  const BLACK = palette.body;
  const RED = palette.belly;
  const INK = palette.pupil;
  const WHITE = palette.eyeWhite;

  const rig = (group: number, weight: number) => ({ group, weight });
  const tagFrom = (from: number, r: (s: Splat) => Splat["rig"]) => {
    for (let i = from; i < splats.length; i++) {
      const s = splats[i]!;
      const g = r(s);
      if (g) splats[i] = { ...s, rig: g };
    }
  };
  const gold: ColorFn = (n, p, b) => (Math.sin(p[0] * 40 + p[1] * 23 + p[2] * 31) > 0.93 ? WHITE : GOLD[clampBand(b)]!);

  /** Flat-faced box, splats squashed along each face normal. `mask` bits: +x -x +y -y +z -z. */
  function box(c: Vec3, h: Vec3, dens: number, size: number, colour: ColorFn, mask = 0b111111): void {
    for (let f = 0; f < 6; f++) {
      if (!(mask & (1 << (5 - f)))) continue;
      const ax = f >> 1;
      const sg = f % 2 === 0 ? 1 : -1;
      const [j, k] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1];
      const count = Math.round(4 * h[j]! * h[k]! * dens);
      const n: [number, number, number] = [0, 0, 0];
      n[ax] = sg;
      for (let i = 0; i < count; i++) {
        const p: [number, number, number] = [0, 0, 0];
        p[ax] = c[ax]! + sg * h[ax]!;
        p[j] = c[j]! + rng.range(-h[j]!, h[j]!);
        p[k] = c[k]! + rng.range(-h[k]!, h[k]!);
        let b = shadeBand(n);
        if (rng.next() < 0.05) b = clampBand(b - 1);
        const sc: [number, number, number] = [size, size, size];
        sc[ax] = size * 0.45;
        splats.push({ position: p, scale: sc, color: colour(n, p, b), opacity: rng.range(0.9, 1) });
      }
    }
  }
  /** Beads round an axis: armlets, bracelets, anklets. */
  function ring(c: Vec3, axis: Vec3, r: number, count: number, size: number, colour: (a: number, n: Vec3) => Rgb): void {
    const ax = normalize(axis);
    const u = normalize(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(ax, u);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const n: Vec3 = [u[0] * Math.cos(a) + v[0] * Math.sin(a), u[1] * Math.cos(a) + v[1] * Math.sin(a), u[2] * Math.cos(a) + v[2] * Math.sin(a)];
      dot([c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], size, colour(a, n));
    }
  }
  /** Like the sculptor's limb, but with fine splats so muscle and bone keep their line. */
  function tube(points: readonly Vec3[], r0: number, r1: number, colour: ColorFn): void {
    const lens = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1], p[2] - points[i]![2]));
    const total = lens.reduce((a, b) => a + b, 0);
    for (let d = 0; d <= total; ) {
      let acc = 0;
      let seg = 0;
      while (seg < lens.length - 1 && acc + lens[seg]! < d) acc += lens[seg++]!;
      const a = points[seg]!;
      const b = points[seg + 1]!;
      const f = (d - acc) / (lens[seg] || 1);
      const r = r0 + (r1 - r0) * (d / total);
      shell(lerp3(a, b, f), [r, r, r], colour, undefined, Math.min(0.028, r * 0.3));
      d += Math.max(0.015, r * 0.5);
    }
  }
  /** A drawn stroke: a run of dots along a polyline. */
  function stroke(pts: readonly Vec3[], w0: number, w1: number, colour: Rgb, step = 0.12): void {
    for (let k = 0; k < pts.length - 1; k++) {
      for (let f = 0; f < 1; f += step) {
        const g = (k + f) / (pts.length - 1);
        dot(lerp3(pts[k]!, pts[k + 1]!, f), w0 + (w1 - w0) * g, colour);
      }
    }
  }

  // ============================================================ the gods
  function sculptGod(g: God, kind: "anubis" | "set"): void {
    const from = splats.length;
    const SKIN = kind === "anubis" ? BLACK : RED;
    const isA = kind === "anubis";
    const inner = g.inner;
    const HEAD = isA ? A_HEAD : S_HEAD;
    const EYE = isA ? A_EYE : S_EYE;
    const CHEST = isA ? A_CHEST : S_CHEST;
    const [APRON_A, APRON_B] = isA ? [LAPIS, GOLD[2]!] : [CARN, GOLD[2]!];
    const [WIG_A, WIG_B] = isA ? [LAPIS_D, GOLD[2]!] : [TURQ_D, GOLD[2]!];

    /** Skin, with the muscle lines Egyptian sculptors cut: linea alba, a six-pack, the fold under the pecs. */
    const skin: ColorFn = (n, p, b) => {
      const y = p[1] - F;
      let d = 0;
      if (n[2] > 0.45 && y > 1.86 && y < 2.22 && Math.abs(p[0]) < 0.16 && (Math.abs(p[0]) < 0.011 || fract((y - 1.86) / 0.12) < 0.13)) d = -1;
      if (n[2] > 0.35 && y > 2.25 && y < 2.3 && Math.abs(p[0]) > 0.04 && Math.abs(p[0]) < 0.3) d = -1;
      if (isA && b === 3 && Math.sin(p[0] * 50 + p[1] * 30) > 0.7) d = -1; // a polished, not matte, black
      return SKIN[clampBand(b + d)]!;
    };

    // ---------------- legs: a striding pose, outer foot forward
    for (const sd of [-1, 1]) {
      const fwd = sd === -inner ? 1 : 0;
      const hip: Vec3 = [sd * 0.17, F + 1.55, 0];
      const knee: Vec3 = [sd * 0.17, F + 0.82, fwd ? 0.2 : -0.1];
      const ankle: Vec3 = [sd * 0.16, F + 0.13, fwd ? 0.36 : -0.26];
      tube([hip, knee], 0.17, 0.11, skin);
      tube([knee, ankle], 0.11, 0.065, skin);
      shell(lerp3(knee, ankle, 0.3), [0.1, 0.17, 0.1], skin, undefined, 0.03); // calf
      shell([knee[0], knee[1] + 0.02, knee[2] + 0.06], [0.08, 0.07, 0.06], skin, undefined, 0.025); // kneecap
      // foot + sandal
      shell([ankle[0], F + 0.07, ankle[2] + 0.12], [0.085, 0.06, 0.2], skin, undefined, 0.025);
      for (let k = 0; k < 4; k++) shell([ankle[0] + (k - 1.5) * 0.035 * sd, F + 0.04, ankle[2] + 0.3], [0.022, 0.025, 0.03], skin, undefined, 0.015);
      box([ankle[0], F + 0.012, ankle[2] + 0.12], [0.1, 0.012, 0.24], 2500, 0.022, (_n, _p, b) => (b > 1 ? CARN : CARN_D));
      stroke([[ankle[0] - 0.08, F + 0.06, ankle[2] + 0.12], [ankle[0], F + 0.11, ankle[2] + 0.2], [ankle[0] + 0.08, F + 0.06, ankle[2] + 0.12]], 0.016, 0.016, GOLD[2]!, 0.1); // strap
      ring([ankle[0], F + 0.2, ankle[2]], [0, 1, 0], 0.075, 30, 0.02, (a) => (Math.floor(a * 4) % 2 ? GOLD[3]! : LAPIS)); // anklet
    }

    // ---------------- torso
    shell([0, F + 1.97, 0], [0.3, 0.3, 0.2], skin, undefined, 0.028); // abdomen
    shell([0, F + 2.32, -0.01], [0.42, 0.38, 0.23], skin, undefined, 0.028); // chest + lats
    for (const sd of [-1, 1]) {
      shell([sd * 0.17, F + 2.39, 0.12], [0.17, 0.12, 0.1], skin, undefined, 0.03); // pecs
      shell([sd * 0.47, F + 2.54, 0], [0.15, 0.15, 0.15], skin, undefined, 0.035); // deltoids
      shell([sd * 0.2, F + 2.4, -0.12], [0.17, 0.2, 0.1], skin, undefined, 0.035); // shoulder blades
    }
    dot([0, F + 1.88, 0.205], 0.014, SKIN[0]!); // navel
    tube([[0, F + 2.6, 0], [0, F + 2.95, 0.03]], 0.13, 0.12, skin); // neck
    tagFrom(from, (s) => (s.position[1] > F + 2.05 && s.position[1] < F + 2.75 && Math.abs(s.position[0]) < 0.45 ? rig(CHEST, 1) : undefined));

    // ---------------- usekh: the broad collar, bands of gold, lapis, turquoise and carnelian beads
    {
      const cf = splats.length;
      const bands: [number, Rgb][] = [[0.13, GOLD[3]!], [0.18, LAPIS], [0.235, GOLD[2]!], [0.27, TURQ], [0.33, GOLD[2]!], [0.37, CARN], [0.43, GOLD[1]!], [0.47, LAPIS]];
      for (let i = 0; i < 5200; i++) {
        const a = rng.range(0, Math.PI * 2);
        const rr = rng.range(0.13, 0.53);
        const front = Math.sin(a) > 0;
        const drop = (front ? 0.55 : 0.3) * (rr - 0.13) * Math.abs(Math.sin(a)) ** 1.3;
        const p: Vec3 = [Math.cos(a) * rr * 0.98, F + 2.75 - drop, Math.sin(a) * (0.17 + (rr - 0.13) * (front ? 0.36 : 0.2))];
        let c = GOLD[2]!;
        for (const [r0, col] of bands) if (rr >= r0) c = col;
        if (rr > 0.47) c = Math.floor(a * 34) % 2 ? LAPIS : GOLD[3]!; // teardrop pendants on the hem
        else if (c !== GOLD[2]! && c !== GOLD[1]! && c !== GOLD[3]! && fract(a * 24 + rr * 9) < 0.18) c = GOLD[1]!; // bead seams
        dot(p, 0.024, c, { tall: 0.7 });
      }
      // a gold-falcon clasp at each shoulder
      for (const sd of [-1, 1]) shell([sd * 0.47, F + 2.73, 0.02], [0.06, 0.04, 0.06], gold, undefined, 0.02);
      tagFrom(cf, () => rig(CHEST, 1));
    }

    // ---------------- shendyt: the pleated linen kilt, belt, and striped apron
    {
      const top = F + 1.84;
      const hem = F + 1.06;
      for (let i = 0; i < 6000; i++) {
        const y = rng.range(hem, top);
        const a = rng.range(0, Math.PI * 2);
        const f = (top - y) / (top - hem);
        const [rx, rz] = [0.31 + f * 0.15, 0.22 + f * 0.13];
        const n = normalize([Math.cos(a), 0.25, Math.sin(a)]);
        const pleat = Math.sin(a * 38 + f * 2) > 0.2 ? 0 : -1;
        const wrapEdge = Math.abs(Math.cos(a) - (0.25 - f * 0.4) * -inner) < 0.035 && Math.sin(a) > 0;
        const b = clampBand(shadeBand(n) + pleat);
        dot([Math.cos(a) * rx, y, Math.sin(a) * rz], 0.028, wrapEdge ? LINEN_D : b > 1 ? LINEN : b > 0 ? LINEN_D : STONE[2]!, { tall: 1.8 });
      }
      // hem fringe
      for (let i = 0; i < 260; i++) {
        const a = (i / 260) * Math.PI * 2;
        dot([Math.cos(a) * 0.47, hem - 0.015, Math.sin(a) * 0.36], 0.018, LINEN_D);
      }
      // belt: gold with a lapis zigzag, a cartouche buckle
      for (let i = 0; i < 1800; i++) {
        const a = rng.range(0, Math.PI * 2);
        const y = rng.range(F + 1.79, F + 1.92);
        const zig = Math.abs(y - (F + 1.855) - 0.04 * Math.sin(a * 22)) < 0.018;
        dot([Math.cos(a) * 0.325, y, Math.sin(a) * 0.235], 0.022, zig ? LAPIS : GOLD[clampBand(shadeBand([Math.cos(a), 0, Math.sin(a)]))]!);
      }
      for (let i = 0; i < 260; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = Math.sqrt(rng.next());
        const p: Vec3 = [Math.cos(a) * r * 0.05, F + 1.855 + Math.sin(a) * r * 0.075, 0.25];
        dot(p, 0.014, r > 0.82 ? GOLD[3]! : r < 0.3 ? (isA ? LAPIS : CARN) : GOLD[1]!);
      }
      // apron: a stiff trapezoid hanging from the belt, banded, edged with beads, uraei at the hem
      for (let i = 0; i < 1800; i++) {
        const f = rng.next();
        const w = 0.09 + f * 0.07;
        const u = rng.range(-w, w);
        const y = F + 1.78 - f * 0.74;
        const edge = Math.abs(u) > w - 0.02;
        const band = Math.floor(f * 11) % 2 === 0;
        dot([u, y, 0.26 + f * 0.12], 0.02, edge ? GOLD[3]! : band ? APRON_A : APRON_B, { tall: 0.8 });
      }
      for (const sd of [-1, 1]) {
        // little cobras rearing at the apron's hem
        stroke([[sd * 0.09, F + 1.05, 0.39], [sd * 0.09, F + 1.12, 0.4], [sd * 0.1, F + 1.17, 0.41]], 0.022, 0.02, GOLD[2]!);
        shell([sd * 0.1, F + 1.19, 0.41], [0.035, 0.03, 0.02], (_n, _p, b) => (b > 1 ? GOLD[3]! : GOLD[1]!), undefined, 0.012);
      }
    }

    // ---------------- arms
    const L1 = 0.58;
    const L2 = 0.55;
    const armlet = (sh: Vec3, el: Vec3) => ring(lerp3(sh, el, 0.38), [el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]], 0.12, 34, 0.022, (a) => (Math.floor(a * 3) % 2 ? GOLD[3]! : isA ? LAPIS : TURQ));
    const bracelet = (el: Vec3, wr: Vec3) => {
      const ax: Vec3 = [wr[0] - el[0], wr[1] - el[1], wr[2] - el[2]];
      for (const f of [0.78, 0.85, 0.92]) ring(lerp3(el, wr, f), ax, 0.085, 30, 0.02, () => (f === 0.85 ? (isA ? LAPIS : CARN) : GOLD[2]!));
    };
    const arm = (sh: Vec3, wr: Vec3, bend: Vec3) => {
      const el = elbowFor(sh, wr, L1, L2, bend);
      tube([sh, el], 0.125, 0.085, skin);
      tube([el, wr], 0.085, 0.06, skin);
      shell(lerp3(sh, el, 0.45), [0.1, 0.1, 0.1], skin, undefined, 0.03); // bicep
      shell(lerp3(el, wr, 0.3), [0.08, 0.08, 0.08], skin, undefined, 0.025); // forearm
      armlet(sh, el);
      bracelet(el, wr);
      return el;
    };
    /** A fist gripping something vertical at `c`. */
    const fist = (c: Vec3, sd: number) => {
      shell(c, [0.065, 0.08, 0.075], skin, undefined, 0.022);
      for (let k = 0; k < 4; k++) shell([c[0] - sd * 0.015, c[1] + 0.045 - k * 0.032, c[2] + 0.065], [0.028, 0.02, 0.025], skin, undefined, 0.012);
      shell([c[0] - sd * 0.05, c[1] + 0.05, c[2] + 0.04], [0.025, 0.04, 0.025], skin, undefined, 0.012); // thumb
    };

    const shIn: Vec3 = [inner * 0.5, F + 2.55, 0];
    const shOut: Vec3 = [-inner * 0.5, F + 2.55, 0];

    // outer arm hangs down; Anubis carries an ankh, Set clenches a fist
    {
      const hand: Vec3 = [-inner * 0.6, F + 1.48, 0.1];
      const wr: Vec3 = [hand[0], hand[1] + 0.1, hand[2] - 0.01];
      arm(shOut, wr, [-inner * 0.6, 0, -1]);
      fist(hand, -inner);
      if (isA) {
        // ankh, the key of life: its loop through the fist, crossbar and shaft hanging below
        const c: Vec3 = [hand[0], hand[1] - 0.03, hand[2] + 0.02];
        for (let a = 0; a < Math.PI * 2; a += 0.06) dot([c[0] + Math.sin(a) * 0.085, c[1] + 0.02 + Math.cos(a) * 0.12, c[2]], 0.024, GOLD[clampBand(2 + (Math.sin(a) > 0.3 ? 1 : 0))]!);
        for (let u = -0.15; u <= 0.15; u += 0.012) dot([c[0] + u, c[1] - 0.13, c[2]], 0.03, Math.abs(u) > 0.13 ? GOLD[3]! : GOLD[2]!, { tall: 0.9 });
        for (let f = 0; f <= 1; f += 0.03) dot([c[0], c[1] - 0.15 - f * 0.38, c[2]], 0.026 + f * 0.022, f > 0.4 && f < 0.5 ? LAPIS : GOLD[clampBand(1 + (f < 0.5 ? 1 : 0))]!, { tall: 0.8 });
      }
    }

    if (isA) {
      // inner arm reaches out to steady the string of the heart's pan
      const target = toLocal(g, [-BEAM_HALF, F + 2.55, SCALE_Z + 0.115]);
      const dir = normalize([target[0] - shIn[0], target[1] - shIn[1], target[2] - shIn[2]]);
      const wr: Vec3 = [target[0] - dir[0] * 0.17, target[1] - dir[1] * 0.17, target[2] - dir[2] * 0.17];
      arm(shIn, wr, [0.6, -1, -0.3]);
      const palm: Vec3 = lerp3(wr, target, 0.45);
      shell(palm, [0.06, 0.075, 0.07], skin, undefined, 0.02);
      // fingers: index and thumb pinching the string, the rest curled
      stroke([palm, lerp3(palm, target, 0.6), target], 0.028, 0.02, SKIN[1]!, 0.1);
      stroke([[palm[0], palm[1] + 0.05, palm[2]], [target[0] - 0.02, target[1] + 0.04, target[2] - 0.02], [target[0], target[1] + 0.01, target[2] + 0.01]], 0.026, 0.019, SKIN[2]!, 0.1);
      for (let k = 0; k < 3; k++) stroke([[palm[0], palm[1] - 0.02 - k * 0.025, palm[2]], [palm[0] + dir[0] * 0.07, palm[1] - 0.05 - k * 0.025, palm[2] + dir[2] * 0.07], [palm[0] + dir[0] * 0.05, palm[1] - 0.08 - k * 0.02, palm[2] + dir[2] * 0.03]], 0.024, 0.018, SKIN[1]!, 0.15);
    } else {
      // inner arm holds the was-sceptre upright: a staff of power whose head is Set's own beast
      const sx = inner * 0.42;
      const sz = 0.56;
      const hand: Vec3 = [sx, F + 1.98, sz];
      arm(shIn, [hand[0] - inner * 0.02, hand[1] + 0.02, hand[2] - 0.08], [inner * 0.4, -1, 0.2]);
      fist(hand, inner);
      const staff = (y: number): Rgb => (fract(y * 2.2) < 0.08 ? GOLD[3]! : fract(y * 2.2) < 0.16 ? LAPIS : INK);
      for (let y = F + 0.12; y < F + 3.55; y += 0.016) {
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + y * 9;
          dot([sx + Math.cos(a) * 0.022, y, sz + Math.sin(a) * 0.022], 0.024, staff(y));
        }
      }
      // forked foot
      for (const sd of [-1, 1]) stroke([[sx, F + 0.14, sz], [sx + sd * 0.07, F + 0.06, sz], [sx + sd * 0.07, F + 0.0, sz]], 0.024, 0.02, GOLD[2]!);
      // the head: a slanted beast's snout and ear
      stroke([[sx, F + 3.52, sz - 0.04], [sx, F + 3.6, sz + 0.06], [sx, F + 3.6, sz + 0.2], [sx, F + 3.52, sz + 0.28]], 0.035, 0.022, GOLD[2]!, 0.08);
      stroke([[sx, F + 3.6, sz - 0.02], [sx, F + 3.68, sz - 0.06]], 0.025, 0.02, GOLD[3]!);
      dot([sx + inner * 0.025, F + 3.6, sz + 0.07], 0.015, INK);
    }

    // ---------------- tail (Set only): the forked, stiff, upright tail of the Set animal
    if (!isA) {
      const tf = splats.length;
      const pts: Vec3[] = [TAIL_ROOT_L, [0, F + 1.85, -0.5], [0, F + 2.3, -0.72], [0, F + 2.95, -0.8]];
      tube(pts, 0.065, 0.045, skin);
      for (const sd of [-1, 1]) stroke([[0, F + 2.95, -0.8], [sd * 0.08, F + 3.12, -0.82], [sd * 0.1, F + 3.3, -0.86]], 0.04, 0.025, SKIN[1]!, 0.08);
      tagFrom(tf, (s) => rig(S_TAIL, clamp01((s.position[1] - TAIL_ROOT_L[1]) / 1.6)));
    }

    // ---------------- head
    const hf = splats.length;
    const headW = (p: Vec3) => clamp01((p[1] - (F + 2.6)) / 0.32);
    // tripartite wig: striped cap behind the ears, lappets falling over the collar
    for (let i = 0; i < 4200; i++) {
      const u = rng.onSphere();
      const p: Vec3 = [u[0] * 0.27, F + 2.97 + u[1] * 0.36, -0.06 + u[2] * 0.26];
      if (u[2] > 0.3 || p[1] > F + 3.26 || p[1] < F + 2.6) continue;
      const n = normalize([u[0], u[1], u[2]]);
      const stripe = fract((p[1] - F) * 16) < 0.5;
      dot(p, 0.026, stripe ? (shadeBand(n) > 1 ? WIG_B : GOLD[1]!) : WIG_A, { tall: 0.8 });
    }
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 1400; i++) {
        const f = rng.next();
        const top: Vec3 = [sd * 0.2, F + 3.08, 0.08];
        const bot: Vec3 = [sd * 0.26, F + 2.5, 0.29];
        const c = lerp3(top, bot, f);
        const u = rng.range(-1, 1);
        const p: Vec3 = [c[0] + u * 0.08, c[1] - Math.abs(u) * 0.02, c[2] + Math.abs(u) * -0.02];
        const stripe = fract((p[1] - F) * 16) < 0.5;
        dot(p, 0.024, f > 0.95 ? GOLD[3]! : stripe ? WIG_B : WIG_A, { tall: 0.8 });
      }
    }
    // cranium, brow, cheeks
    shell([0, F + 3.07, 0.0], [0.19, 0.19, 0.22], skin, undefined, 0.022);
    for (const sd of [-1, 1]) {
      shell([sd * 0.09, F + 3.14, 0.14], [0.08, 0.05, 0.08], skin, undefined, 0.018);
      shell([sd * 0.11, F + 2.98, 0.12], [0.08, 0.08, 0.09], skin, undefined, 0.02);
    }
    if (isA) {
      // jackal muzzle: long, straight, narrowing to a black nose
      for (let k = 0; k <= 12; k++) {
        const f = k / 12;
        shell([0, F + 3.06 - f * 0.1, 0.18 + f * 0.56], [0.115 - f * 0.065, 0.095 - f * 0.045, 0.08], skin, undefined, 0.016);
        shell([0, F + 2.94 - f * 0.03, 0.16 + f * 0.5], [0.085 - f * 0.04, 0.045, 0.07], skin, undefined, 0.016); // lower jaw
      }
      shell([0, F + 2.97, 0.76], [0.045, 0.04, 0.04], (n) => (shadeBand(n) > 2 ? BLACK[3]! : INK), undefined, 0.014);
      for (const sd of [-1, 1]) dot([sd * 0.02, F + 2.95, 0.79], 0.01, INK);
      // a gold line traces the lips back to the cheek
      stroke([[0, F + 2.96, 0.72], [0.0, F + 2.965, 0.5], [0, F + 2.97, 0.32]], 0.008, 0.008, GOLD[1]!, 0.06);
      for (const sd of [-1, 1]) stroke([[sd * 0.03, F + 2.965, 0.68], [sd * 0.06, F + 2.97, 0.46], [sd * 0.1, F + 2.985, 0.26], [sd * 0.13, F + 3.0, 0.16]], 0.013, 0.012, GOLD[1]!, 0.08);
    } else {
      // Set animal: a long, down-curving, narrow snout
      const curve: Vec3[] = [[0, F + 3.07, 0.17], [0, F + 3.06, 0.36], [0, F + 3.0, 0.54], [0, F + 2.9, 0.68], [0, F + 2.8, 0.74]];
      for (let k = 0; k < curve.length - 1; k++) {
        for (let f = 0; f < 1; f += 0.1) {
          const s = (k + f) / (curve.length - 1);
          shell(lerp3(curve[k]!, curve[k + 1]!, f), [0.1 - s * 0.06, 0.09 - s * 0.05, 0.08 - s * 0.04], skin, undefined, 0.015);
        }
      }
      shell([0, F + 2.97, 0.25], [0.07, 0.05, 0.12], skin, undefined, 0.016); // jaw
      shell([0, F + 2.78, 0.75], [0.035, 0.03, 0.03], (n) => (shadeBand(n) > 2 ? RED[1]! : INK), undefined, 0.012);
      for (const sd of [-1, 1]) stroke([[sd * 0.05, F + 2.97, 0.36], [sd * 0.08, F + 2.99, 0.22], [sd * 0.12, F + 3.0, 0.14]], 0.012, 0.012, INK, 0.08); // mouth line
    }
    // eyes: almond, kohl-lined with the long cosmetic tail, gold-rimmed
    const ef = splats.length;
    for (const sd of [-1, 1]) {
      const [ex, ey, ez] = [sd * 0.115, F + 3.12, isA ? 0.205 : 0.2];
      dot([ex, ey, ez], 0.062, isA ? GOLD[2]! : INK, { tall: 0.6 });
      dot([ex + sd * 0.004, ey, ez + 0.012], 0.05, WHITE, { tall: 0.55 });
      dot([ex + sd * 0.006, ey, ez + 0.022], 0.032, isA ? A_IRIS : S_IRIS);
      dot([ex + sd * 0.006, ey, ez + 0.03], 0.015, INK);
      dot([ex - sd * 0.002, ey + 0.008, ez + 0.034], 0.007, WHITE);
    }
    tagFrom(ef, () => rig(EYE, 1));
    for (const sd of [-1, 1]) {
      const kohl = isA ? GOLD[2]! : INK;
      stroke([[sd * 0.08, F + 3.15, 0.215], [sd * 0.13, F + 3.155, 0.19], [sd * 0.17, F + 3.14, 0.12], [sd * 0.19, F + 3.12, 0.04]], 0.012, 0.01, kohl, 0.08); // cosmetic line
      stroke([[sd * 0.08, F + 3.19, 0.21], [sd * 0.13, F + 3.2, 0.18], [sd * 0.17, F + 3.19, 0.1]], 0.011, 0.008, kohl, 0.1); // painted brow
    }
    // ears
    for (const sd of [-1, 1]) {
      const eb = splats.length;
      const base = EAR_BASE_L(sd);
      if (isA) {
        const tip: Vec3 = [sd * 0.17, F + 3.9, -0.08];
        for (let i = 0; i < 1500; i++) {
          const f = 1 - Math.sqrt(rng.next());
          const w = 0.13 * (1 - f) + 0.008;
          const c = lerp3(base, tip, f);
          const u = rng.range(-1, 1);
          const front = rng.next() < 0.55;
          const p: Vec3 = [c[0] + u * w, c[1] - Math.abs(u) * 0.05, c[2] + (front ? 0.03 : -0.04) * (1 - f * 0.6) + Math.abs(u) * 0.02];
          const inside = front && Math.abs(u) < 0.66 && f < 0.88;
          const col = inside ? (Math.abs(u) < 0.3 ? GOLD[1]! : GOLD[2]!) : front && Math.abs(u) < 0.8 ? GOLD[3]! : BLACK[clampBand(shadeBand([sd * 0.4, 0.2, front ? 1 : -1]))]!;
          dot(p, 0.024, col, { tall: 1.5 });
        }
      } else {
        // squared-off Set ears: a tall stalk flaring to a flat top
        for (let i = 0; i < 1300; i++) {
          const f = rng.next();
          const y = base[1] + f * 0.66;
          const w = f < 0.72 ? 0.028 + f * 0.012 : 0.045 + (f - 0.72) * 0.32;
          const u = rng.range(-1, 1);
          const front = rng.next() < 0.55;
          const p: Vec3 = [base[0] + sd * (0.02 + f * 0.09) + u * w, y, base[2] + (front ? 0.022 : -0.022)];
          const inside = front && Math.abs(u) < 0.55 && f > 0.1 && f < 0.95;
          dot(p, 0.022, inside ? RED[0]! : f > 0.97 ? RED[3]! : RED[clampBand(shadeBand([sd * 0.4, 0.2, front ? 1 : -1]))]!, { tall: 1.3 });
        }
      }
      tagFrom(eb, (s) => rig(isA ? (sd < 0 ? A_EAR_L : A_EAR_R) : HEAD, isA ? clamp01((s.position[1] - base[1]) / 0.66) : 1));
    }
    tagFrom(hf, (s) => (s.rig ? undefined : rig(HEAD, headW(s.position))));

    // ---------------- into the world
    for (let i = from; i < splats.length; i++) {
      const s = splats[i]!;
      const head = i >= hf;
      const k = GOD_SCALE * (head ? HEAD_SCALE : 1);
      splats[i] = { ...s, position: toWorld(g, head ? headGrow(s.position) : s.position), scale: [s.scale[0] * k, s.scale[1] * k, s.scale[2] * k] };
    }
  }

  setDensity(650);
  sculptGod(ANUBIS, "anubis");
  sculptGod(SET, "set");

  // Set's khamsin: a whirl of sand coiling round his feet
  for (let k = 0; k < 900; k++) splats.push({ position: SET.pos, scale: [0.045, 0.03, 0.045], color: k % 3 ? SAND_L : SAND_D, opacity: 0.9, rig: rig(SAND, rng.next()) });
  // ...and Set's eyes smoulder
  for (const sd of [-1, 1]) splats.push({ position: toWorld(SET, headGrow([sd * 0.121, F + 3.12, 0.23])), scale: [0.06, 0.04, 0.03], color: S_IRIS, opacity: 0.35, rig: rig(S_GLOW, 1) });

  // ============================================================ the scales of Ma'at
  setDensity(500);
  {
    const [sx, sz] = [FULCRUM[0], FULCRUM[2]];
    // stepped plinth, inlaid with a band of glyphs
    box([sx, F + 0.08, sz], [0.36, 0.08, 0.36], 1600, 0.03, (n, p, b) => (Math.abs(p[1] - F - 0.08) < 0.03 && n[1] === 0 ? (fract((p[0] + p[2]) * 10) < 0.5 ? LAPIS : GOLD[2]!) : STONE[clampBand(b)]!));
    box([sx, F + 0.21, sz], [0.24, 0.05, 0.24], 1600, 0.03, (_n, _p, b) => STONE[clampBand(b + 1)]!);
    // the post: a papyrus stem banded in gold and lapis
    limb([[sx, F + 0.26, sz], [sx, FULCRUM[1] - 0.08, sz]], 0.07, 0.055, (_n, p, b) => (fract(p[1] * 3) < 0.15 ? LAPIS : GOLD[clampBand(b)]!));
    shell([sx, FULCRUM[1] - 0.1, sz], [0.11, 0.07, 0.11], (_n, p, b) => (Math.sin(Math.atan2(p[2] - sz, p[0] - sx) * 8) > 0 ? TURQ : GOLD[clampBand(b)]!), undefined, 0.02);
    // Ma'at's feather crowning the post
    for (let f = 0; f <= 1; f += 0.025) {
      const y = FULCRUM[1] + 0.1 + f * 0.48;
      const w = 0.06 * Math.sin(Math.PI * Math.min(1, f * 1.1)) + 0.01;
      const lean = f * f * 0.08;
      for (let u = -1; u <= 1; u += 0.25) dot([sx + u * w, y, sz + lean], 0.018, u === 0 ? GOLD[2]! : fract(f * 9 + Math.abs(u)) < 0.15 ? LINEN_D : WHITE);
    }
    // the beam, with lotus-flared ends and hooks
    const bf = splats.length;
    for (let x = -BEAM_HALF; x <= BEAM_HALF; x += 0.012) {
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + x * 7;
        const flare = Math.max(0, Math.abs(x) - BEAM_HALF + 0.12) * 0.5;
        const r = 0.03 + flare;
        dot([sx + x, FULCRUM[1] + Math.cos(a) * r, sz + Math.sin(a) * r], 0.022, fract(x * 4) < 0.12 ? LAPIS : GOLD[clampBand(shadeBand([0, Math.cos(a), Math.sin(a)]))]!);
      }
    }
    shell(FULCRUM, [0.06, 0.06, 0.06], gold, undefined, 0.02);
    tagFrom(bf, () => rig(BEAM, 0));
    // plumb line and bob hanging from the beam's centre
    {
      const pf = splats.length;
      for (let y = 0; y < 0.42; y += 0.015) dot([sx, FULCRUM[1] - 0.05 - y, sz + 0.08], 0.008, INK);
      shell([sx, FULCRUM[1] - 0.52, sz + 0.08], [0.04, 0.06, 0.04], gold, undefined, 0.015);
      tagFrom(pf, (s) => rig(PLUMB, clamp01((FULCRUM[1] - s.position[1]) / 0.55)));
    }
    // pans: three cords from each hook to a shallow bowl
    for (const sd of [-1, 1]) {
      const pf = splats.length;
      const end = beamEnd(sd, 0);
      const pan: Vec3 = [end[0], end[1] - PAN_DROP, end[2]];
      for (let c = 0; c < 3; c++) {
        const a = Math.PI / 2 + (c / 3) * Math.PI * 2;
        const rim: Vec3 = [pan[0] + Math.cos(a) * 0.24, pan[1] + 0.02, pan[2] + Math.sin(a) * 0.24];
        for (let f = 0; f <= 1; f += 0.012) dot(lerp3([end[0], end[1] - 0.04, end[2]], rim, f), 0.008, GOLD[1]!);
      }
      for (let i = 0; i < 1400; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = Math.sqrt(rng.next()) * 0.25;
        const depth = 0.08 * (1 - (r / 0.25) ** 2);
        const up = rng.next() < 0.5;
        const p: Vec3 = [pan[0] + Math.cos(a) * r, pan[1] - depth - (up ? 0 : 0.015), pan[2] + Math.sin(a) * r];
        dot(p, 0.022, r > 0.235 ? GOLD[3]! : up ? GOLD[clampBand(1 + (r > 0.12 ? 1 : 0))]! : GOLD[1]!, { tall: 0.5 });
      }
      if (sd < 0) {
        // the heart of the dead, an ib vessel: plump body, two little handles, lid
        const h: Vec3 = [pan[0], pan[1] + 0.08, pan[2]];
        shell(h, [0.09, 0.1, 0.08], (n, _p, b) => (b > 2 && n[1] > 0.4 ? CARN : b > 0 ? RED[clampBand(b)]! : CARN_D), undefined, 0.018);
        shell([h[0], h[1] + 0.11, h[2]], [0.05, 0.025, 0.05], (_n, _p, b) => (b > 1 ? CARN : CARN_D), undefined, 0.012);
        for (const s2 of [-1, 1]) shell([h[0] + s2 * 0.09, h[1] + 0.05, h[2]], [0.022, 0.03, 0.02], (_n, _p, b) => (b > 1 ? CARN : CARN_D), undefined, 0.01);
      } else {
        // the feather of truth, standing in its pan
        for (let f = 0; f <= 1; f += 0.025) {
          const y = pan[1] + f * 0.4;
          const w = 0.065 * Math.sin(Math.PI * Math.min(1, f * 1.1)) + 0.01;
          for (let u = -1; u <= 1; u += 0.2) dot([pan[0] + u * w + f * f * 0.06, y, pan[2]], 0.017, u === 0 ? GOLD[2]! : fract(f * 9 + Math.abs(u)) < 0.15 ? LINEN_D : WHITE);
        }
      }
      tagFrom(pf, () => rig(sd < 0 ? PAN_L : PAN_R, 1));
    }
  }

  // ============================================================ braziers: bronze tripods with fire
  setDensity(400);
  for (const sd of [-1, 1]) {
    const [bx, bz] = [sd * BRAZIER_X, BRAZIER_Z];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.5;
      limb([[bx + Math.cos(a) * 0.32, F, bz + Math.sin(a) * 0.32], [bx + Math.cos(a) * 0.16, F + 0.55, bz + Math.sin(a) * 0.16], [bx + Math.cos(a) * 0.26, F + 0.95, bz + Math.sin(a) * 0.26]], 0.04, 0.03, gold);
      shell([bx + Math.cos(a) * 0.33, F + 0.04, bz + Math.sin(a) * 0.33], [0.06, 0.04, 0.06], gold, undefined, 0.02); // lion's-paw feet
    }
    for (let i = 0; i < 1600; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next());
      const outer = rng.next() < 0.55;
      const y = F + 0.95 + (outer ? r * r * 0.2 : 0.12);
      const p: Vec3 = [bx + Math.cos(a) * r * 0.4, y, bz + Math.sin(a) * r * 0.4];
      dot(p, 0.03, outer ? (r > 0.95 ? GOLD[3]! : GOLD[clampBand(shadeBand([Math.cos(a), -0.5, Math.sin(a)]))]!) : rng.next() < 0.4 ? FIRE[1]! : CARN_D, { tall: 0.6 });
    }
    // flames
    for (let i = 0; i < 420; i++) {
      const h = rng.next() ** 1.4;
      const r = (1 - h) * 0.3 * Math.sqrt(rng.next());
      const a = rng.range(0, Math.PI * 2);
      const col = h < 0.25 ? FIRE[2]! : h < 0.65 ? FIRE[1]! : FIRE[0]!;
      splats.push({ position: [bx + Math.cos(a) * r, FLAME_BASE + h * 0.85, bz + Math.sin(a) * r], scale: [0.05 * (1 - h * 0.5), 0.09, 0.05 * (1 - h * 0.5)], color: col, opacity: 0.9, rig: rig(FLAME, rng.next()) });
    }
    splats.push({ position: [bx, FLAME_BASE + 0.25, bz], scale: [0.4, 0.45, 0.4], color: FIRE[1]!, opacity: 0.2, rig: rig(FLAME, 0.5) });
    for (let k = 0; k < 26; k++) splats.push({ position: [bx, FLAME_BASE, bz], scale: [0.022, 0.022, 0.022], color: k % 2 ? FIRE[2]! : FIRE[1]!, opacity: 1, rig: rig(EMBER, rng.next()) });
  }

  // ============================================================ the temple
  setDensity(200);
  // platform of sandstone slabs; a frieze of glyphs round its face
  {
    const [hx, hz] = [4.8, 2.5];
    const cz = 0.1;
    for (let x = -hx; x <= hx; x += 0.065) {
      for (let z = cz - hz; z <= cz + hz; z += 0.065) {
        const px = x + rng.range(-0.02, 0.02);
        const pz = z + rng.range(-0.02, 0.02);
        const [i, j] = [Math.floor((px + 10) / 0.8 + (Math.floor((pz + 10) / 0.6) % 2) * 0.5), Math.floor((pz + 10) / 0.6)];
        const joint = fract((px + 10) / 0.8 + (j % 2) * 0.5) < 0.04 || fract((pz + 10) / 0.6) < 0.05;
        const tone = hash2(i, j) > 0.6 ? 3 : hash2(i, j) > 0.25 ? 2 : 1;
        const path = Math.abs(px) < 0.7 && pz > 1.2;
        const sand = Math.abs(px) > 4.0 + 0.3 * Math.sin(pz * 3) && rng.next() < 0.7;
        dot([px, F, pz], 0.045, joint ? STONE[0]! : sand ? SAND_L : path && hash2(i, j) > 0.5 ? STONE[clampBand(tone + 1)]! : STONE[tone]!, { tall: 0.35 });
      }
    }
    const frieze: ColorFn = (n, p, b) => {
      const along = n[0] !== 0 ? p[2] : p[0];
      const v = (p[1] - 0.05) / 0.2;
      if (v > 0 && v < 1) {
        const cell = Math.floor((along + 20) / 0.2);
        const cu = fract((along + 20) / 0.2);
        if (glyph(cell, n[0] * 3 + n[2], cu, v)) return hash2(cell, 3) > 0.5 ? LAPIS : TURQ_D;
      }
      return p[1] > F - 0.04 || p[1] < 0.03 ? STONE[clampBand(b - 1)]! : STONE[clampBand(b)]!;
    };
    box([0, F / 2, cz], [hx, F / 2, hz], 1600, 0.03, frieze, 0b110011);
    // a ramp of steps down the front
    for (let k = 0; k < 2; k++) box([0, F * (0.25 + k * 0.5) - F * 0.25, cz + hz + 0.25 - k * 0.12], [0.8, F * (0.25 + k * 0.25), 0.14], 1200, 0.03, (_n, _p, b) => STONE[clampBand(b + (k ? 0 : -1))]!, 0b111110);
  }

  // two lotus-papyrus columns, carved and painted, holding up a lintel with the winged sun
  const COL_Z = -1.55;
  const COL_H = 5.3;
  for (const sd of [-1, 1]) {
    const cx = sd * 3.7;
    shell([cx, F + 0.1, COL_Z], [0.55, 0.1, 0.55], (_n, _p, b) => STONE[clampBand(b)]!, undefined, 0.04);
    for (let i = 0; i < 19000; i++) {
      const y = rng.range(F + 0.2, F + COL_H);
      const a = rng.range(0, Math.PI * 2);
      const swell = 0.4 + 0.05 * Math.sin(((y - F) / COL_H) * Math.PI) - (y > F + COL_H - 0.4 ? (y - F - COL_H + 0.4) * 0.25 : 0);
      const n: Vec3 = [Math.cos(a), 0, Math.sin(a)];
      const b = shadeBand(n);
      const vy = (y - F) / 0.34;
      const reg = Math.floor(vy);
      const around = (a / (Math.PI * 2)) * 12;
      let c: Rgb = STONE[b]!;
      if (y > F + COL_H - 0.7) c = Math.floor(around * 2) % 3 === 0 ? TURQ : Math.floor(around * 2) % 3 === 1 ? STONE[b]! : GOLD[1]!; // binding bands
      else if (reg % 4 === 0) c = fract(vy) < 0.15 || fract(vy) > 0.85 ? STONE[0]! : fract(around * 3) < 0.5 ? CARN : LAPIS;
      else if (reg > 1 && glyph(Math.floor(around), reg + sd * 50, fract(around), fract(vy))) c = (reg + Math.floor(around)) % 3 === 0 ? LAPIS : (reg + Math.floor(around)) % 3 === 1 ? TURQ_D : CARN_D;
      dot([cx + Math.cos(a) * swell, y, COL_Z + Math.sin(a) * swell], 0.032, c, { tall: 1.1 });
    }
    // open papyrus capital: a flaring bell of sepals
    for (let i = 0; i < 4200; i++) {
      const f = rng.next();
      const a = rng.range(0, Math.PI * 2);
      const r = 0.3 + 0.4 * f ** 1.6;
      const n = normalize([Math.cos(a), -0.5 + f, Math.sin(a)]);
      const leaf = Math.sin(a * 16) > -0.2;
      const tip = fract(a * 16 / (Math.PI * 2)) ;
      const col = f > 0.9 ? GOLD[2]! : leaf ? (tip < 0.5 ? TURQ : TURQ_D) : STONE[clampBand(shadeBand(n))]!;
      dot([cx + Math.cos(a) * r, F + COL_H + f * 0.55, COL_Z + Math.sin(a) * r], 0.038, col);
    }
    box([cx, F + COL_H + 0.65, COL_Z], [0.45, 0.1, 0.45], 900, 0.035, (_n, _p, b) => STONE[clampBand(b)]!);
  }
  {
    const top = F + COL_H + 0.75;
    const [hx, hy, hz] = [4.4, 0.32, 0.42];
    const lintel: ColorFn = (n, p, b) => {
      const v = (p[1] - top) / (hy * 2);
      if (n[2] > 0 && v > 0.78) return Math.floor((p[0] + 10) / 0.12) % 4 === 0 ? LAPIS : Math.floor((p[0] + 10) / 0.12) % 4 === 2 ? TURQ : GOLD[1]!; // cavetto cornice stripes
      if (n[2] > 0 && v > 0.72) return STONE[0]!;
      if (n[2] > 0 && Math.abs(p[0]) > 2.0 && v > 0.12 && v < 0.62) {
        const cell = Math.floor((p[0] + 10) / 0.22);
        if (glyph(cell, 77, fract((p[0] + 10) / 0.22), (v - 0.12) / 0.5)) return hash2(cell, 9) > 0.5 ? LAPIS : CARN_D;
      }
      return STONE[clampBand(b)]!;
    };
    box([0, top + hy, COL_Z], [hx, hy, hz], 900, 0.035, lintel);
    box([0, top + hy * 2 + 0.06, COL_Z + 0.06], [hx + 0.12, 0.06, hz + 0.1], 700, 0.035, (_n, _p, b) => STONE[clampBand(b + 1)]!); // overhanging cornice lip
    // the winged sun disc: Ra's disc, two rearing uraei, wings of graded feathers
    const zc = COL_Z + hz + 0.02;
    const yc = top + hy * 0.95;
    for (let i = 0; i < 900; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * 0.22;
      const b = shadeBand(normalize([Math.cos(a) * r, Math.sin(a) * r, 0.2]));
      dot([Math.cos(a) * r, yc + Math.sin(a) * r, zc + 0.05 + Math.sqrt(0.05 - r * r * 0.9) * 0.3], 0.022, r > 0.19 ? GOLD[3]! : b > 2 ? CARN : CARN_D);
    }
    for (const sd of [-1, 1]) {
      // uraeus: a cobra hooding up beside the disc
      stroke([[sd * 0.2, yc - 0.24, zc + 0.04], [sd * 0.26, yc - 0.12, zc + 0.06], [sd * 0.26, yc + 0.05, zc + 0.06], [sd * 0.24, yc + 0.14, zc + 0.08]], 0.03, 0.022, GOLD[2]!, 0.08);
      shell([sd * 0.25, yc + 0.03, zc + 0.05], [0.05, 0.08, 0.02], (_n, p, b) => (Math.abs(p[0] - sd * 0.25) < 0.015 ? CARN : GOLD[clampBand(b)]!), undefined, 0.012);
      // wing: three tiers of feathers sweeping out and slightly down
      for (let i = 0; i < 3200; i++) {
        const u = rng.next();
        const x = sd * (0.3 + u * 1.75);
        const yTop = yc + 0.12 - u * 0.12 + Math.sin(u * Math.PI) * 0.06;
        const depth = 0.12 + (1 - u) * 0.18;
        const v = rng.next();
        const y = yTop - v * depth;
        const tier = v < 0.3 ? 0 : v < 0.6 ? 1 : 2;
        const feather = fract(u * (tier === 2 ? 26 : 40)) < 0.15;
        const col = feather ? GOLD[1]! : tier === 0 ? (fract(u * 40) < 0.5 ? CARN : GOLD[2]!) : tier === 1 ? TURQ : LAPIS;
        dot([x, y, zc + 0.02], 0.018, col, { tall: 0.8 });
      }
    }
  }

  // ============================================================ the desert beyond: dunes, two pyramids, the sun
  setDensity(60);
  {
    const dune = (x: number, z: number) => {
      const far = clamp01((-2.7 - z) / 2.5);
      return far * (0.35 + 0.3 * Math.sin(x * 0.55 + z * 0.4) + 0.18 * Math.sin(x * 1.3 - z * 0.9));
    };
    for (let x = -7; x <= 7; x += 0.1) {
      for (let z = -10; z <= 3.4; z += 0.1) {
        const px = x + rng.range(-0.04, 0.04);
        const pz = z + rng.range(-0.04, 0.04);
        if (Math.abs(px) < 4.85 && pz > -2.45 && pz < 2.65) continue;
        const h = dune(px, pz);
        const slope = dune(px + 0.1, pz) - dune(px - 0.1, pz) + (dune(px, pz - 0.1) - dune(px, pz + 0.1)) * 0.5;
        const ripple = Math.sin((px * 0.35 + pz) * 13 + Math.sin(px * 2) * 2);
        const c = slope > 0.03 ? SAND_L : slope < -0.04 ? STONE[2]! : ripple > 0.55 ? SAND_L : ripple < -0.7 ? STONE[2]! : SAND_D;
        dot([px, Math.max(0, h) + 0.01, pz], 0.07, c, { tall: 0.35 });
      }
    }
    // drifts of sand piled against the platform
    for (let i = 0; i < 900; i++) {
      const sd = rng.next() < 0.5 ? -1 : 1;
      const z = rng.range(-2.4, 2.6);
      const d = rng.range(0, 0.8);
      const h = F * (1 - d / 0.8) * (0.6 + 0.4 * Math.sin(z * 2.3));
      dot([sd * (4.82 + d), Math.max(0.01, h), z], 0.06, h > 0.15 ? SAND_L : SAND_D, { tall: 0.4 });
    }
    const pyramid = (cx: number, cz: number, b: number, H: number) => {
      const count = Math.round(b * b * 4 * 120);
      for (let i = 0; i < count; i++) {
        const face = Math.floor(rng.next() * 4);
        const s = 1 - Math.sqrt(rng.next());
        const u = rng.range(-1, 1) * (1 - s);
        const w = b * (1 - s);
        const local: [number, number] = face === 0 ? [u * b, w] : face === 1 ? [w, -u * b] : face === 2 ? [-u * b, -w] : [-w, u * b];
        const n = normalize(face === 0 ? [0, b, H] : face === 1 ? [H, b, 0] : face === 2 ? [0, b, -H] : [-H, b, 0]);
        const course = fract((s * H) / 0.16) < 0.14;
        const capstone = s > 0.9;
        const bnd = shadeBand(n);
        dot([cx + local[0], s * H, cz + local[1]], 0.075, capstone ? GOLD[clampBand(bnd + 1)]! : course ? STONE[clampBand(bnd - 1)]! : STONE[clampBand(bnd)]!);
      }
    };
    pyramid(-2.2, -7.6, 3.4, 4.6);
    pyramid(4.0, -6.4, 1.9, 2.6);
    // the sun (or, in eclipse, the moon), low in the sky with a soft halo
    const sun: Vec3 = [-1.4, 7.5, -9.5];
    const sf = splats.length;
    for (let i = 0; i < 900; i++) {
      const u = rng.onSphere();
      dot([sun[0] + u[0] * 0.55, sun[1] + u[1] * 0.55, sun[2] + u[2] * 0.55], 0.08, u[1] > 0.4 ? FIRE[2]! : FIRE[1]!);
    }
    dot(sun, 1.0, FIRE[1]!, { opacity: 0.25 });
    tagFrom(sf, (s) => (s.scale[0] > 0.5 ? rig(SUN, 1) : undefined));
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

const A_NECK = toWorld(ANUBIS, NECK_L);
const S_NECK = toWorld(SET, NECK_L);
const A_EAR = (sd: number) => toWorld(ANUBIS, headGrow(EAR_BASE_L(sd)));
const S_TAIL_ROOT = toWorld(SET, TAIL_ROOT_L);

/**
 * The heart and the feather see-saw on the scales while Anubis watches them and flicks his ears;
 * Set glares across at him, his forked tail lashing and a whirl of sand at his feet; the braziers roar.
 */
export function poseAnubisSet(splats: readonly Splat[], t: number): Splat[] {
  const tilt = beamTilt(t);
  const dl = beamEnd(-1, tilt);
  const dr = beamEnd(1, tilt);
  const [l0, r0] = [beamEnd(-1, 0), beamEnd(1, 0)];
  const aTurn = 0.18 * Math.sin(t * 0.45) - 0.05;
  const aNod = 0.1 + 0.05 * Math.sin(t * 0.7);
  const sTurn = 0.16 * Math.sin(t * 0.38 + 2);
  const sTilt = 0.08 * Math.sin(t * 0.9);
  const aBlink = (t % 4.1) < 0.13;
  const sBlink = ((t + 1.7) % 5.3) < 0.13;
  const breathe = (k: number) => 0.012 * Math.sin(t * 1.5 + k);
  const flick = (sd: number) => 0.4 * Math.max(0, Math.sin(t * 2.3 + sd * 2.1)) ** 16;
  const plumb = 0.12 * Math.sin(t * 1.9) + tilt * 0.5;
  return splats.map((s) => {
    const r = s.rig;
    if (!r) return s;
    let p = s.position;
    switch (r.group) {
      case A_HEAD:
      case A_EYE:
      case A_EAR_L:
      case A_EAR_R: {
        if (r.group === A_EAR_L || r.group === A_EAR_R) {
          const sd = r.group === A_EAR_L ? -1 : 1;
          p = rotAxis(p, A_EAR(sd), 0, -flick(sd) * r.weight);
        }
        const w = r.group === A_HEAD ? r.weight : 1;
        p = rotAxis(p, A_NECK, 0, aNod * w);
        p = rotAxis(p, A_NECK, 1, aTurn * w);
        const scale = r.group === A_EYE && aBlink ? ([s.scale[0], s.scale[1] * 0.1, s.scale[2]] as const) : s.scale;
        return { ...s, position: p, scale };
      }
      case S_HEAD:
      case S_EYE:
      case S_GLOW: {
        const w = r.group === S_HEAD ? r.weight : 1;
        p = rotAxis(p, S_NECK, 2, sTilt * w);
        p = rotAxis(p, S_NECK, 1, sTurn * w);
        if (r.group === S_GLOW) {
          const f = 1 + 0.35 * Math.sin(t * 3.1) ** 2;
          return { ...s, position: p, scale: [s.scale[0] * f, s.scale[1] * f, s.scale[2] * f], opacity: sBlink ? 0 : s.opacity };
        }
        const scale = r.group === S_EYE && sBlink ? ([s.scale[0], s.scale[1] * 0.1, s.scale[2]] as const) : s.scale;
        return { ...s, position: p, scale };
      }
      case A_CHEST:
      case S_CHEST: {
        const b = breathe(r.group === A_CHEST ? 0 : 2);
        return { ...s, position: [p[0], p[1] + b, p[2]] };
      }
      case S_TAIL: {
        p = rotAxis(p, S_TAIL_ROOT, 1, 0.45 * Math.sin(t * 1.4) * r.weight);
        p = rotAxis(p, S_TAIL_ROOT, 0, 0.12 * Math.sin(t * 2.1 + 1) * r.weight);
        return { ...s, position: p };
      }
      case BEAM:
        return { ...s, position: rotAxis(p, FULCRUM, 2, tilt) };
      case PAN_L:
        return { ...s, position: [p[0] + dl[0] - l0[0], p[1] + dl[1] - l0[1], p[2]] };
      case PAN_R:
        return { ...s, position: [p[0] + dr[0] - r0[0], p[1] + dr[1] - r0[1], p[2]] };
      case PLUMB:
        return { ...s, position: rotAxis(p, [FULCRUM[0], FULCRUM[1] - 0.05, FULCRUM[2] + 0.08], 2, plumb * Math.min(1, r.weight * 3)) };
      case FLAME: {
        const k = r.weight;
        const h = Math.max(0, p[1] - FLAME_BASE);
        const f = 1 + 0.25 * Math.sin(t * 13 + k * 40) + 0.15 * Math.sin(t * 29 + k * 17);
        return { ...s, position: [p[0] + Math.sin(t * 5 + k * 9 + h * 4) * 0.05 * h, FLAME_BASE + h * (0.85 + 0.25 * Math.sin(t * 7 + k * 20)), p[2] + Math.cos(t * 4 + k * 11) * 0.04 * h], scale: [s.scale[0] * f, s.scale[1] * f, s.scale[2] * f] };
      }
      case EMBER: {
        const f = fract(t * 0.35 + r.weight);
        const a = r.weight * 40 + f * 5;
        return { ...s, position: [p[0] + Math.sin(a) * 0.25 * f, p[1] + 0.3 + f * 2.0, p[2] + Math.cos(a) * 0.25 * f], opacity: Math.min(1, (1 - f) * 2.5) };
      }
      case SAND: {
        const ph = r.weight;
        const f = fract(t * 0.12 + ph);
        const a = ph * 60 + t * 2.6 + f * 9;
        const rad = 0.55 + f * 0.75 + 0.08 * Math.sin(ph * 90);
        return { ...s, position: [p[0] + Math.cos(a) * rad, F + 0.05 + f * 2.4, p[2] + Math.sin(a) * rad * 0.8], opacity: 0.85 * Math.min(1, f * 6, (1 - f) * 3) };
      }
      case SUN: {
        const f = 1 + 0.08 * Math.sin(t * 0.8);
        return { ...s, scale: [s.scale[0] * f, s.scale[1] * f, s.scale[2] * f] };
      }
      default:
        return s;
    }
  });
}
