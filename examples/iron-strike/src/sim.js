// Gameplay simulation, free of DOM and WebGL.
//
// The renderer reads this state once per frame and mirrors it onto instanced
// meshes; the tests drive the same update loop headlessly with a scripted bot.
// Keeping the split strict means new visuals can never change how the fight
// resolves, and a balance tweak never needs a browser to verify.

import { BOXES, DECK_Y, PLAY_BOUND, SPAWN_RADIUS } from './layout.js'

export const PLAYER = Object.freeze({
  health: 100, shield: 100, radius: 0.44, eye: 1.68,
  walk: 6.2, sprint: 9.6, accel: 19, jump: 5.9, gravity: 20,
  step: 0.55, regenDelay: 3.6, regen: 17
})

export const WEAPON = Object.freeze({
  cooldown: 0.104, damage: 13.5, heat: 5.2, cool: 40, coolBoost: 2.2,
  spread: 0.0032, spreadMove: 0.0075, spreadHeat: 0.0125, recoil: 0.9,
  chargeTime: 1.05, chargeDamage: 46, chargeSplash: 5.4, chargeHeat: 34, chargeMin: 0.22
})

// Every enemy is a sphere for hit detection, a colour for the renderer and a
// small state machine for the fight.
export const KINDS = {
  scout: {
    hp: 30, speed: 11.5, radius: 1.02, score: 100, interval: 2.5,
    damage: 7, burst: 1, boltSpeed: 30, range: 52, orbit: [8, 15], hover: [4.5, 9],
    aim: 0.5, colour: [0.09, 0.62, 0.85], scale: 1
  },
  gunner: {
    hp: 58, speed: 7.6, radius: 1.3, score: 160, interval: 2.3,
    damage: 6, burst: 3, boltSpeed: 34, range: 60, orbit: [12, 22], hover: [3, 11],
    aim: 0.55, colour: [0.85, 0.28, 0.11], scale: 1.16
  },
  heavy: {
    hp: 155, speed: 4.7, radius: 1.95, score: 340, interval: 3.2,
    damage: 15, burst: 2, boltSpeed: 25, range: 66, orbit: [13, 24], hover: [2.5, 7.5],
    aim: 0.75, colour: [0.55, 0.13, 0.7], scale: 1.62
  },
  warden: {
    hp: 700, speed: 3.4, radius: 4.3, score: 3000, interval: 2.4,
    damage: 13, burst: 5, boltSpeed: 27, range: 120, orbit: [19, 26], hover: [11.5, 15.5],
    aim: 0.9, colour: [0.95, 0.35, 0.06], scale: 1, boss: true, summon: 9
  }
}

export function mulberry32(seed) {
  let a = seed >>> 0
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function waveSpec(wave) {
  const boss = wave % 5 === 0
  const counts = {
    scout: Math.min(3 + Math.round(wave * 0.85), 11),
    gunner: wave < 2 ? 0 : Math.min(Math.floor(wave / 2), 5),
    heavy: wave < 4 ? 0 : Math.min(Math.floor((wave - 2) / 2), 3)
  }
  if (boss) {
    counts.scout = Math.min(3 + Math.floor(wave / 5), 7)
    counts.gunner = Math.min(counts.gunner, 3)
  }
  const hp = 1 + (wave - 1) * 0.15
  const speed = Math.min(1.55, 1 + (wave - 1) * 0.045)
  const fire = Math.max(0.52, 1 - (wave - 1) * 0.05)
  return {
    wave, boss, counts, hp, speed, fire,
    interval: Math.max(0.55, 1.75 - wave * 0.06),
    total: counts.scout + counts.gunner + counts.heavy + (boss ? 1 : 0)
  }
}

export function aimVector(yaw, pitch) {
  const c = Math.cos(pitch)
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c }
}

// Ray helpers. Direction must be normalised; a miss returns -1.
export function raySphere(o, d, c, r) {
  const mx = o.x - c.x, my = o.y - c.y, mz = o.z - c.z
  const b = mx * d.x + my * d.y + mz * d.z
  const cc = mx * mx + my * my + mz * mz - r * r
  if (cc > 0 && b > 0) return -1
  const disc = b * b - cc
  if (disc < 0) return -1
  const t = -b - Math.sqrt(disc)
  return t < 0 ? 0 : t
}

export function rayBox(o, d, min, max) {
  let near = -Infinity, far = Infinity
  const axes = ['x', 'y', 'z']
  for (let i = 0; i < 3; i++) {
    const axis = axes[i]
    const origin = o[axis], dir = d[axis]
    const lo = min[i], hi = max[i]
    if (Math.abs(dir) < 1e-8) {
      if (origin < lo || origin > hi) return -1
      continue
    }
    const inv = 1 / dir
    let t0 = (lo - origin) * inv, t1 = (hi - origin) * inv
    if (t0 > t1) { const swap = t0; t0 = t1; t1 = swap }
    near = Math.max(near, t0)
    far = Math.min(far, t1)
    if (near > far) return -1
  }
  if (far < 0) return -1
  return near < 0 ? 0 : near
}

export function blockedByCover(a, b, boxes = BOXES) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
  const length = Math.hypot(dx, dy, dz)
  if (length < 1e-5) return false
  const d = { x: dx / length, y: dy / length, z: dz / length }
  for (const box of boxes) {
    const t = rayBox(a, d, box.min, box.max)
    if (t >= 0 && t < length) return true
  }
  return false
}

// Weak points sit proud of the warden's hull; only hits there count.
export function weakPoints(enemy) {
  if (!enemy.cfg.boss) return []
  const s = Math.sin(enemy.yaw), c = Math.cos(enemy.yaw)
  return [-1, 1].map(side => ({
    x: enemy.pos.x + c * side * 3.1,
    y: enemy.pos.y + 0.7,
    z: enemy.pos.z - s * side * 3.1,
    r: 1.15
  }))
}

export class Sim {
  constructor({ seed = 7, boxes = BOXES } = {}) {
    this.seed = seed
    this.boxes = boxes
    this.reset()
  }

  reset() {
    this.rng = mulberry32(this.seed)
    this.time = 0
    this.state = 'idle'
    this.alive = true
    this.wave = 0
    this.spec = waveSpec(1)
    this.enemies = []
    this.bolts = []
    this.nextId = 1
    this.cooldown = 0
    this.spawnQueue = []
    this.intermission = 0
    this.player = {
      pos: { x: 0, y: DECK_Y, z: 20 },
      vel: { x: 0, y: 0, z: 0 },
      yaw: 0, pitch: -0.04,
      health: PLAYER.health, shield: PLAYER.shield,
      heat: 0, overheated: false, grounded: true,
      hurtTimer: 99, sprint: 0, moving: 0, bob: 0
    }
    this.recoil = 0
    this.charge = 0
    this.score = 0
    this.combo = 1
    this.comboTimer = 0
    this.stats = { kills: 0, shots: 0, hits: 0, damage: 0, taken: 0, time: 0, bestCombo: 1 }
    this.events = []
    this.feed = []
    this.damageFlash = 0
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data })
  }

  takeEvents() {
    const events = this.events
    this.events = []
    return events
  }

  start() {
    this.reset()
    this.startWave(1)
    this.emit('start')
  }

  startWave(wave) {
    this.wave = wave
    this.spec = waveSpec(wave)
    this.state = 'wave'
    this.spawnQueue = []
    const order = []
    for (const kind of ['scout', 'gunner', 'heavy']) {
      for (let i = 0; i < this.spec.counts[kind]; i++) order.push(kind)
    }
    if (this.spec.boss) order.splice(Math.floor(order.length * 0.45), 0, 'warden')
    order.forEach((kind, i) => {
      this.spawnQueue.push({ kind, at: 0.8 + i * this.spec.interval + (kind === 'warden' ? 2 : 0) })
    })
    this.emit('wave', { wave, boss: this.spec.boss, total: this.spec.total })
  }

  get remaining() {
    return this.enemies.filter(e => e.alive).length + this.spawnQueue.length
  }

  get hostiles() {
    return this.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0)
  }

  spawn(kind) {
    const cfg = KINDS[kind]
    const rng = this.rng
    const angle = rng() * Math.PI * 2
    const radius = kind === 'warden' ? SPAWN_RADIUS * 0.7 : SPAWN_RADIUS + rng() * 14
    const hp = Math.round(cfg.hp * (kind === 'warden' ? 1 + (this.wave - 5) * 0.12 : this.spec.hp))
    const enemy = {
      id: this.nextId++, kind, cfg, alive: true,
      hp, maxHp: hp,
      pos: {
        x: Math.cos(angle) * radius,
        y: cfg.boss ? 9 : cfg.hover[0] + rng() * 6,
        z: Math.sin(angle) * radius
      },
      vel: { x: 0, y: 0, z: 0 },
      yaw: 0, roll: 0, age: 0,
      phase: rng() * Math.PI * 2,
      drift: (0.12 + rng() * 0.2) * (rng() < 0.5 ? -1 : 1),
      orbitBias: rng(), heightBias: rng(),
      flash: 0, aim: 0, fireTimer: 1.4 + rng() * 1.6, burstLeft: 0, burstTimer: 0,
      summonTimer: cfg.summon ?? 0,
      attacking: false, spin: rng() * Math.PI * 2
    }
    this.enemies.push(enemy)
    this.emit('spawn', { enemy })
    return enemy
  }

  floorUnder(x, z, y) {
    let floor = DECK_Y
    for (const box of this.boxes) {
      if (box.max[1] > y + PLAYER.step) continue
      const nx = Math.max(box.min[0], Math.min(x, box.max[0]))
      const nz = Math.max(box.min[2], Math.min(z, box.max[2]))
      const dx = x - nx, dz = z - nz
      if (dx * dx + dz * dz > PLAYER.radius * PLAYER.radius) continue
      floor = Math.max(floor, box.max[1])
    }
    return floor
  }

  stick(cmd, dt) {
    const p = this.player
    // Look angles are absolute; the renderer feeds pointer deltas into them.
    p.yaw = cmd.yaw
    p.pitch = Math.max(-1.45, Math.min(1.45, cmd.pitch))
    const forward = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) }
    const right = { x: Math.cos(p.yaw), z: -Math.sin(p.yaw) }
    let wishX = right.x * cmd.move.x + forward.x * cmd.move.z
    let wishZ = right.z * cmd.move.x + forward.z * cmd.move.z
    const wish = Math.hypot(wishX, wishZ)
    if (wish > 1) { wishX /= wish; wishZ /= wish }
    const sprinting = cmd.sprint && wish > 0.1 && !cmd.charge
    const speed = sprinting ? PLAYER.sprint : PLAYER.walk
    const accel = PLAYER.accel * (p.grounded ? 1 : 0.42)
    const targetX = wishX * speed, targetZ = wishZ * speed
    p.vel.x += (targetX - p.vel.x) * Math.min(1, accel * dt)
    p.vel.z += (targetZ - p.vel.z) * Math.min(1, accel * dt)

    if (cmd.jump && p.grounded) {
      p.vel.y = PLAYER.jump
      p.grounded = false
      this.emit('jump')
    }
    p.vel.y -= PLAYER.gravity * dt
    p.pos.x += p.vel.x * dt
    p.pos.z += p.vel.z * dt
    p.pos.y += p.vel.y * dt

    // Slide around the cover boxes, then clamp inside the roof.
    for (let pass = 0; pass < 2; pass++) {
      for (const box of this.boxes) {
        if (box.max[1] <= p.pos.y + PLAYER.step) continue
        if (box.min[1] >= p.pos.y + PLAYER.eye * 0.95) continue
        const nx = Math.max(box.min[0], Math.min(p.pos.x, box.max[0]))
        const nz = Math.max(box.min[2], Math.min(p.pos.z, box.max[2]))
        let dx = p.pos.x - nx, dz = p.pos.z - nz
        const d2 = dx * dx + dz * dz
        if (d2 > PLAYER.radius * PLAYER.radius) continue
        if (d2 > 1e-7) {
          const d = Math.sqrt(d2)
          p.pos.x += dx / d * (PLAYER.radius - d)
          p.pos.z += dz / d * (PLAYER.radius - d)
        } else {
          const px = Math.min(p.pos.x - box.min[0], box.max[0] - p.pos.x)
          const pz = Math.min(p.pos.z - box.min[2], box.max[2] - p.pos.z)
          if (px < pz) p.pos.x += (p.pos.x - (box.min[0] + box.max[0]) / 2 < 0 ? -1 : 1) * (px + PLAYER.radius)
          else p.pos.z += (p.pos.z - (box.min[2] + box.max[2]) / 2 < 0 ? -1 : 1) * (pz + PLAYER.radius)
        }
      }
      p.pos.x = Math.max(-PLAY_BOUND, Math.min(PLAY_BOUND, p.pos.x))
      p.pos.z = Math.max(-PLAY_BOUND, Math.min(PLAY_BOUND, p.pos.z))
    }

    const floor = this.floorUnder(p.pos.x, p.pos.z, p.pos.y)
    if (p.pos.y <= floor) {
      p.pos.y = floor
      p.vel.y = 0
      p.grounded = true
    } else {
      p.grounded = false
    }

    const planar = Math.hypot(p.vel.x, p.vel.z)
    p.moving = Math.min(1, planar / PLAYER.walk)
    p.sprint += ((sprinting ? 1 : 0) - p.sprint) * Math.min(1, dt * 6)
    p.bob += dt * planar * (sprinting ? 3.4 : 2.6) * (p.grounded ? 1 : 0.2)
    p.hurtTimer += dt
    if (p.hurtTimer > PLAYER.regenDelay && p.shield < PLAYER.shield) {
      p.shield = Math.min(PLAYER.shield, p.shield + PLAYER.regen * dt)
    }
  }

  // A single hitscan sweep against cover and living enemies.
  cast(origin, dir, maxDistance = 220) {
    let best = { type: 'sky', distance: maxDistance, point: {
      x: origin.x + dir.x * maxDistance,
      y: origin.y + dir.y * maxDistance,
      z: origin.z + dir.z * maxDistance
    } }
    for (const box of this.boxes) {
      const t = rayBox(origin, dir, box.min, box.max)
      if (t >= 0 && t < best.distance) {
        best = { type: 'cover', distance: t, point: {
          x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t
        } }
      }
    }
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue
      for (const weak of weakPoints(enemy)) {
        const t = raySphere(origin, dir, weak, weak.r)
        if (t >= 0 && t < best.distance) {
          best = { type: 'enemy', enemy, weak: true, distance: t, point: {
            x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t
          } }
        }
      }
      const t = raySphere(origin, dir, enemy.pos, enemy.cfg.radius)
      if (t >= 0 && t < best.distance) {
        best = { type: 'enemy', enemy, weak: false, distance: t, point: {
          x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t
        } }
      }
    }
    return best
  }

  eye() {
    const p = this.player
    return { x: p.pos.x, y: p.pos.y + PLAYER.eye, z: p.pos.z }
  }

  spreadDirection(base, spread) {
    if (spread <= 0) return base
    const angle = this.rng() * Math.PI * 2
    const radius = Math.sqrt(this.rng()) * spread
    // Build a right vector from the aim direction, then offset in that plane.
    let right = { x: base.z, y: 0, z: -base.x }
    const rightLen = Math.hypot(right.x, right.z) || 1
    right = { x: right.x / rightLen, y: 0, z: right.z / rightLen }
    const trueUp = {
      x: right.y * base.z - right.z * base.y,
      y: right.z * base.x - right.x * base.z,
      z: right.x * base.y - right.y * base.x
    }
    const dir = {
      x: base.x + right.x * Math.cos(angle) * radius + trueUp.x * Math.sin(angle) * radius,
      y: base.y + right.y * Math.cos(angle) * radius + trueUp.y * Math.sin(angle) * radius,
      z: base.z + right.z * Math.cos(angle) * radius + trueUp.z * Math.sin(angle) * radius
    }
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1
    return { x: dir.x / len, y: dir.y / len, z: dir.z / len }
  }

  damageEnemy(enemy, amount, point, weak) {
    const dealt = amount * (weak ? 1 : enemy.cfg.boss ? 0.12 : 1)
    enemy.hp -= dealt
    enemy.flash = 1
    this.stats.damage += dealt
    this.emit('hit', { enemy, point, weak, dealt, killed: enemy.hp <= 0 })
    if (enemy.hp <= 0) this.kill(enemy)
    return dealt
  }

  kill(enemy) {
    if (!enemy.alive) return
    enemy.alive = false
    this.comboTimer = 4
    this.combo = Math.min(8, this.combo + 1)
    this.stats.bestCombo = Math.max(this.stats.bestCombo, this.combo)
    const gain = Math.round(enemy.cfg.score * this.combo)
    this.score += gain
    this.stats.kills++
    this.emit('kill', { enemy, gain, combo: this.combo })
    if (enemy.cfg.boss) this.emit('bossDown', { enemy })
  }

  firePrimary() {
    const p = this.player
    if (!this.alive || p.overheated) return false
    if (p.heat + WEAPON.heat > 100) {
      p.heat = 100
      p.overheated = true
      this.emit('overheat')
      return false
    }
    p.heat = Math.min(100, p.heat + WEAPON.heat)
    this.stats.shots++
    this.recoil = Math.min(1.6, this.recoil + WEAPON.recoil)
    const spread = WEAPON.spread + WEAPON.spreadMove * p.moving + WEAPON.spreadHeat * (p.heat / 100)
    const dir = this.spreadDirection(aimVector(p.yaw, p.pitch), spread)
    const origin = this.eye()
    const hit = this.cast(origin, dir)
    this.emit('shot', { origin, dir, hit, power: 0.45 })
    if (hit.type === 'enemy') {
      this.stats.hits++
      this.damageEnemy(hit.enemy, WEAPON.damage, hit.point, hit.weak)
    }
    return true
  }

  fireCharged(power) {
    const p = this.player
    if (!this.alive) return false
    const strength = Math.max(0.35, Math.min(1, power))
    p.heat = Math.min(100, p.heat + WEAPON.chargeHeat * strength)
    if (p.heat >= 100) { p.heat = 100; p.overheated = true }
    this.stats.shots++
    this.recoil = Math.min(2.2, this.recoil + 2.4 * strength)
    const dir = this.spreadDirection(aimVector(p.yaw, p.pitch), 0.0015)
    const origin = this.eye()
    const hit = this.cast(origin, dir)
    this.emit('blast', { origin, dir, hit, power: strength })
    const splash = hit.point
    const radius = WEAPON.chargeSplash * strength
    const base = WEAPON.chargeDamage * strength
    let any = false
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue
      const distance = Math.hypot(enemy.pos.x - splash.x, enemy.pos.y - splash.y, enemy.pos.z - splash.z)
      if (hit.type === 'enemy' && enemy === hit.enemy) any = true
      const falloff = Math.max(0, 1 - distance / (radius + enemy.cfg.radius))
      if (falloff <= 0 && enemy !== hit.enemy) continue
      this.stats.hits++
      this.damageEnemy(enemy, base * (enemy === hit.enemy ? 1 : 0.65) * Math.max(0.25, falloff), splash, true)
      any = true
    }
    return any
  }

  damagePlayer(amount, from) {
    const p = this.player
    if (!this.alive) return
    this.stats.taken += amount
    this.damageFlash = Math.min(1, this.damageFlash + amount / 34)
    p.hurtTimer = 0
    this.combo = 1
    this.comboTimer = 0
    if (p.shield > 0) {
      p.shield -= amount
      if (p.shield < 0) { p.health += p.shield; p.shield = 0 }
    } else {
      p.health -= amount
    }
    this.emit('hurt', { amount, from })
    if (p.health <= 0) {
      p.health = 0
      this.alive = false
      this.state = 'dead'
      this.emit('death', { wave: this.wave, score: this.score })
    }
  }

  update(dt, cmd) {
    cmd = {
      move: { x: 0, z: 0 }, yaw: this.player.yaw, pitch: this.player.pitch,
      jump: false, sprint: false, fire: false, charge: false, ...cmd
    }
    if (!this.alive) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.5)
      return
    }
    this.time += dt
    this.stats.time += dt
    const p = this.player

    this.stick(cmd, dt)

    // Weapon heat and charging.
    const cooling = p.overheated ? WEAPON.cool * WEAPON.coolBoost : WEAPON.cool
    p.heat = Math.max(0, p.heat - cooling * dt * (cmd.fire ? 0.5 : 1))
    if (p.overheated && p.heat <= 25) {
      p.overheated = false
      this.emit('ready')
    }
    if (cmd.charge) {
      this.charge = Math.min(1, this.charge + dt / WEAPON.chargeTime)
      if (this.charge === 1) this.emit('chargeFull')
    } else if (this.charge > 0) {
      if (this.charge >= WEAPON.chargeMin) this.fireCharged(this.charge)
      this.charge = 0
    }
    this.cooldown = Math.max(0, (this.cooldown || 0) - dt)
    if (cmd.fire && !p.overheated && this.cooldown <= 0) {
      this.cooldown = WEAPON.cooldown
      this.firePrimary()
    }

    this.recoil = Math.max(0, this.recoil - dt * 6.2)
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.9)
    this.comboTimer -= dt
    if (this.comboTimer <= 0) this.combo = 1

    // Wave pacing.
    if (this.state === 'wave') {
      // Spawns follow the wave schedule, but an empty sky pulls the next one in
      // early so the player is never left waiting on an empty roof.
      const alive = this.hostiles
      for (let i = this.spawnQueue.length - 1; i >= 0; i--) {
        const due = this.time >= this.spawnQueue[i].at || alive === 0
        if (!due) continue
        const { kind } = this.spawnQueue.splice(i, 1)[0]
        if (this.hostiles < 15) this.spawn(kind)
        else this.spawnQueue.push({ kind, at: this.time + 1.2 })
      }
      if (!this.spawnQueue.length && this.hostiles === 0) {
        p.health = Math.min(PLAYER.health, p.health + 18)
        p.shield = PLAYER.shield
        this.score += 200 + this.wave * 60
        this.state = 'intermission'
        this.intermission = 4.6
        this.emit('waveClear', { wave: this.wave })
      }
    } else if (this.state === 'intermission') {
      this.intermission -= dt
      if (this.intermission <= 0) this.startWave(this.wave + 1)
    }

    this.updateEnemies(dt)
    this.updateBolts(dt)
  }

  updateEnemies(dt) {
    const p = this.player
    const eye = this.eye()
    const alive = this.enemies.filter(e => e.alive)
    for (const enemy of alive) {
      const cfg = enemy.cfg
      enemy.age += dt
      enemy.flash = Math.max(0, enemy.flash - dt * 4.5)
      enemy.spin += dt * (cfg.boss ? 0.35 : 1.9)

      const speed = cfg.speed * this.spec.speed
      const orbit = cfg.orbit[0] + (cfg.orbit[1] - cfg.orbit[0]) * enemy.orbitBias
      const angle = enemy.phase + this.time * enemy.drift * (cfg.boss ? 0.35 : 1)
      const height = cfg.hover[0] + (cfg.hover[1] - cfg.hover[0]) * enemy.heightBias
      let targetX = p.pos.x + Math.cos(angle) * orbit
      let targetZ = p.pos.z + Math.sin(angle) * orbit
      let targetY = p.pos.y + height + Math.sin(this.time * 1.6 + enemy.phase) * 0.75
      if (cfg.boss) {
        targetX = Math.cos(angle) * 12
        targetZ = -6 + Math.sin(angle) * 9
        targetY = height
      }
      // Separation keeps the swarm readable instead of stacking into one blob.
      let pushX = 0, pushZ = 0
      for (const other of alive) {
        if (other === enemy) continue
        const dx = enemy.pos.x - other.pos.x, dz = enemy.pos.z - other.pos.z
        const d2 = dx * dx + dz * dz
        const min = (cfg.radius + other.cfg.radius) * 2.1
        if (d2 > 1e-4 && d2 < min * min) {
          const d = Math.sqrt(d2)
          pushX += dx / d * (min - d)
          pushZ += dz / d * (min - d)
        }
      }
      let dx = targetX - enemy.pos.x + pushX * 1.4
      let dy = targetY - enemy.pos.y
      let dz = targetZ - enemy.pos.z + pushZ * 1.4
      const distance = Math.hypot(dx, dy, dz) || 1
      const arrived = distance < 1.4
      const desiredSpeed = arrived ? 0 : speed
      dx /= distance; dy /= distance; dz /= distance
      const blend = Math.min(1, dt * (cfg.boss ? 1.4 : 2.6))
      enemy.vel.x += (dx * desiredSpeed - enemy.vel.x) * blend
      enemy.vel.y += (dy * desiredSpeed - enemy.vel.y) * blend
      enemy.vel.z += (dz * desiredSpeed - enemy.vel.z) * blend
      enemy.pos.x += enemy.vel.x * dt
      enemy.pos.y += enemy.vel.y * dt
      enemy.pos.z += enemy.vel.z * dt
      enemy.pos.y = Math.max(1.3, enemy.pos.y)
      enemy.yaw = Math.atan2(p.pos.x - enemy.pos.x, p.pos.z - enemy.pos.z)
      const bank = Math.cos(angle) * 0.35
      enemy.roll += (bank - enemy.roll) * Math.min(1, dt * 3)

      // Fire control: only when the player is in range and visible.
      const toPlayer = {
        x: eye.x - enemy.pos.x, y: eye.y - enemy.pos.y, z: eye.z - enemy.pos.z
      }
      const range = Math.hypot(toPlayer.x, toPlayer.y, toPlayer.z)
      const canSee = range < cfg.range && !blockedByCover(enemy.pos, eye, this.boxes)
      if (!canSee) {
        enemy.aim = 0
        enemy.attacking = false
      } else if (enemy.aim > 0) {
        enemy.aim -= dt
        enemy.attacking = true
        if (enemy.aim <= 0) {
          enemy.burstLeft = cfg.burst
          enemy.burstTimer = 0
          enemy.attacking = true
        }
      } else if (enemy.burstLeft > 0) {
        enemy.burstTimer -= dt
        if (enemy.burstTimer <= 0) {
          enemy.burstTimer = 0.1
          enemy.burstLeft--
          this.enemyShoot(enemy, range)
          if (enemy.burstLeft === 0) enemy.attacking = false
        }
      } else {
        enemy.fireTimer -= dt * (1 + this.wave * 0.01)
        if (enemy.fireTimer <= 0) {
          enemy.fireTimer = cfg.interval * this.spec.fire * (0.85 + this.rng() * 0.4)
          enemy.aim = cfg.aim
        }
      }

      if (cfg.summon) {
        enemy.summonTimer -= dt
        if (enemy.summonTimer <= 0 && this.hostiles < 12) {
          enemy.summonTimer = cfg.summon
          for (let i = 0; i < 2; i++) {
            const scout = this.spawn('scout')
            scout.pos.x = enemy.pos.x + (this.rng() - 0.5) * 6
            scout.pos.y = enemy.pos.y - 1.5
            scout.pos.z = enemy.pos.z + (this.rng() - 0.5) * 6
          }
          this.emit('summon', { enemy })
        }
      }
    }
    // The renderer keeps its own short-lived wrecks, so dead enemies leave here
    // as soon as the kill event has been handed out.
    this.enemies = this.enemies.filter(e => e.alive)
  }

  enemyShoot(enemy, range) {
    const cfg = enemy.cfg
    const p = this.player
    const eye = this.eye()
    const lead = range / cfg.boltSpeed
    const aim = {
      x: eye.x + p.vel.x * lead * 0.7,
      y: eye.y + p.vel.y * lead * 0.4 - 0.15,
      z: eye.z + p.vel.z * lead * 0.7
    }
    let dir = {
      x: aim.x - enemy.pos.x, y: aim.y - enemy.pos.y, z: aim.z - enemy.pos.z
    }
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1
    const spread = cfg.boss ? 0.045 : 0.032
    dir = this.spreadDirection({ x: dir.x / len, y: dir.y / len, z: dir.z / len }, spread)
    const origin = {
      x: enemy.pos.x + dir.x * cfg.radius * 0.9,
      y: enemy.pos.y + dir.y * cfg.radius * 0.9,
      z: enemy.pos.z + dir.z * cfg.radius * 0.9
    }
    this.bolts.push({
      x: origin.x, y: origin.y, z: origin.z,
      vx: dir.x * cfg.boltSpeed, vy: dir.y * cfg.boltSpeed, vz: dir.z * cfg.boltSpeed,
      life: 4.5, damage: cfg.damage, kind: enemy.kind, radius: cfg.boss ? 0.34 : 0.22
    })
    this.emit('enemyFire', { enemy, origin, dir })
  }

  updateBolts(dt) {
    const p = this.player
    const chest = { x: p.pos.x, y: p.pos.y + PLAYER.eye * 0.72, z: p.pos.z }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]
      b.life -= dt
      let dead = b.life <= 0
      const steps = 2
      for (let s = 0; s < steps && !dead; s++) {
        b.x += b.vx * dt / steps
        b.y += b.vy * dt / steps
        b.z += b.vz * dt / steps
        const dx = b.x - chest.x, dy = b.y - chest.y, dz = b.z - chest.z
        if (dx * dx + dy * dy + dz * dz < 0.62 * 0.62) {
          this.damagePlayer(b.damage, { x: b.x, y: b.y, z: b.z })
          this.emit('boltHit', { x: b.x, y: b.y, z: b.z, kind: b.kind, player: true })
          dead = true
          break
        }
        for (const box of this.boxes) {
          if (b.x > box.min[0] && b.x < box.max[0] &&
              b.y > box.min[1] && b.y < box.max[1] &&
              b.z > box.min[2] && b.z < box.max[2]) {
            this.emit('boltHit', { x: b.x, y: b.y, z: b.z, kind: b.kind, player: false })
            dead = true
            break
          }
        }
        if (b.y < DECK_Y + 0.02 || b.y > 70 ||
            Math.abs(b.x) > 120 || Math.abs(b.z) > 120) dead = true
      }
      if (dead) this.bolts.splice(i, 1)
    }
  }
}
