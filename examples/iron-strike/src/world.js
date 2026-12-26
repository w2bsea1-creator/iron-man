// The rooftop arena: procedural textures, instanced skyline, an animated sky
// shader and the lighting rig. Nothing here loads from the network, so the
// built page is a single portable file.

import * as THREE from 'three'
import { COVER, CORE, DECK } from './layout.js'

export const FOG = { color: 0x0a1420, density: 0.0062 }

const hdr = (hex, gain) => new THREE.Color(hex).multiplyScalar(gain)

function canvasTexture(size, draw, renderer) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  draw(canvas.getContext('2d'), size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = renderer?.capabilities?.getMaxAnisotropy?.() ?? 4
  return texture
}

function speckle(ctx, size, count, alpha, light = true) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * size, y = Math.random() * size
    const r = Math.random() * 2.2 + 0.3
    ctx.fillStyle = `rgba(${light ? '255,255,255' : '0,0,0'},${Math.random() * alpha})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

function concreteTexture(renderer) {
  return canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = '#3b4149'
    ctx.fillRect(0, 0, size, size)
    // Large slab panels with dark seams.
    const panels = 4, step = size / panels
    for (let y = 0; y < panels; y++) {
      for (let x = 0; x < panels; x++) {
        const shade = 48 + Math.random() * 18
        ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 9})`
        ctx.fillRect(x * step + 3, y * step + 3, step - 6, step - 6)
      }
    }
    ctx.strokeStyle = 'rgba(12,14,18,.9)'
    ctx.lineWidth = 5
    for (let i = 0; i <= panels; i++) {
      ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step, size); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(0, i * step); ctx.lineTo(size, i * step); ctx.stroke()
    }
    speckle(ctx, size, 5200, 0.09)
    speckle(ctx, size, 2600, 0.16, false)
    // Rust and rain streaks.
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * size, y = Math.random() * size
      const g = ctx.createRadialGradient(x, y, 1, x, y, 30 + Math.random() * 60)
      g.addColorStop(0, 'rgba(88,58,38,.20)')
      g.addColorStop(1, 'rgba(88,58,38,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - 90, y - 90, 180, 180)
    }
    // Painted hazard dashes.
    ctx.fillStyle = 'rgba(196,148,44,.24)'
    for (let i = 0; i < 10; i++) ctx.fillRect(i * 58 + 12, size - 30, 34, 12)
  }, renderer)
}

function metalTexture(renderer) {
  return canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = '#4a505a'
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 300; i++) {
      const y = Math.random() * size
      ctx.strokeStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.08})`
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y + (Math.random() - 0.5) * 3); ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(15,18,22,.75)'
    ctx.lineWidth = 3
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(0, i * size / 4); ctx.lineTo(size, i * size / 4); ctx.stroke()
    }
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 6; x++) {
        const px = 18 + x * (size - 36) / 5, py = 18 + y * (size - 36) / 3
        ctx.fillStyle = 'rgba(20,24,30,.55)'
        ctx.beginPath(); ctx.arc(px, py, 3.4, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,.10)'
        ctx.beginPath(); ctx.arc(px - 0.8, py - 0.8, 1.5, 0, Math.PI * 2); ctx.fill()
      }
    }
    speckle(ctx, size, 1400, 0.07)
  }, renderer)
}

function signTexture(text, sub) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#04080c'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = 'rgba(90,240,255,.65)'
  ctx.lineWidth = 6
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20)
  ctx.fillStyle = '#9ff8ff'
  ctx.font = 'bold 92px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(text, 256, 130)
  ctx.fillStyle = 'rgba(110,220,255,.6)'
  ctx.font = '40px sans-serif'
  ctx.fillText(sub, 256, 192)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function createWorld(scene, renderer) {
  const concrete = concreteTexture(renderer)
  concrete.repeat.set(9, 9)
  const metal = metalTexture(renderer)

  scene.fog = new THREE.FogExp2(FOG.color, FOG.density)

  // ---- Lighting -----------------------------------------------------------
  const hemisphere = new THREE.HemisphereLight(0x2c4f8a, 0x131018, 0.85)
  scene.add(hemisphere)

  const moon = new THREE.DirectionalLight(0xbcd6ff, 2.7)
  moon.position.set(26, 44, 22)
  moon.castShadow = true
  moon.shadow.mapSize.set(2048, 2048)
  moon.shadow.camera.left = -46
  moon.shadow.camera.right = 46
  moon.shadow.camera.top = 46
  moon.shadow.camera.bottom = -46
  moon.shadow.camera.near = 2
  moon.shadow.camera.far = 160
  moon.shadow.bias = -0.0006
  moon.shadow.normalBias = 0.035
  scene.add(moon, moon.target)

  const neonRim = new THREE.DirectionalLight(0xff7a3c, 1.5)
  neonRim.position.set(-30, 14, -34)
  scene.add(neonRim)

  const coreLight = new THREE.PointLight(0x38e8ff, 42, 46, 2)
  coreLight.position.set(CORE.x, CORE.h + 0.6, CORE.z)
  scene.add(coreLight)

  const underglow = new THREE.PointLight(0xff8a3c, 26, 30, 2)
  underglow.position.set(0, 3.2, 12)
  scene.add(underglow)

  // ---- Deck ---------------------------------------------------------------
  const deckMaterial = new THREE.MeshStandardMaterial({
    map: concrete, color: 0xa8b1bd, roughness: 0.88, metalness: 0.16
  })
  const deck = new THREE.Mesh(new THREE.BoxGeometry(DECK * 2, 1.8, DECK * 2), deckMaterial)
  deck.position.y = -0.9
  deck.receiveShadow = true
  scene.add(deck)

  // Parapet cap and slabs hanging over the city.
  const capMaterial = new THREE.MeshStandardMaterial({ color: 0x2a2f37, roughness: 0.7, metalness: 0.55 })
  const cap = new THREE.Mesh(new THREE.BoxGeometry(DECK * 2 + 1.2, 0.36, DECK * 2 + 1.2), capMaterial)
  cap.position.y = -0.18
  cap.receiveShadow = true
  scene.add(cap)

  // Tower shaft and two setbacks, so the roof reads as a building from the edge.
  const shaftMaterial = new THREE.MeshStandardMaterial({
    map: concrete, color: 0x9aa2ad, roughness: 0.92, metalness: 0.1
  })
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(62, 220, 62), shaftMaterial)
  shaft.position.y = -111.4
  scene.add(shaft)
  const setback = new THREE.Mesh(new THREE.BoxGeometry(50, 120, 50), shaftMaterial)
  setback.position.y = -281
  scene.add(setback)
  const edgeGlowMaterial = new THREE.MeshBasicMaterial({ color: hdr(0x5fd8ff, 2.6) })
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const edgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 26, 0.22), edgeGlowMaterial)
    edgeGlow.position.set(sx * 30.4, -14, sz * 30.4)
    scene.add(edgeGlow)
  }

  // Instanced light strips: perimeter lane plus centre cross.
  const stripGeometry = new THREE.BoxGeometry(1, 0.035, 0.16)
  const stripMaterial = new THREE.MeshBasicMaterial({ color: hdr(0xffb15c, 4.2) })
  const stripData = []
  for (let i = 0; i < 12; i++) {
    const t = -DECK + 3 + i * (DECK * 2 - 6) / 11
    stripData.push({ x: t, z: -DECK + 2.4, w: 2.4, rot: 0 })
    stripData.push({ x: t, z: DECK - 2.4, w: 2.4, rot: 0 })
    stripData.push({ x: -DECK + 2.4, z: t, w: 2.4, rot: Math.PI / 2 })
    stripData.push({ x: DECK - 2.4, z: t, w: 2.4, rot: Math.PI / 2 })
  }
  for (let i = 0; i < 6; i++) {
    stripData.push({ x: -13 + i * 5.2, z: 8.5, w: 2.2, rot: 0 })
  }
  const strips = new THREE.InstancedMesh(stripGeometry, stripMaterial, stripData.length)
  strips.frustumCulled = false
  const dummy = new THREE.Object3D()
  stripData.forEach((strip, i) => {
    dummy.position.set(strip.x, 0.02, strip.z)
    dummy.rotation.set(0, strip.rot, 0)
    dummy.scale.set(strip.w, 1, 1)
    dummy.updateMatrix()
    strips.setMatrixAt(i, dummy.matrix)
  })
  scene.add(strips)

  // Landing circle under the reactor.
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: hdr(0x4ce6ff, 3.4), transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false
  })
  const landingRing = new THREE.Mesh(new THREE.RingGeometry(CORE.r + 1.4, CORE.r + 1.65, 72, 1), ringMaterial)
  landingRing.rotation.x = -Math.PI / 2
  landingRing.position.set(CORE.x, 0.03, CORE.z)
  scene.add(landingRing)

  // ---- Cover --------------------------------------------------------------
  const metalMaterial = new THREE.MeshStandardMaterial({
    map: metal, color: 0x8d96a3, roughness: 0.44, metalness: 0.86
  })
  const topMaterial = new THREE.MeshStandardMaterial({ color: 0x3c434d, roughness: 0.6, metalness: 0.7 })
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x24282f, roughness: 0.55, metalness: 0.72 })
  const lampMaterial = new THREE.MeshBasicMaterial({ color: hdr(0xffb660, 3.2) })
  const tintColours = [0x8d96a3, 0x7d8a96, 0x9aa3ad, 0x747f8c]
  const collides = []

  for (const item of COVER) {
    const group = new THREE.Group()
    group.position.set(item.x, 0, item.z)
    let body
    if (item.kind === 'pylon' || item.kind === 'mast') {
      const height = item.h
      const radius = item.w / 2
      body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.1, height, 16), metalMaterial)
      body.position.y = height / 2
      group.add(body)
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.16, radius * 1.16, 0.22, 16), topMaterial)
      collar.position.y = height - 0.7
      group.add(collar)
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), lampMaterial)
      lamp.position.y = height + 0.1
      group.add(lamp)
      if (item.kind === 'mast') {
        const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.2, 6), darkMaterial)
        antenna.position.y = height + 2.1
        group.add(antenna)
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: hdr(0xff4a3c, 5) }))
        tip.position.y = height + 4.2
        group.add(tip)
      }
    } else if (item.kind === 'rail') {
      body = new THREE.Mesh(new THREE.BoxGeometry(item.w, item.h, item.d), darkMaterial)
      body.position.y = item.h / 2
      group.add(body)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(item.w, 0.09, item.d * 1.35), metalMaterial)
      rail.position.y = item.h
      group.add(rail)
    } else if (item.kind === 'plant') {
      body = new THREE.Mesh(new THREE.BoxGeometry(item.w, item.h, item.d), new THREE.MeshStandardMaterial({
        map: metal, color: 0x7e8794, roughness: 0.5, metalness: 0.8
      }))
      body.position.y = item.h / 2
      group.add(body)
      const housing = new THREE.Mesh(new THREE.BoxGeometry(item.w * 0.7, 0.34, item.d * 0.8), topMaterial)
      housing.position.y = item.h + 0.17
      group.add(housing)
      // Grille slats.
      for (let i = 0; i < 5; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(item.w * 0.72, 0.1, 0.08), darkMaterial)
        slat.position.set(0, 0.35 + i * 0.4, item.d / 2 + 0.01)
        group.add(slat)
      }
    } else {
      body = new THREE.Mesh(new THREE.BoxGeometry(item.w, item.h, item.d), new THREE.MeshStandardMaterial({
        map: metal, color: tintColours[item.tint % tintColours.length], roughness: 0.46, metalness: 0.84
      }))
      body.position.y = item.h / 2
      group.add(body)
      const lid = new THREE.Mesh(new THREE.BoxGeometry(item.w * 1.03, 0.16, item.d * 1.03), topMaterial)
      lid.position.y = item.h + 0.06
      group.add(lid)
      if (item.h > 2.4) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(item.w * 0.5, 0.06, 0.05), lampMaterial)
        lamp.position.set(0, item.h * 0.62, item.d / 2 + 0.03)
        group.add(lamp)
      }
    }
    group.traverse(child => {
      if (child.isMesh) {
        child.castShadow = true
        child.receiveShadow = true
      }
    })
    scene.add(group)
    collides.push({ min: [item.x - item.w / 2, 0, item.z - item.d / 2], max: [item.x + item.w / 2, item.h, item.z + item.d / 2] })
  }

  // ---- Arc reactor pedestal ----------------------------------------------
  const coreGroup = new THREE.Group()
  coreGroup.position.set(CORE.x, 0, CORE.z)
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(CORE.r, CORE.r * 1.16, 0.7, 24), darkMaterial)
  plinth.position.y = 0.35
  plinth.castShadow = plinth.receiveShadow = true
  coreGroup.add(plinth)
  const column = new THREE.Mesh(new THREE.CylinderGeometry(CORE.r * 0.44, CORE.r * 0.62, CORE.h - 0.7, 20), metalMaterial)
  column.position.y = 0.7 + (CORE.h - 0.7) / 2
  column.castShadow = column.receiveShadow = true
  coreGroup.add(column)
  const coreShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 24, 18),
    new THREE.MeshBasicMaterial({ color: hdr(0x7cf4ff, 5) })
  )
  coreShell.position.y = CORE.h + 0.5
  coreGroup.add(coreShell)
  const coreHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.5, 40, 1),
    new THREE.MeshBasicMaterial({
      color: hdr(0x53dcff, 2.4), transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    })
  )
  coreHalo.position.y = CORE.h + 0.5
  coreGroup.add(coreHalo)
  const orbitRings = []
  for (let i = 0; i < 2; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.25 + i * 0.35, 0.035, 6, 48),
      new THREE.MeshBasicMaterial({ color: hdr(0x9df6ff, 2.6), transparent: true, opacity: 0.8 })
    )
    ring.position.y = CORE.h + 0.5
    ring.rotation.x = i ? 1.1 : 0.4
    coreGroup.add(ring)
    orbitRings.push(ring)
  }
  scene.add(coreGroup)

  // ---- Energy fence around the roof edge ---------------------------------
  const fenceMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, tint: { value: new THREE.Color(0x2fd8ff) } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vViewDir = normalize(cameraPosition - world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      uniform float time; uniform vec3 tint;
      varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDir;
      void main() {
        float scroll = fract(vUv.y * 6.0 - time * 0.35);
        float bands = smoothstep(0.86, 1.0, scroll);
        float grid = smoothstep(0.94, 1.0, fract(vUv.x * 190.0));
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.2);
        float fade = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
        float glow = (0.10 + bands * 0.45 + grid * 0.35) * fade;
        gl_FragColor = vec4(tint * glow * (0.55 + fresnel * 1.8), glow * 0.9);
      }`
  })
  const fenceWidth = DECK * 2 - 1.8
  const fenceGeometry = new THREE.PlaneGeometry(fenceWidth, 2.6)
  const fenceSides = [
    { x: 0, z: -(DECK - 0.9), rotation: 0 },
    { x: 0, z: DECK - 0.9, rotation: Math.PI },
    { x: -(DECK - 0.9), z: 0, rotation: Math.PI / 2 },
    { x: DECK - 0.9, z: 0, rotation: -Math.PI / 2 }
  ]
  for (const side of fenceSides) {
    const panel = new THREE.Mesh(fenceGeometry, fenceMaterial)
    panel.position.set(side.x, 1.3, side.z)
    panel.rotation.y = side.rotation
    panel.frustumCulled = false
    scene.add(panel)
  }

  // ---- Skyline ------------------------------------------------------------
  let seed = 8191
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const buildings = []
  for (let ring = 0; ring < 4; ring++) {
    const count = 34 - ring * 5
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + random() * 0.14
      const radius = 78 + ring * 74 + random() * 46
      const width = 12 + random() * 22
      const depth = 12 + random() * 22
      const bottom = -190 - random() * 30
      const top = -72 + random() * (72 + ring * 30)
      const height = top - bottom
      buildings.push({
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
        y: bottom + height / 2,
        w: width, d: depth, h: height
      })
    }
  }
  const skylineMaterial = new THREE.ShaderMaterial({
    uniforms: {
      fogColor: { value: new THREE.Color(FOG.color) },
      fogDensity: { value: FOG.density },
      time: { value: 0 }
    },
    vertexShader: /* glsl */`
      varying vec3 vWorld; varying vec3 vNormalW;
      void main() {
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 fogColor; uniform float fogDensity; uniform float time;
      varying vec3 vWorld; varying vec3 vNormalW;
      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 345.45));
        p += dot(p, p + 34.345);
        return fract(p.x * p.y);
      }
      void main() {
        vec3 n = normalize(vNormalW);
        vec3 wall = mix(vec3(0.028, 0.038, 0.056), vec3(0.055, 0.068, 0.092), abs(n.z));
        vec2 cell = vec2(abs(n.x) > 0.5 ? vWorld.z : vWorld.x, vWorld.y);
        vec2 uv = cell / vec2(3.6, 4.4);
        vec2 slot = fract(uv);
        float lit = hash(floor(uv) + floor(time * 0.05));
        float pane = step(0.18, slot.x) * step(slot.y, 0.76);
        if (pane > 0.5 && lit > 0.74) {
          wall = mix(vec3(0.10, 0.30, 0.46), vec3(0.62, 0.34, 0.16), step(0.88, lit));
        }
        if (n.y > 0.5) wall = vec3(0.035, 0.045, 0.06);
        vec3 delta = vWorld - cameraPosition;
        float fog = 1.0 - exp(-fogDensity * fogDensity * dot(delta, delta));
        gl_FragColor = vec4(mix(wall, fogColor, clamp(fog, 0.0, 1.0)), 1.0);
      }`
  })
  const skyline = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), skylineMaterial, buildings.length)
  skyline.frustumCulled = false
  buildings.forEach((building, i) => {
    dummy.position.set(building.x, building.y, building.z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(building.w, building.h, building.d)
    dummy.updateMatrix()
    skyline.setMatrixAt(i, dummy.matrix)
  })
  scene.add(skyline)

  // Distant aircraft warning lights on the tallest towers.
  const beaconMaterial = new THREE.MeshBasicMaterial({ color: hdr(0xff4436, 4) })
  const beacons = []
  for (let i = 0; i < 18; i++) {
    const angle = random() * Math.PI * 2
    const radius = 100 + random() * 320
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.5 + random() * 1.4, 6, 5), beaconMaterial)
    beacon.position.set(Math.cos(angle) * radius, -20 + random() * 90, Math.sin(angle) * radius)
    scene.add(beacon)
    beacons.push({ mesh: beacon, phase: random() * Math.PI * 2 })
  }

  // ---- Sky ----------------------------------------------------------------
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float time;
      varying vec3 vDir;
      float hash(vec2 p) {
        p = fract(p * vec2(233.34, 851.73));
        p += dot(p, p + 23.45);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
                   mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float value = 0.0, amp = 0.5;
        for (int i = 0; i < 4; i++) { value += noise(p) * amp; p *= 2.02; amp *= 0.5; }
        return value;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -1.0, 1.0);
        vec3 colour = mix(vec3(0.035, 0.055, 0.10), vec3(0.006, 0.010, 0.028), smoothstep(-0.05, 0.62, h));
        // City light pollution along the horizon.
        colour += vec3(0.16, 0.075, 0.035) * pow(max(0.0, 1.0 - abs(h) * 2.4), 3.0);
        // Moon and its halo.
        vec3 moonDir = normalize(vec3(-0.36, 0.40, -0.84));
        float moonDot = max(0.0, dot(d, moonDir));
        colour += vec3(0.85, 0.92, 1.0) * pow(moonDot, 1800.0) * 6.0;
        colour += vec3(0.28, 0.42, 0.72) * pow(moonDot, 26.0) * 0.45;
        // Stars.
        vec2 starGrid = floor(vec2(atan(d.z, d.x) * 420.0, asin(h) * 420.0));
        float star = hash(starGrid);
        float twinkle = 0.65 + 0.35 * sin(time * 2.2 + star * 42.0);
        colour += vec3(0.75, 0.85, 1.0) * step(0.9988, star) * twinkle
                * smoothstep(0.05, 0.3, h) * 1.8;
        // Slow cloud bank, lit from underneath by the city.
        float clouds = fbm(vec2(atan(d.z, d.x) * 2.6, h * 5.0 + time * 0.01));
        clouds *= smoothstep(-0.02, 0.42, h);
        colour = mix(colour, vec3(0.12, 0.13, 0.18), clouds * 0.45);
        gl_FragColor = vec4(colour, 1.0);
      }`
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 40, 24), skyMaterial)
  sky.renderOrder = -2
  sky.frustumCulled = false
  scene.add(sky)

  // ---- Atmosphere props ---------------------------------------------------
  const beams = []
  for (let i = 0; i < 3; i++) {
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 16, 150, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x9fd0ff, transparent: true, opacity: 0.045,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      })
    )
    beam.position.set(Math.cos(i * 2.1) * 120, 50, Math.sin(i * 2.1) * 120)
    beam.rotation.z = 0.2
    scene.add(beam)
    beams.push(beam)
  }

  const holoMaterial = new THREE.MeshBasicMaterial({
    map: signTexture('SECTOR 7', 'ROOFTOP DEFENSE'),
    transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide
  })
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), holoMaterial)
  holo.position.set(-24, 11, -22)
  holo.rotation.y = 0.55
  scene.add(holo)

  const holoMaterial2 = new THREE.MeshBasicMaterial({
    map: signTexture('AEGIS', 'EVACUATE'),
    transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide
  })
  const holo2 = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), holoMaterial2)
  holo2.position.set(26, 8.5, 8)
  holo2.rotation.y = -1.05
  scene.add(holo2)

  function update(dt, time) {
    fenceMaterial.uniforms.time.value = time
    skyMaterial.uniforms.time.value = time
    skylineMaterial.uniforms.time.value = time
    coreHalo.rotation.z = time * 0.6
    orbitRings.forEach((ring, i) => {
      ring.rotation.y = time * (0.5 + i * 0.3) * (i ? -1 : 1)
    })
    const pulse = 0.86 + Math.sin(time * 2.4) * 0.14
    coreLight.intensity = 42 * pulse
    coreShell.scale.setScalar(0.92 + Math.sin(time * 2.4) * 0.06)
    underglow.intensity = 26 * (0.85 + Math.sin(time * 1.7 + 1.2) * 0.15)
    beams.forEach((beam, i) => {
      beam.rotation.y = time * (0.06 + i * 0.02) + i
      beam.material.opacity = 0.03 + Math.sin(time * 0.7 + i) * 0.012
    })
    beacons.forEach((beacon, i) => {
      const blink = Math.sin(time * 2 + beacon.phase)
      beacon.mesh.visible = blink > -0.4
      beacon.mesh.scale.setScalar(0.8 + Math.max(0, blink) * 0.5)
      beacon.mesh.visible = blink > -0.5 && (i % 3 === 0 || blink > 0.2)
    })
    holoMaterial.opacity = 0.42 + Math.sin(time * 3.1) * 0.05 + (Math.random() < 0.01 ? -0.2 : 0)
    holoMaterial2.opacity = 0.34 + Math.sin(time * 2.3 + 2) * 0.05
    moon.target.position.set(0, 0, 0)
  }

  return { update, moon, coreLight, collides, deck }
}
