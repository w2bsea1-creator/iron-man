// Headless checks: the simulation is played by a scripted bot, the geometry is
// validated, and the built page is inspected for packaging mistakes.

import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

import {
  Sim, PLAYER, WEAPON, KINDS, waveSpec, aimVector,
  raySphere, rayBox, blockedByCover
} from './src/sim.js'
import { BOXES, COVER, DECK, PLAY_BOUND } from './src/layout.js'

let checks = 0
const check = (name, fn) => {
  fn()
  checks++
  process.stdout.write('  ✓ ' + name + '\n')
}

console.log('layout and maths')

check('cover boxes are well formed and inside the roof', () => {
  assert.ok(COVER.length > 10)
  for (const box of BOXES) {
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(box.max[axis] > box.min[axis], 'box has volume')
    }
    assert.ok(Math.abs(box.min[0]) <= DECK + 0.01 && Math.abs(box.max[0]) <= DECK + 0.01)
    assert.ok(box.min[1] >= 0)
  }
})

check('the spawn point is clear of cover', () => {
  const sim = new Sim()
  const { pos } = sim.player
  for (const box of BOXES) {
    const inside = pos.x > box.min[0] - PLAYER.radius && pos.x < box.max[0] + PLAYER.radius &&
      pos.z > box.min[2] - PLAYER.radius && pos.z < box.max[2] + PLAYER.radius &&
      pos.y + PLAYER.step < box.max[1]
    assert.ok(!inside, 'spawn is not inside a crate')
  }
})

check('rays hit spheres and boxes where expected', () => {
  const origin = { x: 0, y: 0, z: 0 }
  const forward = { x: 0, y: 0, z: -1 }
  assert.equal(raySphere(origin, forward, { x: 0, y: 0, z: -10 }, 1), 9)
  assert.equal(raySphere(origin, forward, { x: 40, y: 0, z: -10 }, 1), -1)
  const box = { min: [-1, -1, -6], max: [1, 1, -4] }
  assert.equal(rayBox(origin, forward, box.min, box.max), 4)
  assert.ok(blockedByCover({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -10 }, [box]))
  assert.ok(!blockedByCover({ x: 5, y: 0, z: 0 }, { x: 5, y: 0, z: -10 }, [box]))
})

check('aim vectors stay unit length', () => {
  for (const yaw of [-2, -0.5, 0, 0.9, 3]) {
    for (const pitch of [-1.2, -0.2, 0, 0.7]) {
      const v = aimVector(yaw, pitch)
      assert.ok(Math.abs(Math.hypot(v.x, v.y, v.z) - 1) < 1e-9)
    }
  }
})

check('waves scale up and every fifth wave brings the warden', () => {
  for (let wave = 1; wave <= 12; wave++) {
    const spec = waveSpec(wave)
    assert.equal(spec.boss, wave % 5 === 0)
    assert.equal(spec.total, spec.counts.scout + spec.counts.gunner + spec.counts.heavy + (spec.boss ? 1 : 0))
    assert.ok(spec.hp >= 1)
    if (spec.boss) assert.ok(spec.total >= 4)
  }
  assert.ok(waveSpec(9).hp > waveSpec(2).hp)
  assert.ok(waveSpec(1).fire >= waveSpec(9).fire)
})

console.log('weapon and waves')

check('a bolt in front of the player is hit and damaged', () => {
  const sim = new Sim({ seed: 11 })
  sim.start()
  const target = sim.spawn('heavy')
  target.pos = { x: 0, y: 6, z: -14 }
  sim.player.pos = { x: 0, y: 0, z: 4 }
  const eye = sim.eye()
  const dx = target.pos.x - eye.x, dy = target.pos.y - eye.y, dz = target.pos.z - eye.z
  sim.player.yaw = Math.atan2(-dx, -dz)
  sim.player.pitch = Math.atan2(dy, Math.hypot(dx, dz))
  const before = target.hp
  sim.update(1 / 60, { fire: true, move: { x: 0, z: 0 } })
  assert.ok(target.hp < before, 'primary fire connects')
  assert.equal(sim.stats.hits, 1)
})

check('holding fire overheats the core and fire stops', () => {
  const sim = new Sim({ seed: 3 })
  sim.start()
  let frames = 0
  while (!sim.player.overheated && frames < 900) {
    sim.update(1 / 60, { fire: true, move: { x: 0, z: 0 } })
    frames++
  }
  assert.ok(sim.player.overheated, 'core reached overheat')
  const shots = sim.stats.shots
  assert.ok(shots >= 18 && shots <= 48, 'a burst lasts a few seconds, got ' + shots)
  for (let i = 0; i < 90; i++) sim.update(1 / 60, { fire: true, move: { x: 0, z: 0 } })
  assert.equal(sim.stats.shots, shots, 'the trigger is dead while venting')
  assert.ok(sim.player.overheated)
  assert.ok(WEAPON.heat > 0 && WEAPON.cool > WEAPON.heat)
})

check('a charged blast splashes a cluster', () => {
  const sim = new Sim({ seed: 5 })
  sim.start()
  sim.player.pos = { x: 0, y: 0, z: 10 }
  const a = sim.spawn('scout')
  const b = sim.spawn('scout')
  a.pos = { x: 0, y: 4, z: -4 }
  b.pos = { x: 1.6, y: 4, z: -4 }
  sim.spawnQueue = []
  sim.enemies = [a, b]
  sim.bolts = []
  const aim = () => {
    const eye = sim.eye()
    const dx = a.pos.x - eye.x, dy = a.pos.y - eye.y, dz = a.pos.z - eye.z
    return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), move: { x: 0, z: 0 } }
  }
  for (let i = 0; i < 70; i++) sim.update(1 / 60, { ...aim(), charge: true })
  // Drones drift while the blast charges; tuck the neighbour back in for the shot.
  b.pos.x = a.pos.x + 1.6
  b.pos.y = a.pos.y
  b.pos.z = a.pos.z
  sim.update(1 / 60, { ...aim(), charge: false })
  assert.ok(a.hp < a.maxHp, 'the aimed target took damage')
  assert.ok(b.hp < b.maxHp, 'its neighbour in the splash radius took damage')
})

console.log('bot playthrough')

function nearest(sim) {
  let best = null, distance = Infinity
  for (const enemy of sim.enemies) {
    if (!enemy.alive) continue
    const dx = enemy.pos.x - sim.player.pos.x
    const dy = enemy.pos.y - (sim.player.pos.y + PLAYER.eye)
    const dz = enemy.pos.z - sim.player.pos.z
    const d = Math.hypot(dx, dy, dz)
    if (d < distance) { distance = d; best = enemy }
  }
  return best
}

check('a 120 second bot run stays finite and progresses', () => {
  const sim = new Sim({ seed: 21 })
  sim.start()
  const dt = 1 / 60
  let wavesSeen = 0
  let lastWave = 0
  let maxAlive = 0
  for (let i = 0; i < 120 * 60; i++) {
    const target = nearest(sim)
    let yaw = sim.player.yaw, pitch = sim.player.pitch
    if (target) {
      const dx = target.pos.x - sim.player.pos.x
      const dy = target.pos.y - (sim.player.pos.y + PLAYER.eye)
      const dz = target.pos.z - sim.player.pos.z
      yaw = Math.atan2(-dx, -dz)
      pitch = Math.atan2(dy, Math.hypot(dx, dz))
    }
    const t = i * dt
    sim.update(dt, {
      yaw, pitch,
      fire: !!target,
      move: { x: Math.sin(t * 0.7), z: Math.cos(t * 0.45) },
      jump: i % 300 === 0,
      sprint: i % 600 < 120
    })
    sim.takeEvents()
    if (sim.wave !== lastWave) { lastWave = sim.wave; wavesSeen++ }
    maxAlive = Math.max(maxAlive, sim.hostiles)
    for (const key of ['x', 'y', 'z']) {
      assert.ok(Number.isFinite(sim.player.pos[key]), 'player position is finite')
    }
    assert.ok(Math.abs(sim.player.pos.x) <= PLAY_BOUND + 0.001, 'player stays on the roof')
    assert.ok(Math.abs(sim.player.pos.z) <= PLAY_BOUND + 0.001)
    // Never inside cover: the push-out should keep the circle out.
    for (const box of BOXES) {
      if (sim.player.pos.y + PLAYER.step >= box.max[1]) continue
      const nx = Math.max(box.min[0], Math.min(sim.player.pos.x, box.max[0]))
      const nz = Math.max(box.min[2], Math.min(sim.player.pos.z, box.max[2]))
      const dx = sim.player.pos.x - nx, dz = sim.player.pos.z - nz
      assert.ok(dx * dx + dz * dz >= (PLAYER.radius - 0.06) ** 2, 'player is not inside a crate')
    }
    if (!sim.alive) break
  }
  assert.ok(sim.stats.shots > 50, 'the bot fired')
  assert.ok(sim.stats.kills > 8, 'the bot killed drones, got ' + sim.stats.kills)
  assert.ok(sim.wave >= 2, 'waves advanced, reached ' + sim.wave)
  assert.ok(wavesSeen >= 2)
  assert.ok(maxAlive <= 15, 'the spawn cap holds')
  assert.ok(sim.score > 0)
  console.log(`    bot: wave ${sim.wave}, ${sim.stats.kills} kills, ${sim.score} points, ${sim.stats.time.toFixed(0)}s`)
})

check('a warden spawns on wave five and can be damaged', () => {
  const sim = new Sim({ seed: 9 })
  sim.start()
  for (let wave = 1; wave < 5; wave++) sim.startWave(wave + 1)
  assert.equal(sim.wave, 5)
  const warden = sim.spawn('warden')
  assert.ok(warden.maxHp >= 650, 'the warden is a damage sponge: ' + warden.maxHp)
  assert.ok(KINDS.warden.boss)
  const before = warden.hp
  // Aim at a weak point: they sit either side of the hull.
  const eye = sim.eye()
  const weak = { x: warden.pos.x + Math.cos(warden.yaw) * 3.1, y: warden.pos.y + 0.7, z: warden.pos.z - Math.sin(warden.yaw) * 3.1 }
  const dx = weak.x - eye.x, dy = weak.y - eye.y, dz = weak.z - eye.z
  sim.player.yaw = Math.atan2(-dx, -dz)
  sim.player.pitch = Math.atan2(dy, Math.hypot(dx, dz))
  sim.bolts = []
  for (let i = 0; i < 4; i++) sim.update(1 / 30, { fire: true, move: { x: 0, z: 0 } })
  assert.ok(warden.hp < before, 'weak point hits register')
  const afterWeak = warden.hp
  // Body hits are heavily reduced.
  sim.player.pitch = Math.atan2(warden.pos.y - eye.y, Math.hypot(warden.pos.x - eye.x, warden.pos.z - eye.z))
  sim.player.yaw = Math.atan2(-(warden.pos.x - eye.x), -(warden.pos.z - eye.z))
  for (let i = 0; i < 4; i++) sim.update(1 / 30, { fire: true, move: { x: 0, z: 0 } })
  assert.ok(afterWeak - warden.hp < (before - afterWeak) * 2 + 30, 'the hull shrugs off damage')
})

console.log('packaging')

check('the built page is self-contained', () => {
  if (!existsSync('dist/index.html')) {
    const built = spawnSync('node', ['build.mjs'], { stdio: 'inherit' })
    assert.equal(built.status, 0, 'build succeeded')
  }
  const html = readFileSync('dist/index.html', 'utf8')
  assert.ok(html.includes('data:font/woff2;base64'), 'fonts are inlined')
  assert.ok(!html.includes('__GAME__') && !html.includes('/*__STYLE__*/'), 'template markers replaced')
  assert.ok(!/__FONT_[A-Z0-9_]+__/.test(html), 'font markers replaced')
  assert.ok(!/<(script|link|img)[^>]+(src|href)=["']https?:/i.test(html), 'no network dependencies')
  assert.ok(!/<script[^>]+src=/i.test(html), 'the game script is inline')
  const kb = statSync('dist/index.html').size / 1024
  assert.ok(kb > 120 && kb < 1400, 'bundle size is sane: ' + kb.toFixed(0) + ' kB')
  console.log('    dist/index.html: ' + kb.toFixed(0) + ' kB')
})

console.log(`\n${checks} checks passed.`)
