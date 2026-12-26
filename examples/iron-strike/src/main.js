// Boot, input, camera and the frame loop.
//
// The simulation owns the fight; this file feeds it intent, mirrors the state
// onto the scene and hands events to the effects, audio and HUD.

import * as THREE from 'three'
import { Sim, PLAYER } from './sim.js'
import { createWorld } from './world.js'
import { Post } from './post.js'
import { Effects } from './effects.js'
import { EnemyView } from './enemies.js'
import { Gauntlet } from './weapon.js'
import { HUD } from './hud.js'
import { AudioKit } from './audio.js'

const canvas = document.getElementById('stage')
const params = new URLSearchParams(location.search)
const isTouch = params.has('touch') || matchMedia('(pointer: coarse)').matches

async function boot() {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, powerPreference: 'high-performance', stencil: false
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  renderer.toneMapping = THREE.NoToneMapping       // ACES lives in the composite pass.
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.05, 900)
  scene.add(camera)

  const world = createWorld(scene, renderer)
  const post = new Post(renderer, { exposure: 1.12, bloomStrength: 1.32 })
  const effects = new Effects(scene)
  const enemyView = new EnemyView(scene)
  const gauntlet = new Gauntlet(camera)
  const hud = new HUD()
  const audio = new AudioKit()
  const sim = new Sim({ seed: params.has('seed') ? Number(params.get('seed')) : (Math.random() * 1e9) | 0 })

  const size = new THREE.Vector2()
  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setSize(window.innerWidth, window.innerHeight, false)
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.getDrawingBufferSize(size)
    post.setSize(size.x, size.y)
  }
  resize()
  window.addEventListener('resize', resize)

  // ---- Intent ------------------------------------------------------------
  let yaw = 0, pitch = -0.03
  let paused = true
  let playing = false
  let chargeHeld = false
  let firing = false
  let jumpQueued = false
  let muted = false
  let shake = 0
  let deathTimer = 0
  let lookFallback = false
  let lockWasActive = false
  const keys = new Set()
  const stickMove = { x: 0, z: 0, length: 0 }
  const look = { x: 0, y: 0 }
  const stick = { x: 0, y: 0, active: false, pointer: null }

  hud.muteLabel(false)
  if (isTouch) {
    document.body.dataset.touch = ''
    document.getElementById('touch').hidden = false
  }

  function startRun() {
    sim.start()
    yaw = 0
    pitch = -0.03
    paused = false
    playing = true
    deathTimer = 0
    keys.clear()
    firing = false
    chargeHeld = false
    hud.screen('play')
    audio.start()
    audio.play('ui')
    const total = sim.spec.total
    hud.banner('WAVE 1', total + (total === 1 ? ' HOSTILE INBOUND' : ' HOSTILES INBOUND'), false, 2400)
    requestLock()
  }

  function requestLock() {
    if (isTouch) return
    try {
      const result = canvas.requestPointerLock?.()
      if (result?.catch) result.catch(() => { lookFallback = true })
    } catch {
      lookFallback = true
    }
    // Some embeds swallow the request without firing an error event; if the
    // lock is not there shortly after, fall back to plain mouse deltas.
    setTimeout(() => {
      if (document.pointerLockElement !== canvas && !lookFallback) {
        lookFallback = true
        hud.push('Pointer lock unavailable — mouse aim on', 'warm')
      }
    }, 600)
  }

  function pauseGame() {
    if (!playing || paused) return
    paused = true
    firing = false
    chargeHeld = false
    keys.clear()
    hud.screen('pause')
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }

  function showDeath() {
    playing = false
    paused = true
    hud.results({
      score: sim.score, wave: sim.wave, kills: sim.stats.kills,
      shots: sim.stats.shots, hits: sim.stats.hits, time: sim.stats.time,
      combo: sim.stats.bestCombo
    })
    hud.screen('dead')
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }

  // ---- Buttons and keys --------------------------------------------------
  document.getElementById('deploy').addEventListener('click', startRun)
  document.getElementById('resume').addEventListener('click', () => {
    if (sim.alive) {
      paused = false
      hud.screen('play')
      requestLock()
    } else startRun()
  })
  document.getElementById('restart').addEventListener('click', startRun)
  document.getElementById('redeploy').addEventListener('click', startRun)
  document.getElementById('mute').addEventListener('click', () => {
    muted = !muted
    audio.setMuted(muted)
    hud.muteLabel(muted)
  })

  window.addEventListener('keydown', event => {
    if (event.code === 'Escape') {
      if (playing && !paused) pauseGame()
      return
    }
    if (!playing) {
      if (event.code === 'Enter' && !document.getElementById('dead').hidden) startRun()
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.code === 'KeyM') {
      muted = !muted
      audio.setMuted(muted)
      hud.muteLabel(muted)
      return
    }
    if (event.code === 'Space' || event.code === 'KeyW' || event.code.startsWith('Arrow')) event.preventDefault()
    if (event.repeat) return
    if (event.code === 'Space') jumpQueued = true
    keys.add(event.code)
  })
  window.addEventListener('keyup', event => keys.delete(event.code))
  window.addEventListener('blur', () => {
    keys.clear()
    firing = false
    chargeHeld = false
  })
  window.addEventListener('contextmenu', event => event.preventDefault())
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas
    if (!locked && lockWasActive && playing && !paused) pauseGame()
    lockWasActive = locked
  })
  document.addEventListener('pointerlockerror', () => {
    lookFallback = true
    hud.push('Pointer lock blocked — mouse aim active', 'warm')
  })

  document.addEventListener('mousemove', event => {
    if (paused) return
    if (document.pointerLockElement !== canvas && !lookFallback) return
    const sensitivity = 0.0021
    yaw -= event.movementX * sensitivity
    pitch -= event.movementY * sensitivity
    pitch = Math.max(-1.45, Math.min(1.45, pitch))
    look.x = THREE.MathUtils.clamp(-event.movementX / 28, -1, 1)
    look.y = THREE.MathUtils.clamp(-event.movementY / 28, -1, 1)
  })
  canvas.addEventListener('mousedown', event => {
    if (!playing || paused) return
    if (event.button === 0) firing = true
    if (event.button === 2) chargeHeld = true
    if (lookFallback) requestLock()
  })
  window.addEventListener('mouseup', event => {
    if (event.button === 0) firing = false
    if (event.button === 2) chargeHeld = false
  })

  // ---- Touch fallback ----------------------------------------------------
  if (isTouch) {
    const stickEl = document.getElementById('stick')
    const knob = stickEl.querySelector('i')
    const fireEl = document.getElementById('touchfire')
    const chargeEl = document.getElementById('touchcharge')
    const jumpEl = document.getElementById('touchjump')

    const moveStick = event => {
      const rect = stickEl.getBoundingClientRect()
      const dx = event.clientX - (rect.left + rect.width / 2)
      const dy = event.clientY - (rect.top + rect.height / 2)
      const limit = rect.width / 2
      const length = Math.min(limit, Math.hypot(dx, dy))
      const angle = Math.atan2(dy, dx)
      knob.style.transform = `translate(${Math.cos(angle) * length}px,${Math.sin(angle) * length}px)`
      stickMove.x = (Math.cos(angle) * length) / limit
      stickMove.z = -(Math.sin(angle) * length) / limit
      stickMove.length = length / limit
    }
    stickEl.addEventListener('pointerdown', event => {
      stick.active = true
      stick.pointer = event.pointerId
      stickEl.setPointerCapture(event.pointerId)
      moveStick(event)
    })
    stickEl.addEventListener('pointermove', event => {
      if (stick.active && event.pointerId === stick.pointer) moveStick(event)
    })
    const releaseStick = event => {
      if (event.pointerId !== stick.pointer) return
      stick.active = false
      stickMove.x = stickMove.z = stickMove.length = 0
      knob.style.transform = ''
    }
    stickEl.addEventListener('pointerup', releaseStick)
    stickEl.addEventListener('pointercancel', releaseStick)

    let lookPointer = null
    let lastX = 0, lastY = 0
    canvas.addEventListener('pointerdown', event => {
      if (!playing || paused) return
      lookPointer = event.pointerId
      lastX = event.clientX
      lastY = event.clientY
      canvas.setPointerCapture(event.pointerId)
    })
    canvas.addEventListener('pointermove', event => {
      if (event.pointerId !== lookPointer) return
      const sensitivity = 0.0045
      yaw -= (event.clientX - lastX) * sensitivity
      pitch -= (event.clientY - lastY) * sensitivity
      pitch = Math.max(-1.45, Math.min(1.45, pitch))
      lastX = event.clientX
      lastY = event.clientY
    })
    const endLook = () => { lookPointer = null }
    canvas.addEventListener('pointerup', endLook)
    canvas.addEventListener('pointercancel', endLook)

    const hold = (element, down, up) => {
      element.addEventListener('pointerdown', event => {
        event.preventDefault()
        element.setPointerCapture(event.pointerId)
        down()
      })
      element.addEventListener('pointerup', up)
      element.addEventListener('pointercancel', up)
    }
    hold(fireEl, () => { firing = true }, () => { firing = false })
    hold(chargeEl, () => { chargeHeld = true }, () => { chargeHeld = false })
    jumpEl.addEventListener('pointerdown', event => { event.preventDefault(); jumpQueued = true })
  }

  // ---- Event translation -------------------------------------------------
  const muzzle = new THREE.Vector3()
  const muzzleLocal = new THREE.Vector3(0.26, -0.22, -0.5)
  const aimLine = new THREE.Vector3()
  const cameraRight = new THREE.Vector3()
  const sparkNormal = new THREE.Vector3()
  const tint = new THREE.Color()

  function panFor(position) {
    camera.getWorldDirection(aimLine)
    cameraRight.set(1, 0, 0).applyQuaternion(camera.quaternion)
    const dx = position.x - camera.position.x
    const dz = position.z - camera.position.z
    const length = Math.hypot(dx, dz) || 1
    return THREE.MathUtils.clamp((dx / length) * cameraRight.x + (dz / length) * cameraRight.z, -1, 1) * 0.7
  }

  function consume(events, dt) {
    camera.updateMatrixWorld()
    muzzle.copy(muzzleLocal).applyMatrix4(camera.matrixWorld)
    for (const event of events) {
      switch (event.type) {
        case 'shot': {
          const hit = event.hit
          const distance = Math.min(hit.distance, 9)
          aimLine.set(event.dir.x, event.dir.y, event.dir.z).multiplyScalar(distance).add(muzzle)
          effects.tracer(muzzle, aimLine, 0x9fe8ff, 0.035)
          if (hit.type === 'enemy') {
            sparkNormal.set(-event.dir.x, -event.dir.y, -event.dir.z)
            effects.sparkAt(hit.point, sparkNormal, 6, hit.weak ? 0xffc46b : 0x8fd7ff, 7)
          } else if (hit.type === 'cover') {
            sparkNormal.set(-event.dir.x, -event.dir.y, -event.dir.z)
            effects.sparkAt(hit.point, sparkNormal, 4, 0xffd9a0, 5)
          }
          effects.muzzle(muzzle, 0x9df0ff, 0.75)
          gauntlet.fire(0.7)
          audio.play('shot')
          break
        }
        case 'blast': {
          const hit = event.hit
          const point = new THREE.Vector3(hit.point.x, hit.point.y, hit.point.z)
          effects.tracer(muzzle, point, 0x9ff6ff, 0.12)
          effects.blast(point, 1.6 + event.power * 2.4, 0x9fe8ff, true)
          effects.sparkAt(point, new THREE.Vector3(0, 1, 0), 18, 0xbff6ff, 13)
          effects.muzzle(muzzle, 0x9df0ff, 2.2)
          gauntlet.fire(1.6)
          shake = Math.min(1, shake + 0.35)
          audio.play('blast')
          break
        }
        case 'hit': {
          if (!event.killed) audio.play('hit')
          hud.hit(event.killed, event.weak)
          break
        }
        case 'kill': {
          const enemy = event.enemy
          tint.copy(EnemyView.tint(enemy.kind))
          effects.blast(enemy.pos, enemy.cfg.boss ? 7 : 1.6 + enemy.cfg.radius * 0.5, tint.getHex(), true)
          effects.debrisAt(enemy.pos, enemy.cfg.boss ? 30 : 5 + Math.round(enemy.cfg.radius * 3), tint, enemy.cfg.boss ? 12 : 7)
          effects.sparkAt(enemy.pos, new THREE.Vector3(0, 1, 0), enemy.cfg.boss ? 60 : 14, 0xffd08a, 11)
          shake = Math.min(1, shake + (enemy.cfg.boss ? 0.9 : 0.12))
          hud.push('+' + event.gain + ' ' + enemy.kind + (event.combo > 1 ? ' ×' + event.combo : ''), event.combo > 2 ? 'warm' : '')
          audio.play(enemy.cfg.boss ? 'bossDown' : 'kill', { pan: panFor(enemy.pos) })
          break
        }
        case 'hurt': {
          shake = Math.min(1, shake + 0.18 + event.amount / 90)
          hud.damage(event.amount)
          audio.play('hurt')
          break
        }
        case 'enemyFire': {
          audio.play('enemyFire', { pan: panFor(event.enemy.pos) })
          break
        }
        case 'boltHit': {
          effects.sparkAt(
            { x: event.x, y: event.y, z: event.z },
            new THREE.Vector3(0, event.player ? 0.4 : 0.8, 0), event.player ? 8 : 5,
            event.player ? 0xff7a58 : 0xffb066, 5
          )
          break
        }
        case 'overheat': {
          hud.push('Core overheated — venting', 'bad')
          hud.banner('CORE OVERHEAT', 'HOLD FIRE TO VENT', true, 1600)
          audio.play('overheat')
          break
        }
        case 'ready': {
          hud.push('Repulsor ready', '')
          audio.play('ready')
          break
        }
        case 'chargeFull': {
          audio.play('chargeFull')
          break
        }
        case 'wave': {
          const boss = event.boss
          hud.banner('WAVE ' + event.wave, boss ? 'WARDEN INBOUND' : event.total + ' HOSTILES', boss, 2400)
          audio.play(boss ? 'bossIncoming' : 'wave')
          break
        }
        case 'waveClear': {
          hud.banner('WAVE CLEAR', 'SUIT RECHARGED', false, 2000)
          hud.push('Wave ' + event.wave + ' cleared +' + (200 + event.wave * 60), 'warm')
          audio.play('waveClear')
          break
        }
        case 'death': {
          audio.play('death')
          shake = 1
          deathTimer = 0.9
          break
        }
        case 'jump': {
          audio.play('jump')
          break
        }
      }
    }
    void dt
  }

  // ---- Frame -------------------------------------------------------------
  let time = 0
  let last = performance.now()
  let menuPhase = 0
  const menuTarget = new THREE.Vector3(0, 4, -6)

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    time += dt
    menuPhase += dt

    // Keyboard and stick feed one movement vector.
    const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
      (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)
    const strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
    const onStick = isTouch && stickMove.length > 0.02
    const moveX = onStick ? stickMove.x : strafe
    const moveZ = onStick ? stickMove.z : forward
    const moveAmount = onStick ? stickMove.length : Math.min(1, Math.hypot(strafe, forward))
    const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight') || moveAmount > 0.85

    if (playing && !paused) {
      sim.update(dt, {
        yaw, pitch,
        move: { x: moveX, z: moveZ },
        sprint: sprinting,
        jump: jumpQueued,
        fire: firing,
        charge: chargeHeld
      })
      jumpQueued = false
      consume(sim.takeEvents(), dt)
    } else if (!playing && sim.state !== 'dead') {
      // Menu orbit: slow drift around the reactor while the briefing is up.
      const radius = 26 + Math.sin(menuPhase * 0.13) * 4
      const height = 8 + Math.sin(menuPhase * 0.21) * 2.2
      camera.position.set(Math.sin(menuPhase * 0.11) * radius, height, Math.cos(menuPhase * 0.11) * radius)
      camera.lookAt(menuTarget)
      gauntlet.root.visible = false
      consume(sim.takeEvents(), dt)
    } else {
      consume(sim.takeEvents(), dt)
    }

    if (playing) {
      gauntlet.root.visible = true
      const player = sim.player
      const eye = PLAYER.eye
      // Camera follows the simulation, with bob, kick and shake on top.
      const bobX = Math.sin(player.bob) * 0.035 * player.moving * (player.grounded ? 1 : 0.2)
      const bobY = Math.abs(Math.cos(player.bob)) * 0.045 * player.moving * (player.grounded ? 1 : 0.2)
      const sprintPush = player.sprint * 0.06
      camera.position.set(
        player.pos.x + bobX + (Math.random() - 0.5) * shake * 0.12,
        player.pos.y + eye + bobY - sprintPush + (Math.random() - 0.5) * shake * 0.12,
        player.pos.z + (Math.random() - 0.5) * shake * 0.08
      )
      const kick = sim.recoil
      camera.position.y += kick * 0.004
      camera.position.z += kick * 0.007
      camera.rotation.set(
        player.pitch + (Math.random() - 0.5) * shake * 0.03,
        player.yaw + (Math.random() - 0.5) * shake * 0.03,
        -moveX * player.sprint * 0.03 + sim.recoil * 0.004,
        'YXZ'
      )
      if (sim.alive && sim.player.health < 25) {
        camera.rotation.z += Math.sin(time * 5.5) * 0.004
      }
      const targetFov = 76 + player.sprint * 5 + sim.charge * 3
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6)
      camera.updateProjectionMatrix()

      gauntlet.update(dt, {
        time, heat: player.heat, charge: sim.charge, overheated: player.overheated,
        moving: player.moving, sprint: player.sprint, look
      })
      look.x *= 1 - Math.min(1, dt * 8)
      look.y *= 1 - Math.min(1, dt * 8)

      hud.vitals(player)
      hud.wave(sim.wave, sim.remaining)
      hud.score(sim.score, sim.combo)
      hud.weapon(sim.charge, player.heat / 100 + player.moving * 0.35)
    }

    const boss = enemyView.sync(sim, camera, time)
    hud.boss(playing && boss ? boss : null)
    effects.update(dt)
    world.update(dt, time)
    shake *= Math.exp(-dt * 5.5)

    post.render(scene, camera, {
      time,
      damage: sim.damageFlash,
      lowHealth: playing ? Math.max(0, 1 - sim.player.health / 45) : 0,
      charge: sim.charge,
      exposure: 1,
      bloom: 1
    })

    if (deathTimer > 0) {
      deathTimer -= dt
      if (deathTimer <= 0) showDeath()
    }

    requestAnimationFrame(frame)
  }

  hud.screen('boot')
  requestAnimationFrame(frame)
}

boot().catch(error => {
  console.error(error)
  const panel = document.querySelector('#boot .panel')
  if (panel) {
    panel.innerHTML = '<p class="kicker">BOOT FAILED</p><h2>WebGL 2 is required</h2>' +
      '<p class="blurb">The renderer could not start. Check that hardware acceleration is on, then reload.</p>'
  }
})
