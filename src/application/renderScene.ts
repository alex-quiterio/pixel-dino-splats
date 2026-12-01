import type { Scene } from "@application/buildScene";
import { prepareFrame, rasterRows, type PixelFrame, type PreparedFrame } from "@application/renderPixelFrame";

export interface View {
  readonly size: number;
  readonly yaw: number;
  readonly pitch?: number;
  readonly zoom?: number;
  readonly t: number;
  /** Render only rows [from, to): lets several workers share one frame. */
  readonly rows?: readonly [number, number];
}

/** Pose the scene at time t and project it through the creature's own camera framing, ready to rasterise (only `rows`, if given). */
export function prepareScene(scene: Scene, v: View): PreparedFrame {
  const { target, span, pitch } = scene.creature.view;
  return prepareFrame(scene.creature.pose(scene.splats, v.t), scene.palette, {
    width: v.size,
    height: v.size,
    yaw: v.yaw,
    pitch: v.pitch ?? pitch,
    zoom: v.zoom,
    target,
    span,
    rows: v.rows,
  });
}

/** One animated frame of a scene (or a band of rows of it), using the creature's own camera framing. */
export function renderScene(scene: Scene, v: View): PixelFrame {
  return rasterRows(prepareScene(scene, v), v.rows);
}
