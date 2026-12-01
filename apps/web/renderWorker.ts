/// <reference lib="webworker" />
import { buildScene, type Scene } from "@application/buildScene";
import { renderScene } from "@application/renderScene";
import { creatureById } from "@domain/creatures";

/** One strip of rows of one frame of one scene, from one viewpoint. */
export interface BandRequest {
  readonly frame: number;
  readonly id: string;
  readonly seed: number;
  readonly size: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly zoom: number;
  readonly t: number;
  readonly rows: readonly [number, number];
}

export interface BandReply {
  readonly frame: number;
  readonly rows: readonly [number, number];
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  readonly splats: number;
  /** How long the strip took, so the page can size next frame's strips to even out the work. */
  readonly ms: number;
}

// Rendering lives off the main thread. Each frame, every worker in the pool gets one strip of rows: it poses
// the scene, projects and sorts only the splats that reach its strip, then rasterises it.
let scene: Scene | undefined;
self.onmessage = (e: MessageEvent<BandRequest>) => {
  const started = performance.now();
  const r = e.data;
  if (!scene || scene.creature.id !== r.id || scene.seed !== r.seed) scene = buildScene(creatureById(r.id), r.seed);
  const band = renderScene(scene, { size: r.size, yaw: r.yaw, pitch: r.pitch, zoom: r.zoom, t: r.t, rows: r.rows });
  const data = band.data as Uint8ClampedArray<ArrayBuffer>;
  const reply: BandReply = { frame: r.frame, rows: r.rows, data, splats: scene.splats.length, ms: performance.now() - started };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, [data.buffer]);
};
