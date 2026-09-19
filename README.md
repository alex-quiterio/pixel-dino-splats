<div align="center">

<img src="assets/logo.png" width="160" alt="impossible triangle logo" />

# 🦖🦑🦌🐈 pixel splat zoo

**Creatures made of thousands of 3D gaussian splats, rasterised in software at pixel-art resolution.**

No WebGL. No runtime dependencies. Just soft blobs of light, squeezed into a handful of crunchy colours.

### T-Rex (scary, jaw roars)
![moss t-rex turntable](assets/trex-moss.png)

### Squid in the rain
![coral squid turntable](assets/squid-coral.png)

### Mushroom stag
![ember stag turntable](assets/stag-ember.png)

### Ginger & black cats
![ginger and black cats turntable](assets/cats-ginger-black.png)

### Elephant
![savanna elephant turntable](assets/elephant-savanna.png)

### Impossible triangle (the logo; only closes from one angle, spin it to break it)
![classic penrose triangle](assets/logo.png)

### Tree of life torus (orbs circle the ring)
![emerald torus turntable](assets/torus-emerald.png)

### Möbius strip (an ant walks its one and only side)
![copper mobius turntable](assets/mobius-copper.png)

### Eagle & crow (pale-fringed feathers, glaring brow and hooked beak vs. a glossy purple-blue crow; the crow caws, the eagle ignores it)
![bald eagle and crow turntable](assets/eagle-bald.png)

### Stegosaurus
![fern stegosaurus turntable](assets/stegosaurus-fern.png)

### Velociraptor
![steppe velociraptor turntable](assets/velociraptor-steppe.png)

### Haunted graveyard
![wraith haunted graveyard turntable](assets/halloween-wraith.png)

### Nine-tailed kitsune (a golden fox spirit before a torii gate: nine tails rippling in waves, foxfire hitodama circling, its star pearl, stone lanterns, raked gravel, falling cherry petals)
![kyubi kitsune turntable](assets/kitsune-kyubi.png)

### Anubis & Set (the weighing of the heart: Anubis steadies the scales of Ma'at as the heart see-saws against the feather of truth, Set glares across with his was-sceptre in a whirl of desert sand, beneath painted lotus columns, a winged sun and the pyramids)
![duat anubis & set turntable](assets/anubis-duat.png)

### Zeus & Hades (a floating island split down a glowing seam: on the marble half Zeus winds back a crackling thunderbolt and the storm answers with lightning, his eagle flaring its wings on a broken Doric column; on the basalt half Hades broods on a skull-crested throne with bident and pomegranate, three-headed Cerberus snarling at his feet, souls rising, the Styx pouring off the edge past Charon's skiff)
![olympus zeus & hades turntable](assets/zeus-olympus.png)

### Witch's Hollow (cast shadows: the fire throws the witch's shadow across her cottage, the moon throws the cottage's across the clearing)
![hollow witch's hollow turntable](assets/witch-hollow.png)

### Willow Pond (the engine showcase: ~160k splats on a floating meadow island. 50k grass blades sway in rolling gusts, a weeping willow hangs 20k leaf strokes and throws a dappled shadow, and a grey heron laid feather by feather out of oriented strokes stands in a pond that reflects it, then lunges at a fish)
![spring willow pond turntable](assets/willow-spring.png)

<sub>more colourways in <a href="assets">assets/</a>: T-Rex (moss, lagoon, grape, ember), squid (coral, violet, kelp), stag (ember, frost, toxic), cats (ginger-black, ginger-grey, butter-black), elephant (savanna, rose, twilight), stegosaurus (fern, dusk, sand), velociraptor (steppe, forest, ash), haunted graveyard (wraith, ectoplasm, bloodmoon), eagle & crow (bald, golden, slate), witch's hollow (hollow, nightshade, frostbite), kitsune (kyubi, inari, yako), willow pond (spring, autumn, moonlit), anubis & set (duat, khamsin, eclipse), zeus & hades (olympus, titanomachy, asphodel)</sub>

</div>

---

**🎮 [Live demo →](https://alex-quiterio.github.io/pixel-dino-splats/)** (drag to rotate and tilt, scroll or slide to zoom, arrow keys work too)

## 🎯 Purpose

This project is a playground for learning and showing off **3D gaussian splatting from first principles**. Instead of a GPU pipeline or a trained scene, every creature is *hand-sculpted in code* out of a few thousand soft 3D blobs, then rasterised by a small software renderer with no dependencies. It exists to:

- **Demystify splatting**: the whole pipeline (grow, project, blend, quantise) is a few readable files you can step through.
- **Make it charming**: crushing the result to a handful of palette colours turns a research technique into pixel art, which keeps the focus on shape and motion.
- **Be a sandbox for new creatures**: each animal is one file (`build` + `pose` + camera), so adding one is an afternoon of fun, not a framework.
- **Stay portable**: results export as sprite sheets and standard `.ply` splat files you can open in any 3DGS viewer.

It is also a bestiary with opinions. Each creature has something to say:

| Creature | Quote |
| --- | --- |


## ✨ Features

- **Real gaussian splatting**: every splat is a 3D gaussian with position, scale, colour and opacity, projected to a 2D conic and alpha-blended back to front.
- **True pixel art**: output pixels only ever use palette colours, alpha is hard-thresholded, and the silhouette gets a 1px outline. A test enforces it.
- **Alive**: the T-Rex snarls with a glowing eye and roars; the squid waves its arms in a rainy puddle; the stag sheds drifting spores past pulsing glow-orbs; the cats swish their tails, twitch their ears and blink; the elephant sways its trunk and flaps its ears; the stegosaurus grazes and swings its spiked tail; the velociraptor jerks its head between glances and taps its sickle claw; the eagle turns its head away, flares its wings and screeches while the crow caws, bobs and flicks its wings; in the haunted graveyard a hooded wraith looms and reaches, spirits wail up out of their graves, bony hands claw at the dirt, skulls circle, the gibbet cage creaks and the fog rolls; in the witch's hollow she stirs a bubbling cauldron with a ladle on a two-bone arm, cackles, crackles a spell in her raised hand, the black cat swishes its tail, witch bottles swing from the tree, smoke curls from the chimney and bats wheel past the moon. All motion is a pure `pose(splats, t)` function.
- **Cast shadows**: a tiny shadow-map module rasterises the splats themselves from the light's point of view: an orthographic depth grid for the moon (baked once) and an equirectangular one for the campfire (rebuilt every frame, so moving shadows move). Receiver surfaces pick from a `[shadow, moonlit, firelit, fire-hot]` ramp, so the result stays true pixel art.
- **Oriented splats**: a splat can carry a rotation, so `stroke(a, b, width, colour)` in the sculptor draws a feather barb, petal or blade of grass with one gaussian instead of a chain of dots. The `.ply` export keeps the rotation.
- **Detailed**: tiger stripes, scale speckle, brow ridges, teeth, claws and slit-pupil eyes.
- **Colourways** picked by seed, per creature (see above).
- **Interactive web viewer** (GitHub Pages): pick a creature from the sidebar (it tucks away once you choose, and the render grows to fill the window; ☰ brings it back), drag to rotate and tilt, scroll/slider zoom, arrow keys, reset view, toggle spin, reroll colourways, switch resolution from 48 to 2048 px (512 by default, never more than the screen can actually show, with a live ms-per-frame readout). Rendering runs in a pool of Web Workers that each pose, project, sort and draw only their own strip of the frame, balanced from frame to frame, so scenes of hundreds of thousands of splats stay smooth.
- **Exports**: turntable sprite-sheet PNG, plus a standard 3D Gaussian Splatting `.ply` you can open in any splat viewer for the non-pixel version.
- **Deterministic**: same seed, same dino, every time.

## 🚀 Quick start

```sh
bun install
bun run web:start                  # http://localhost:3000 (PORT=... to change)
bun run cli:export -- --creature squid --seed 1   # sprite sheet + .ply -> out/
bun run web:build                  # static site -> dist/
```

CLI options: `--creature` (`trex` | `squid` | `stag` | `cats` | `elephant` | `stegosaurus` | `dragon` | `velociraptor` | `halloween` | `penrose` | `torus` | `mobius` | `eagle` | `witch` | `kitsune` | `willow` | `anubis` | `zeus`), `--seed`, `--size` (px per frame, default 96), `--frames` (default 8), `--scale` (PNG upscale, default 4), `--out`.

Checks: `bun test` · `bun run lint` · `bun run typecheck`

## 🧪 How it works

| Step | What happens |
| --- | --- |
| **1. Grow** | Ellipsoid shells (and chains of small spheres for arms and tentacles) are sampled into seeded gaussians, cel-shaded into 4 bands per colour ramp. |
| **2. Project** | Orthographic camera. Each 3D covariance `(R·Q)·diag(s²)·(R·Q)ᵀ` becomes a 2D conic (`Q` is the splat's own rotation, so a splat can be a thin stroke pointing any way), with a small low-pass so sub-pixel splats don't vanish. Results go into flat typed arrays (no per-splat objects); splats outside the frame, or outside the strip a worker is drawing, are dropped. |
| **3. Splat** | Radix-sort by depth, bin the splats into 16×16 tiles (like GPU splatters), then finish one tile at a time in small cache-hot buffers, front to back, walking only the pixels inside each ellipse and stopping a row or a tile the moment it is opaque. |
| **4. Pixelate** | Snap each pixel to the nearest palette colour (memoised in a typed hash table), threshold alpha at 0.5, add the outline. |
| **5. Share out** | A pool of workers each takes one horizontal strip per frame. Strips are resized every frame from how long each worker took on the last one, so the busy middle gets thin strips and the empty sky fat ones. |

## 🗂 Layout

```
src/domain          splats, palettes, creatures (trex, squid, stag, cats, elephant, stegosaurus, dragon, velociraptor, halloween, penrose, torus, mobius, eagle, witch, kitsune, willow, anubis & set, zeus & hades) + sculpting helper, shadow maps, projection math (pure)
src/application     scene building, pixel renderer, turntable use cases
src/infrastructure  PNG + PLY encoders
apps/cli            sprite-sheet / PLY export
apps/web            viewer (CSS split into styles/)
tests/
```

Built with TypeScript on Bun. ESLint enforces the dependency direction `domain ← application ← infrastructure ← apps` and alias imports (`@domain/...`).

## 🐾 What's next

Each animal is a `Creature` (build + pose + camera framing), so adding one is a single file. so the plan is a whole pixel bestiary. See **[ANIMALS.md](ANIMALS.md)** for the wishlist.

## License

MIT
