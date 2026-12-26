// Headless runtime smoke test.
//
// There is no browser in CI, so this boots the real game against a fake DOM and
// a stub WebGL2 context: three.js runs its full render path (programs, render
// targets, shadow maps, instanced draws), the HUD writes into mock elements and
// the frame loop is stepped by hand. It cannot judge a pixel, but it does catch
// broken wiring, shader-material setup mistakes and DOM typos before a browser
// ever sees them.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
const ids = [...html.matchAll(/id="([\w-]+)"/g)].map(match => match[1])

// ---- fake DOM -------------------------------------------------------------
function element(tag = 'div') {
  const node = {
    tagName: tag.toUpperCase(),
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    classList: {
      set: new Set(),
      add(...names) { names.forEach(name => this.set.add(name)) },
      remove(...names) { names.forEach(name => this.set.delete(name)) },
      toggle(name, on) {
        if (on === undefined) this.set.has(name) ? this.set.delete(name) : this.set.add(name)
        else on ? this.set.add(name) : this.set.delete(name)
      },
      contains(name) { return this.set.has(name) }
    },
    children: [],
    hidden: false,
    textContent: '',
    innerHTML: '',
    offsetWidth: 1,
    clientWidth: 1440,
    clientHeight: 810,
    context: new Map(),
    listeners: new Map(),
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set())
      this.listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn) },
    dispatch(type, event = {}) {
      for (const fn of this.listeners.get(type) || []) fn({ type, preventDefault() {}, ...event })
    },
    appendChild(child) { child.parent = this; this.children.push(child); return child },
    remove() {
      const index = this.parent ? this.parent.children.indexOf(this) : -1
      if (index >= 0) this.parent.children.splice(index, 1)
    },
    querySelector(selector) { return element(selector) },
    querySelectorAll() { return [] },
    getBoundingClientRect() { return { left: 40, top: 600, width: 132, height: 132 } },
    setPointerCapture() {},
    releasePointerCapture() {},
    requestPointerLock() {},
    get firstElementChild() { return this.children[0] },
    get childElementCount() { return this.children.length },
    get className() { return this.classNameValue || '' },
    set className(value) { this.classNameValue = value },
    getContext(type) {
      if (type === '2d') return context2d()
      if (type === 'webgl2' || type === 'webgl') return contextGL(this)
      return null
    }
  }
  return node
}

function context2d() {
  const gradient = { addColorStop() {} }
  const canvas = {
    fillStyle: '', strokeStyle: '', font: '', lineWidth: 1, textAlign: '', globalAlpha: 1,
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    measureText: () => ({ width: 40 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) })
  }
  return new Proxy(canvas, {
    get(target, prop) {
      if (prop in target) return target[prop]
      return () => {}
    },
    set(target, prop, value) { target[prop] = value; return true }
  })
}

const glConstants = {
  VERSION: 0x1f02, SHADING_LANGUAGE_VERSION: 0x8b8c, VENDOR: 0x1f00, RENDERER: 0x1f01,
  FRAMEBUFFER_COMPLETE: 0x8cd5, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
  VALIDATE_STATUS: 0x8b83, ACTIVE_UNIFORMS: 0x8b86, ACTIVE_ATTRIBUTES: 0x8b89
}
const numericParameters = new Set([
  0x0d33, 0x851c, 0x8872, 0x8b4c, 0x8869, 0x8dfb, 0x8dfc, 0x8dfd, 0x8b4d,
  0x88ff, 0x8073, 0x8a2f, 0x8d6b, 0x8824, 0x8d57
])

function contextGL(canvas) {
  const methods = new Map()
  const overrides = {
    getParameter: name => {
      if (name === glConstants.VERSION) return 'WebGL 2.0 (mock)'
      if (name === glConstants.SHADING_LANGUAGE_VERSION) return 'WebGL GLSL ES 3.00'
      if (name === glConstants.VENDOR || name === glConstants.RENDERER) return 'mock'
      return numericParameters.has(name) ? 4096 : 0
    },
    getShaderParameter: () => true,
    getProgramParameter: (program, name) =>
      name === glConstants.LINK_STATUS || name === glConstants.VALIDATE_STATUS ? true : 0,
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getError: () => 0,
    isContextLost: () => false,
    checkFramebufferStatus: () => glConstants.FRAMEBUFFER_COMPLETE,
    getExtension: () => null,
    getSupportedExtensions: () => [],
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getContextAttributes: () => ({ alpha: true, antialias: false, depth: true, stencil: false }),
    getUniformLocation: () => ({}),
    getAttribLocation: () => 0,
    createBuffer: () => ({}), createFramebuffer: () => ({}), createRenderbuffer: () => ({}),
    createProgram: () => ({}), createShader: () => ({}), createTexture: () => ({}),
    createVertexArray: () => ({}), createQuery: () => ({}), createSampler: () => ({}),
    createTransformFeedback: () => ({}), fenceSync: () => ({}), clientWaitSync: () => 0x911a,
    getUniformBlockIndex: () => 0, getActiveUniformBlockParameter: () => 0,
    getActiveUniformBlockName: () => 'block'
  }
  const target = { canvas, drawingBufferWidth: canvas.width, drawingBufferHeight: canvas.height }
  return new Proxy(target, {
    get(object, prop) {
      if (prop in overrides) return overrides[prop]
      if (prop in object) return object[prop]
      if (prop in glConstants) return glConstants[prop]
      if (!methods.has(prop)) methods.set(prop, () => {})
      return methods.get(prop)
    }
  })
}

const canvas = element('canvas')
canvas.width = 1440
canvas.height = 810

const elements = new Map()
for (const id of ids) {
  const node = element(id)
  node.hidden = id !== 'stage'
  elements.set(id, node)
}
elements.set('stage', canvas)

const documentMock = {
  body: element('body'),
  documentElement: element('html'),
  pointerLockElement: null,
  hidden: false,
  createElement: tag => element(tag),
  getElementById: id => elements.get(id) || null,
  querySelector: selector => selector === 'canvas' ? canvas : element(selector),
  querySelectorAll: () => [],
  listeners: new Map(),
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type).add(fn)
  },
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn) },
  dispatch(type, event = {}) {
    for (const fn of this.listeners.get(type) || []) fn({ type, preventDefault() {}, ...event })
  },
  exitPointerLock() { documentMock.pointerLockElement = null },
  fonts: { ready: Promise.resolve() }
}
const windowListeners = new Map()
const windowEvent = (type, event = {}) => {
  for (const fn of windowListeners.get(type) || []) fn({ type, preventDefault() {}, ...event })
}

globalThis.document = documentMock
globalThis.window = globalThis
globalThis.innerWidth = 1440
globalThis.innerHeight = 810
globalThis.devicePixelRatio = 1
globalThis.location = { search: '?seed=5' }
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
globalThis.addEventListener = (type, fn) => {
  if (!windowListeners.has(type)) windowListeners.set(type, new Set())
  windowListeners.get(type).add(fn)
}
globalThis.removeEventListener = (type, fn) => { windowListeners.get(type)?.delete(fn) }
globalThis.HTMLElement = class {}
globalThis.HTMLAnchorElement = class {}
globalThis.self = globalThis
const frames = []
globalThis.requestAnimationFrame = fn => { frames.push(fn); return frames.length }
globalThis.cancelAnimationFrame = () => {}

const errors = []
const originalError = console.error
console.error = (...args) => { errors.push(args.map(String).join(' ')); originalError(...args) }
process.on('uncaughtException', error => { errors.push(error.stack || String(error)) })

// ---- boot -----------------------------------------------------------------
const simModule = await import(new URL('./src/sim.js', import.meta.url).href)
let live = null
const start = simModule.Sim.prototype.start
simModule.Sim.prototype.start = function (...args) {
  live = this
  return start.apply(this, args)
}
const EYE = simModule.PLAYER.eye

await import(new URL('./src/main.js', import.meta.url).href)
await new Promise(resolve => setTimeout(resolve, 120))

let now = 0
function step(count) {
  for (let i = 0; i < count; i++) {
    const frame = frames.shift()
    assert.ok(frame, 'the render loop stopped queuing frames')
    now += 16.7
    frame(now)
  }
}

step(30)
assert.equal(documentMock.body.dataset.screen, 'boot', 'the briefing screen is up first')

documentMock.getElementById('deploy').dispatch('click')
documentMock.pointerLockElement = canvas
step(20)
assert.equal(documentMock.body.dataset.screen, 'play', 'deploying enters the game')

// Walk east, then aim at the closest drone each round and hold the trigger.
const startPosition = { x: live.player.pos.x, z: live.player.pos.z }
windowEvent('keydown', { code: 'KeyW' })
step(30)

function aimAtNearest() {
  let closest = null, best = Infinity
  for (const enemy of live.enemies) {
    if (!enemy.alive) continue
    const dx = enemy.pos.x - live.player.pos.x
    const dy = enemy.pos.y - (live.player.pos.y + EYE)
    const dz = enemy.pos.z - live.player.pos.z
    const distance = Math.hypot(dx, dy, dz)
    if (distance < best) { best = distance; closest = enemy }
  }
  if (!closest) return
  const dx = closest.pos.x - live.player.pos.x
  const dy = closest.pos.y - (live.player.pos.y + EYE)
  const dz = closest.pos.z - live.player.pos.z
  const wantYaw = Math.atan2(-dx, -dz)
  const wantPitch = Math.atan2(dy, Math.hypot(dx, dz))
  const dYaw = ((wantYaw - live.player.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
  documentMock.dispatch('mousemove', {
    movementX: -dYaw / 0.0021,
    movementY: -(wantPitch - live.player.pitch) / 0.0021
  })
}

canvas.dispatch('mousedown', { button: 0 })
for (let round = 0; round < 40; round++) {
  aimAtNearest()
  step(20)
}
canvas.dispatch('mouseup', { button: 0 })

assert.ok(
  Math.hypot(live.player.pos.x - startPosition.x, live.player.pos.z - startPosition.z) > 1,
  'keyboard movement moves the player'
)
assert.ok(live.stats.shots > 0, 'the trigger fires')
assert.ok(live.stats.hits > 0, 'aimed shots land, got ' + live.stats.hits)
assert.ok(live.stats.kills > 0, 'drones die, got ' + live.stats.kills)
assert.ok(live.score > 0, 'kills score')
assert.equal(documentMock.getElementById('score').textContent.replace(/,/g, ''),
  String(live.score), 'the HUD shows the live score')
assert.ok(Number(documentMock.getElementById('wave').textContent) >= 1)

// Pause and resume through the real handlers.
windowEvent('keydown', { code: 'Escape' })
assert.equal(documentMock.body.dataset.screen, 'pause', 'escape pauses')
step(5)
documentMock.getElementById('resume').dispatch('click')
step(5)
assert.equal(documentMock.body.dataset.screen, 'play', 'resume returns to the game')

const summary = {
  shots: live.stats.shots, hits: live.stats.hits,
  kills: live.stats.kills, score: live.score, wave: live.wave
}

// Death and redeploy go through the results screen.
live.damagePlayer(500, { x: 0, y: 1, z: 0 })
step(120)
assert.equal(documentMock.body.dataset.screen, 'dead', 'the death screen appears')
assert.equal(String(documentMock.getElementById('rwave').textContent), String(live.wave))
documentMock.getElementById('redeploy').dispatch('click')
step(20)
assert.equal(documentMock.body.dataset.screen, 'play', 'redeploy starts a fresh run')
assert.equal(live.wave, 1)
assert.ok(live.alive)

console.error = originalError
assert.deepEqual(errors, [], 'no console errors or warnings from the game')

console.log(`Smoke run: ${summary.shots} shots, ${summary.hits} hits, ${summary.kills} kills, ` +
  `${summary.score} points on wave ${summary.wave}, then death and redeploy.`)
