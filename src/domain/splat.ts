import type { Rgb } from "@domain/palette";
import type { Vec3 } from "@domain/vec3";

export type Quat = readonly [number, number, number, number];

/** One axis-aligned 3D gaussian: a soft coloured blob in space. */
export interface Splat {
  readonly position: Vec3;
  /** Standard deviation along each of the splat's own axes (world axes unless rotated). */
  readonly scale: Vec3;
  /**
   * Optional orientation as a unit quaternion [w, x, y, z]. Turns the blob into a stroke that can point any
   * way: one long thin splat draws a feather, petal or blade of grass that would otherwise take a chain of dots.
   */
  readonly rotation?: Quat;
  readonly color: Rgb;
  readonly opacity: number;
  /** Optional skinning-lite: which limb/element this splat belongs to and how far along it (0..1). */
  readonly rig?: { readonly group: number; readonly weight: number };
}

/** The rotation that turns the x axis to point along `dir`, then rolls `roll` radians about it. */
export function quatAlong(dir: Vec3, roll = 0): Quat {
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const [dx, dy, dz] = [dir[0] / len, dir[1] / len, dir[2] / len];
  // shortest arc from +x to dir
  let [w, x, y, z] = [1 + dx, 0, -dz, dy];
  if (w < 1e-6) [w, x, y, z] = [0, 0, 0, 1]; // dir is -x: half-turn about z
  const n = Math.hypot(w, x, y, z);
  [w, x, y, z] = [w / n, x / n, y / n, z / n];
  if (roll === 0) return [w, x, y, z];
  // then roll about the local x axis: q * (cos r/2, sin r/2, 0, 0)
  const [c, s] = [Math.cos(roll / 2), Math.sin(roll / 2)];
  return [w * c - x * s, w * s + x * c, y * c + z * s, z * c - y * s];
}

/** Rotation matrix rows of a unit quaternion. */
export function quatMatrix(q: Quat): readonly [Vec3, Vec3, Vec3] {
  const [w, x, y, z] = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}
