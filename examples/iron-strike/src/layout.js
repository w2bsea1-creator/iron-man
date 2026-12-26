// Arena layout, shared by the simulation and the renderer.
//
// The simulation only needs axis-aligned boxes for collision and cover, while
// the renderer wants a little more detail (kind, colour, trim). Keeping both in
// one place means a crate you can see is always a crate you can hide behind.

export const DECK = 34           // Half the width of the roof, in metres.
export const DECK_Y = 0          // Walking surface.
export const CORE = { x: 0, y: 0, z: -6, r: 2.6, h: 3.4 }  // Arc reactor pedestal.

// Boxes are described by their footprint plus height: {x, z, w, d, h, y, kind}.
// `y` is the bottom of the box; crates sit on the deck.
export const COVER = [
  // A crate wall in front of the reactor, with a gap to shoot through.
  { x: -7.5, z: -2.2, w: 4.6, d: 2.2, h: 2.6, kind: 'crate', tint: 0 },
  { x: 7.5, z: -2.2, w: 4.6, d: 2.2, h: 2.6, kind: 'crate', tint: 1 },
  { x: 0, z: 2.6, w: 3.2, d: 1.8, h: 1.15, kind: 'crate', tint: 2 },

  // Cover for the south approach.
  { x: -12, z: 12, w: 5.2, d: 2.4, h: 3.1, kind: 'crate', tint: 1 },
  { x: 12, z: 12, w: 5.2, d: 2.4, h: 3.1, kind: 'crate', tint: 0 },
  { x: -3.4, z: 17.5, w: 3.6, d: 3.6, h: 2.2, kind: 'block', tint: 3 },
  { x: 4.6, z: 17.5, w: 3.6, d: 3.6, h: 1.5, kind: 'block', tint: 2 },

  // Pylons on the flanks.
  { x: -21, z: 0, w: 2.4, d: 2.4, h: 5.4, kind: 'pylon', tint: 3 },
  { x: 21, z: 0, w: 2.4, d: 2.4, h: 5.4, kind: 'pylon', tint: 3 },
  { x: -21, z: -16, w: 2.4, d: 2.4, h: 4.2, kind: 'pylon', tint: 3 },
  { x: 21, z: -16, w: 2.4, d: 2.4, h: 4.2, kind: 'pylon', tint: 3 },

  // Service plants at the north-west and north-east corners.
  { x: -16, z: 24, w: 6.4, d: 4.4, h: 2.9, kind: 'plant', tint: 2 },
  { x: 16, z: 24, w: 6.4, d: 4.4, h: 2.9, kind: 'plant', tint: 1 },
  { x: -26, z: 20, w: 3, d: 3, h: 6.2, kind: 'mast', tint: 3 },
  { x: 26, z: 20, w: 3, d: 3, h: 6.2, kind: 'mast', tint: 3 },

  // Low railings: visual containment, and something to duck behind.
  { x: 0, z: -DECK + 0.5, w: DECK * 2, d: 0.7, h: 1.05, kind: 'rail', tint: 0 },
  { x: 0, z: DECK - 0.5, w: DECK * 2, d: 0.7, h: 1.05, kind: 'rail', tint: 0 },
  { x: -DECK + 0.5, z: 0, w: 0.7, d: DECK * 2, h: 1.05, kind: 'rail', tint: 0 },
  { x: DECK - 0.5, z: 0, w: 0.7, d: DECK * 2, h: 1.05, kind: 'rail', tint: 0 }
]

export const BOXES = COVER.map(({ x, z, w, d, h, y = DECK_Y }) => ({
  min: [x - w / 2, y, z - d / 2],
  max: [x + w / 2, y + h, z + d / 2]
}))

// The reactor pedestal is a cylinder; collision uses its bounding box.
BOXES.push({
  min: [CORE.x - CORE.r, DECK_Y, CORE.z - CORE.r],
  max: [CORE.x + CORE.r, DECK_Y + CORE.h, CORE.z + CORE.r]
})

export const SPAWN_RADIUS = 46     // Enemies appear beyond the roof edge.
export const PLAY_BOUND = DECK - 1.4
