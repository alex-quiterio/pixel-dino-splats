import type { Creature } from "@domain/creature";
import { CREATURES } from "@domain/creatures";
import type { FrameReply, FrameRequest } from "./renderWorker";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("view");
const ctx = canvas.getContext("2d")!;
const frameEl = $("frame");

let creature = CREATURES[0]!;
let seed = 0;
let size = Number($<HTMLSelectElement>("res").value); // 512 by default, up to 1024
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
function showPixels(data: Uint8ClampedArray) {
  let lit = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) lit++;
  const text = `${size}×${size} = ${(size * size).toLocaleString()} px (${lit.toLocaleString()} lit)`;
  if (text !== lastPixelText) {
    $("pixels").textContent = text;
    lastPixelText = text;
  }
}

// The worker renders; the page only asks for the next frame once the last one has landed.
const worker = new Worker("./renderWorker.js", { type: "module" });
let inFlight = false;
worker.onmessage = (e: MessageEvent<FrameReply>) => {
  inFlight = false;
  const { data, size: s, splats, ms } = e.data;
  if (canvas.width !== s) {
    canvas.width = s; // resizing reallocates and clears the canvas, so only do it when the size changes
    canvas.height = s;
  }
  ctx.putImageData(new ImageData(data, s, s), 0, 0);
  showPixels(data);
  $("count").textContent = String(splats);
  smoothMs = smoothMs * 0.9 + ms * 0.1;
  const now = performance.now();
  if (Math.round(now / 500) !== lastMsTick) {
    lastMsTick = Math.round(now / 500);
    $("ms").textContent = `${Math.round(smoothMs)} ms/frame`;
  }
};

let prev = performance.now();
function tick(now: number) {
  if (spinning && !dragging) yaw += ((now - prev) / 1000) * 0.3;
  prev = now;
  if (!inFlight) {
    inFlight = true;
    const req: FrameRequest = { id: creature.id, seed, size, yaw, pitch, zoom, t: now / 1000 };
    worker.postMessage(req);
  }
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
