import type { Creature } from "@domain/creature";
import { CREATURES } from "@domain/creatures";
import type { BandReply, BandRequest } from "./renderWorker";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("view");
const ctx = canvas.getContext("2d")!;
const frameEl = $("frame");

let creature = CREATURES[0]!;
let seed = 0;
let size = Number($<HTMLSelectElement>("res").value); // the resolution picked in the menu (512 by default, up to 2048)

/**
 * Never render more pixels than the screen can show: the square's on-screen width times the device pixel
 * ratio. Picking 2048 on a square shown 620px wide on a 2x display renders 1240, which looks the same.
 */
let cssWidth = 0;
new ResizeObserver(([entry]) => {
  cssWidth = entry?.contentRect.width ?? cssWidth;
}).observe(canvas);
const screenCap = () => (cssWidth > 0 ? Math.max(48, Math.round(cssWidth * (window.devicePixelRatio || 1))) : Infinity);
const renderSize = () => Math.min(size, screenCap());
let yaw = 0.35;
let pitch = creature.view.pitch;
let zoom = 1;
let spinning = true;
let dragging = false;
let lastX = 0;
let lastY = 0;

/** Same rule as buildScene, so the page can name the colourway without building the scene itself. */
const paletteName = () => creature.palettes[Math.abs(seed) % creature.palettes.length]!.name;

function labels() {
  $("name").textContent = `colorway: ${paletteName()}`;
  $("quote").textContent = `“${creature.quote}”`;
  $("title").textContent = `pixel ${creature.name.toLowerCase()} splats`;
  frameEl.dataset.creature = creature.id;
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-creature]")) {
    if (b.id !== "frame") b.setAttribute("aria-pressed", String(b.dataset.creature === creature.id));
  }
}

let lastPixelText = "";
let smoothMs = 0;
let lastMsTick = -1;
function showPixels(data: Uint8ClampedArray, s: number) {
  let lit = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) lit++;
  const capped = s < size ? ` (capped from ${size}: your screen shows ${s})` : "";
  const text = `${s}×${s} = ${(s * s).toLocaleString()} px${capped} (${lit.toLocaleString()} lit)`;
  if (text !== lastPixelText) {
    $("pixels").textContent = text;
    lastPixelText = text;
  }
}

// A small pool of workers renders each frame in horizontal bands, in parallel. Idle workers pull the next
// band off a queue (the busy middle of the picture doesn't hold everyone up), and the page only asks for
// the next frame once every band of the last one has landed.
const WORKERS = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
/** Set by the build to the worker's content-hashed file name. */
declare const RENDER_WORKER_URL: string;
const workers = Array.from({ length: WORKERS }, () => new Worker(RENDER_WORKER_URL, { type: "module" }));
let frameNo = 0;
let job: { frame: number; size: number; queue: BandRequest[]; pending: number; pixels: Uint8ClampedArray<ArrayBuffer>; started: number } | undefined;

function startFrame(now: number) {
  const s = renderSize();
  // Small frames aren't worth splitting; big ones get a few bands per worker so the load evens out.
  const bands = s < 192 ? 1 : Math.min(WORKERS * 3, Math.ceil(s / 32));
  const base: Omit<BandRequest, "rows"> = { frame: ++frameNo, id: creature.id, seed, size: s, yaw, pitch, zoom, t: now / 1000 };
  const queue: BandRequest[] = [];
  for (let k = 0; k < bands; k++) queue.push({ ...base, rows: [Math.round((k * s) / bands), Math.round(((k + 1) * s) / bands)] });
  job = { frame: base.frame, size: s, queue, pending: bands, pixels: new Uint8ClampedArray(s * s * 4), started: performance.now() };
  for (const w of workers) {
    const next = job.queue.shift();
    if (next) w.postMessage(next);
  }
}

function finishFrame(j: NonNullable<typeof job>, splats: number) {
  if (canvas.width !== j.size) {
    canvas.width = j.size; // resizing reallocates and clears the canvas, so only do it when the size changes
    canvas.height = j.size;
  }
  ctx.putImageData(new ImageData(j.pixels, j.size, j.size), 0, 0);
  showPixels(j.pixels, j.size);
  $("count").textContent = String(splats);
  smoothMs = smoothMs * 0.8 + (performance.now() - j.started) * 0.2;
  const now = performance.now();
  if (Math.round(now / 500) !== lastMsTick) {
    lastMsTick = Math.round(now / 500);
    $("ms").textContent = `${Math.round(smoothMs)} ms/frame · ${WORKERS} workers`;
  }
  job = undefined;
}

for (const w of workers) {
  w.onmessage = (e: MessageEvent<BandReply>) => {
    const r = e.data;
    if (!job || r.frame !== job.frame) return;
    job.pixels.set(r.data, r.rows[0] * job.size * 4);
    const next = job.queue.shift();
    if (next) w.postMessage(next);
    if (--job.pending === 0) finishFrame(job, r.splats);
  };
}

let prev = performance.now();
function tick(now: number) {
  if (spinning && !dragging) yaw += ((now - prev) / 1000) * 0.3;
  prev = now;
  if (!job) startFrame(now);
  requestAnimationFrame(tick);
}

const clampPitch = (p: number) => Math.min(1.3, Math.max(-0.3, p));
canvas.addEventListener("pointerdown", (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  yaw += (e.clientX - lastX) * 0.012;
  pitch = clampPitch(pitch + (e.clientY - lastY) * 0.01);
  lastX = e.clientX;
  lastY = e.clientY;
});
const stop = () => (dragging = false);
canvas.addEventListener("pointerup", stop);
canvas.addEventListener("pointercancel", stop);

$("spin").addEventListener("click", (e) => {
  spinning = !spinning;
  (e.currentTarget as HTMLElement).setAttribute("aria-pressed", String(spinning));
});
$("reroll").addEventListener("click", () => {
  seed++;
  labels();
});
$<HTMLSelectElement>("res").addEventListener("change", (e) => {
  size = Number((e.currentTarget as HTMLSelectElement).value);
});

const zoomInput = $<HTMLInputElement>("zoom");
const setZoom = (z: number) => {
  zoom = Math.min(2.2, Math.max(0.6, z));
  zoomInput.value = String(zoom);
};
zoomInput.addEventListener("input", () => setZoom(Number(zoomInput.value)));
canvas.addEventListener("wheel", (e) => { e.preventDefault(); setZoom(zoom - e.deltaY * 0.001); }, { passive: false });
const resetView = () => { yaw = 0.35; pitch = creature.view.pitch; setZoom(1); };
$("reset").addEventListener("click", resetView);
window.addEventListener("keydown", (e) => {
  const step = 0.12;
  if (e.key === "ArrowLeft") yaw -= step;
  else if (e.key === "ArrowRight") yaw += step;
  else if (e.key === "ArrowUp") pitch = clampPitch(pitch + step);
  else if (e.key === "ArrowDown") pitch = clampPitch(pitch - step);
  else if (e.key === "+" || e.key === "=") setZoom(zoom + 0.1);
  else if (e.key === "-") setZoom(zoom - 0.1);
});

const app = $("app");
const picker = $("picker");
const openButton = $<HTMLButtonElement>("open-sidebar");
const byName = [...CREATURES].sort((a, b) => a.name.localeCompare(b.name));
const categories = [...new Set(byName.map((c) => c.category))].sort();

/** The creature list sits on the left; once you pick one it tucks away and the render takes the whole window. */
function setSidebar(open: boolean) {
  app.dataset.sidebar = open ? "open" : "closed";
  openButton.setAttribute("aria-expanded", String(open));
}
openButton.addEventListener("click", () => setSidebar(true));
$("close-sidebar").addEventListener("click", () => setSidebar(false));
$("scrim").addEventListener("click", () => setSidebar(false));
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") setSidebar(false);
});

function choose(c: Creature) {
  creature = c;
  seed = 0;
  resetView();
  setSidebar(false);
  labels();
}

for (const cat of categories) {
  const section = document.createElement("section");
  const head = document.createElement("h2");
  head.className = "group-title";
  head.textContent = cat;
  const buttons = byName
    .filter((c) => c.category === cat)
    .map((c) => {
      const b = document.createElement("button");
      b.textContent = c.name;
      b.dataset.creature = c.id;
      b.addEventListener("click", () => choose(c));
      return b;
    });
  section.append(head, ...buttons);
  picker.append(section);
}

setSidebar(true);
labels();
requestAnimationFrame(tick);
