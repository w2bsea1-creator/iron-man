# IRON STRIKE

A first-person repulsor defense on the roof of an AEGIS tower. Hold the pad
against waves of drones, thin them out with hitscan bolts and a charged blast,
and bring down the warden every fifth wave.

Everything is generated at runtime — meshes, textures, shaders and audio — so
there is nothing to download and the production build is one portable HTML
file.

## Run it

From this folder (the dependencies come from the repository root's
`node_modules`, which `npm ci` at the root already provides):

```sh
node build.mjs      # or npm run build
node serve.mjs      # or npm start — http://0.0.0.0:4175/
```

`dist/index.html` also opens directly from disk, offline.

To use it as its own project, copy this folder somewhere and run
`npm install && npm run build` — `three` and `esbuild` are the only deps.

## Controls

| Input | Action |
|---|---|
| **W A S D** / arrows | Move |
| **Shift** | Sprint |
| **Space** | Jump (crates are climbable) |
| **Mouse** | Aim (pointer lock; falls back to plain mouse deltas if an embed blocks it) |
| **LMB** | Repulsor bolt — holds fire, builds heat |
| **RMB** | Hold to charge a splash blast, release to fire |
| **M** / **Esc** | Mute / pause |

On phones and tablets the game switches to a stick, drag-to-look, and fire,
blast and jump buttons.

## The fight

- **Waves** ramp in count, health, speed and fire rate; every fifth wave sends
  the **warden**, a carrier with two glowing weak points. Hull hits are reduced
  to 12% damage, so aim for the orbs.
- **Core heat** replaces ammo: a burst lasts about three seconds, then the core
  vents and the trigger is dead until it cools. The palm glow is your gauge.
- **Shield** absorbs damage and regenerates after 3.6 s out of fire.
  **Integrity** only comes back on a wave clear.
- **Score** is per kill times a combo multiplier that climbs on quick kills,
  caps at ×8, and resets when you take a hit.
- Enemies only fire with line of sight, and they lead their shots — keep cover
  between you and the drones.

## Layout

| File | Role |
|---|---|
| `src/sim.js` | The whole fight: player movement, cover collision, waves, enemy AI, hitscan, splash, heat, score. No DOM, no WebGL. |
| `src/layout.js` | Arena blueprint shared by collision and geometry, so what you see is what you can hide behind. |
| `src/world.js` | Rooftop, cover, arc reactor, energy fence, instanced skyline, sky shader, lighting rig, shadows. |
| `src/post.js` | HDR scene target → bright pass → three blurred mips → composite with ACES, bloom, vignette, grain, damage grade. |
| `src/enemies.js` | Mirrors the sim onto instanced hulls, rings, fins, eyes, health bars and plasma bolts; the warden is a small group. |
| `src/effects.js` | Pooled sparks, debris, shock rings, tracers and explosion shells — one instanced draw each. |
| `src/weapon.js` | The gauntlet viewmodel: recoil spring, walk bob, heat colour, charge orb, muzzle flash. |
| `src/hud.js` | DOM overlay: bars, counters, hit markers, kill feed, boss bar, end screens. |
| `src/audio.js` | WebAudio synth: shots, blasts, hits, waves, ambience, with a generated reverb tail. |
| `src/main.js` | Boot, input (pointer lock, keyboard, touch), camera and the frame loop. |
| `build.mjs` | esbuild bundle, inlined fonts and CSS, one `dist/index.html`. |
| `test.mjs` | Data and simulation tests including a two-minute bot run. |
| `smoke.mjs` | Boots the real game against a fake DOM and stub WebGL2 to catch wiring errors. |

## Rendering notes

- The scene renders **linear into a half-float target** with renderer tone
  mapping off. ACES, exposure and the grade all happen once, in the composite.
  Emissive values above 1 (neon, eyes, plasma) drive the bloom.
- Bloom is a soft-knee bright pass plus three blur mips at 1/2, 1/4 and 1/8
  resolution, so the glow is wide without a fat kernel.
- Instancing carries the load: skyline, deck strips, drone parts, health bars,
  bolts, sparks and debris are each a single draw call.
- Fog is `FogExp2` for lit materials and matched by hand in the skyline shader,
  so the city recedes consistently.
- One shadow-casting directional light keeps the roof readable; the rest of the
  lighting is emissive and additive.

## Tests

```sh
npm test            # data + simulation, then the headless smoke run
npm run test:sim    # simulation only, fast
npm run test:smoke  # boots main.js against the fake browser
```

The simulation tests play the game without a renderer: ray maths, wave scaling,
overheat behaviour, splash damage, warden weak points, and a scripted bot that
runs for two minutes and is checked for finite positions, staying on the roof,
never clipping into cover, and actually killing things.

The smoke run is the closest thing to a browser here: three.js walks its whole
render path against a stub context, the HUD writes into mock elements and the
frame loop is stepped by hand. It proves the wiring boots, deploys, moves, aims,
kills, updates the score, pauses and resumes. It **cannot** see pixels — colours,
shader output and pacing still need a human on real hardware.

`?seed=123` in the URL replays the same wave composition, which is handy when
chasing a bug.

## Make it yours

- `WEAPON` and `KINDS` in `src/sim.js` hold every damage, heat, speed and
  fire-rate number. `waveSpec()` controls the curve.
- `COVER` in `src/layout.js` moves the arena furniture; collision follows.
- `src/post.js` exports the bloom threshold, strength and exposure options;
  `Post` is constructed in `src/main.js`.
- Colours live in `style.css` custom properties and in the `hdr()` calls in
  `src/world.js`.

## Credits

**AEGIS** by [Mnilax](https://x.com/mnilax) — https://github.com/Mnilax/aegis —
is the inspiration and the home of this example. This game shares no AEGIS
meshes or code; it is built on [Three.js](https://threejs.org) (MIT, notice kept
in the bundle) with the Oxanium and Barlow Condensed typefaces (SIL Open Font
License) inlined from `@fontsource`.
