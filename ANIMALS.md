# 🐾 Future animals

> **Purpose:** a hand-sculpted bestiary of gaussian-splat creatures that doubles as a readable, dependency-free tour of how 3D gaussian splatting works. This file is the wishlist; see the README for the pitch. Every creature also gets a funny one-liner (`quote` on its `Creature`).

The T-Rex and the squid proved the recipe: ellipsoid shells → seeded gaussians → cel-shaded palette ramps → pixel snap. Next up, roughly in order of how much new machinery each one needs.

## Done (each one ships with a quote)
- [x] **T-Rex**
- [x] **Giant squid in the rain** (rig groups for arms, fins and falling rain)
- [x] **Mushroom stag** (bark grain, antler mushrooms, drifting spores, glow-orbs)
- [x] **Ginger & black cats** (two creatures in one scene, tail swish, blink)
- [x] **Elephant** (swaying trunk, flapping ears, tusks, dusty savanna)
- [x] **Stegosaurus** (back plates, spiked tail swing, grazing head dip)
- [x] **Velociraptor** (fully feathered with natural barring, folded wing-arms, frond tail, lipped snout, sickle claw tap, blink, nest of eggs)
- [x] **Haunted graveyard** (hooded wraith with bone hands, wailing spirits rising from graves, clawing hands, open crypt spilling ghost-light, gibbet cage, red-eyed ravens, circling skulls, rotting jack-o'-lanterns, fog)
- [x] **Impossible triangle** (Penrose beams that only close from one camera angle; also the app logo)
- [x] **Möbius strip** (one-sided twisted band, with an ant that laps it and ends up "upside down")
- [x] **Eagle & crow** (shingled pale-fringed feathers with shafts, eyes with rim, iris and catchlight under a jutting brow, cere, gape line and overhanging hook; glossy purple-blue crow with nasal bristles and throat hackles; curved talons; hooked beak vs. stout bristled one, fanned primaries and tails, wing flare, head turn, cawing, drifting feathers, perched on a weathered snag)
- [x] **Nine-tailed kitsune** (fox spirit on a stone dais before a vermilion torii with shimenawa rope and paper shide; nine fur tails rippling in waves; almond eyes, crimson markings, whiskers, braided collar and bell; hitodama foxfire with trailing tails; hoshi-no-tama star pearl; stone lanterns; raked gravel; cherry tree shedding petals)
- [x] **Anubis & Set** (two gods across the scales of Ma'at: black jackal-headed Anubis with gold-lined ears reaching to steady the heart's pan, red Set with his curved snout, squared ears and forked tail, holding a was-sceptre topped with his own beast; striped tripartite wigs, beaded usekh collars, kohl-tailed eyes, pleated shendyt kilts with banded aprons, armlets and sandals; heart vs. feather see-sawing, plumb bob swinging; a khamsin whirl of sand at Set's feet; papyrus columns carved with hieroglyphs, a lintel with cavetto cornice and winged sun disc, bronze braziers with embers, two pyramids with gold capstones)
- [x] **Zeus & Hades** (a floating island split into Olympian marble with a Greek-key border and underworld basalt with glowing hex cracks; Zeus with sculpted curls, a flowing beard, golden olive wreath and a draped himation, winding back a keraunos that calls lightning down from a billowing storm; Hades enthroned on basalt and gold with an iron crown, burning eyes, bident and a split pomegranate; three-headed Cerberus with spiked collars, snapping jaws and a serpent tail; an eagle on a broken Doric column under a ruined pediment; basalt spires, asphodel, wailing souls, hellfire braziers, the Styx pouring off the edge past Charon's skiff, clouds and dripping fire beneath)
- [x] **Witch's Hollow** (crooked half-timbered cottage with sagging thatch, a witch stirring a cauldron over a real fire, firelight and moonlight with cast shadows, black cat, spellbook, jar of eyes, witch bottles, toadstool ring, bats)
- [x] **Tree of life torus** (standing stone ring, roots and branches grafted into it, orbs circling the rim)

## Same skeleton, new silhouettes (easy)
- [ ] **Triceratops**: frill and three horns; wide, low, four legs.
- [ ] **Brontosaurus**: very long neck and tail; a test for the tail-swish pose.
- [ ] **Capybara**: round, calm, supportive of other animals sitting on it.
- [ ] **Cat poses**: loaf, stretch, pounce (the sitting pair is done).
- [ ] **Frog**: squat body, big eyes; cheap and cute.

## New body plans (medium)
- [ ] **Axolotl**: feathery external gills (thin, elongated splats).
- [ ] **Octopus**: the squid's arm rig, minus the mantle; add suckers and colour-shifting skin.
- [ ] **Turtle**: domed shell with a hex-pattern colour rule.
- [ ] **Penguin**: tuxedo palette, waddle animation.
- [ ] **Fox**: tail as big as the body; two-tone fur ramps.
- [ ] **Whale**: huge, slow, with splat-spray from the blowhole.

## Needs new tricks (hard)
- [ ] **Bird in flight**: wing flap animation with motion-smear splats.
- [ ] **Butterfly**: flat translucent wings; needs rotated (non-axis-aligned) gaussians.
- [ ] **Jellyfish**: glow and see-through bell; needs additive blending in the renderer.
- [ ] **Dragon**: wings, fire breath as a splat particle system.
- [ ] **Seahorse**: curled tail spiral along a curve.
- [ ] **Peacock**: fan of eye-spot feathers, procedural patterning.

## Wild cards
- [ ] **Trilobite**: segmented, ancient, very pixel-art friendly.
- [ ] **Mammoth**: shaggy fur with long tusks.
- [ ] **Tardigrade**: a "water bear" in macro scale.
- [ ] **Dodo**: because it deserves a comeback.

## Engine upgrades the zoo will need
- Rotated gaussians (full quaternion rotation in the 3DGS export too).
- Additive/emissive blend mode for glow.
- Multi-creature scenes and a ground shadow (cast shadows done: see `src/domain/shadow.ts`, used by the Witch's Hollow).
- GIF / sprite-sheet animation export.
