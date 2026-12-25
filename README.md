# IRON MAN: STEEL SKIES

### SEA PRESENTS

A browser flight game in powered armor. Pick a suit in the hangar, launch from the
SEA Tower runway, thread the golden rings over a living coastal city, fight rogue
drones, ride the harbor boat, and dive through the sky rift.

![Poster](assets/poster-ignition.jpg)

## Play

```bash
npm start          # serves on http://0.0.0.0:4173/
```

Or just open `index.html` through any static server. Three.js is vendored in
`vendor/` — the game runs fully offline after fonts load.

## Controls

| Input | Action |
| --- | --- |
| **W A S D** + mouse | Move and steer (click the sky to capture the mouse) |
| **Space** / **C** | Lift off and climb / descend and land |
| **W + Shift** on the tower runway | Full-speed launch |
| **Shift** / **F** | Boost / toggle flight |
| **LMB** / **RMB** | Fire weapon / chest beam (hold) |
| **1–6** / **X** | Pulse, Burst, Missile, EMP, Scatter, Railgun / EMP blast |
| **J** / **K** / **L** | Strike / guard shield / dodge dash |
| **Q** / **E** (or double-tap A/D) | Barrel roll |
| **U** / **V** | Loop-the-loop / backflip |
| **Tab** (hold) | Focus — slow time, mark nearest drone |
| **Y** / **Enter** | Next suit in hangar / launch |
| **G** / **7** / **Home** | Northstar Pier / above the clouds / SEA Tower |
| **H** / **Esc** / **R** | Flight manual / pause / restart encounter |

Touch controls appear on phones. A basic gamepad map is in Settings.

## Suits

Nine original armors — Titan Prime, Velocity, Warhammer, Stealth, Nova,
Juggernaut, Skyguard, Phantom and Solaris — each with its own speed, impact,
boost endurance, armor and agility, all recoloring the suit live in the hangar.

## Modes & objectives

- **Free Flight** — learn the sky, clear rings, drill drones.
- **Invasion** — hostiles hunt you. Clear 3 rings, destroy 5 drones, breach the rift.

The city is destructible: buildings scar, smoke and collapse; cars and
streetlights count toward your damage statistics. Settings and lifetime
statistics are saved on your device.

## Tech

JavaScript + Three.js (vendored, MIT — see `vendor/THREE-LICENSE.txt`) +
HTML/CSS HUD. All audio is synthesized with WebAudio; all models are
procedural. No build step.

## Credits

**IRON MAN: STEEL SKIES** — presented by **SEA PRESENTS**.
A fan-made flight tribute inspired by the open flight sandbox
[AEGIS](https://github.com/Mnilax/aegis) by Mnilax. All code, art and text in
this project are original to SEA Presents. Not affiliated with Marvel.

> © 2026 SEA PRESENTS
