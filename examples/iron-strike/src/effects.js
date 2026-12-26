// Pooled particle and flash effects. Sparks, debris, explosions, shock rings
// and tracers are each a single instanced draw call, so a busy wave does not
// fragment the frame.

import * as THREE from 'three'

const SPARKS = 460
const DEBRIS = 220
const TRACERS = 24
const BLASTS = 8
const RINGS = 10

const tmpObject = new THREE.Object3D()
const tmpVector = new THREE.Vector3()
const tmpQuaternion = new THREE.Quaternion()
const forward = new THREE.Vector3(0, 0, 1)

export class Effects {
  constructor(scene) {
    this.scene = scene
    this.time = 0

    // Sparks: additive octahedra, no per-particle draw call.
    this.sparkMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.06, 0),
      new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
      }),
      SPARKS
    )
    this.sparkMesh.frustumCulled = false
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    const sparkColour = new THREE.Color()
    for (let i = 0; i < SPARKS; i++) this.sparkMesh.setColorAt(i, sparkColour.setRGB(0, 0, 0))
    scene.add(this.sparkMesh)
    this.sparks = Array.from({ length: SPARKS }, () => ({
      life: 0, max: 1, size: 1,
      p: new THREE.Vector3(), v: new THREE.Vector3(), c: new THREE.Color()
    }))
    this.sparkCursor = 0

    // Debris: lit tetrahedra that bounce off the deck.
    this.debrisMesh = new THREE.InstancedMesh(
      new THREE.TetrahedronGeometry(0.13, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.42, flatShading: true }),
      DEBRIS
    )
    this.debrisMesh.frustumCulled = false
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.debrisMesh.castShadow = true
    for (let i = 0; i < DEBRIS; i++) this.debrisMesh.setColorAt(i, sparkColour.setRGB(0, 0, 0))
    scene.add(this.debrisMesh)
    this.debris = Array.from({ length: DEBRIS }, () => ({
      life: 0, max: 1, size: 1,
      p: new THREE.Vector3(), v: new THREE.Vector3(),
      axis: new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize(),
      spin: 0, c: new THREE.Color()
    }))
    this.debrisCursor = 0

    // Tracers.
    this.tracers = []
    const tracerGeometry = new THREE.BoxGeometry(1, 1, 1)
    for (let i = 0; i < TRACERS; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
      const mesh = new THREE.Mesh(tracerGeometry, material)
      mesh.visible = false
      mesh.frustumCulled = false
      scene.add(mesh)
      this.tracers.push({ mesh, life: 0, max: 1 })
    }
    this.tracerCursor = 0

    // Explosion shells share one fresnel shader.
    this.blasts = []
    for (let i = 0; i < BLASTS; i++) {
      const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: {
          colour: { value: new THREE.Color(1, 0.6, 0.2) },
          alpha: { value: 0 },
          time: { value: 0 }
        },
        vertexShader: /* glsl */`
          varying vec3 vNormalW; varying vec3 vViewDir;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - world.xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */`
          uniform vec3 colour; uniform float alpha; uniform float time;
          varying vec3 vNormalW; varying vec3 vViewDir;
          void main() {
            float rim = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 1.7);
            float flicker = 0.85 + 0.15 * sin(time * 42.0);
            gl_FragColor = vec4(colour * (0.6 + rim * 2.4) * flicker, (0.18 + rim * 0.9) * alpha);
          }`
      })
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), material)
      mesh.visible = false
      mesh.frustumCulled = false
      scene.add(mesh)
      this.blasts.push({ mesh, life: 0, max: 1, size: 1 })
    }
    this.blastCursor = 0

    // Ground shock rings.
    this.rings = []
    for (let i = 0; i < RINGS; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0x9fe8ff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      })
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 64), material)
      mesh.rotation.x = -Math.PI / 2
      mesh.visible = false
      mesh.frustumCulled = false
      scene.add(mesh)
      this.rings.push({ mesh, life: 0, max: 1, size: 1 })
    }
    this.ringCursor = 0

    // One shared light sells the flash without a light per particle.
    this.flash = new THREE.PointLight(0xffd8a8, 0, 26, 2)
    scene.add(this.flash)
    this.flashLife = 0
  }

  sparkAt(position, normal, count, colour, speed = 9) {
    const base = new THREE.Color(colour)
    for (let i = 0; i < count; i++) {
      const slot = this.sparks[this.sparkCursor]
      this.sparkCursor = (this.sparkCursor + 1) % SPARKS
      slot.p.copy(position)
      tmpVector.set(
        normal.x + (Math.random() - 0.5) * 1.5,
        normal.y + (Math.random() - 0.5) * 1.5,
        normal.z + (Math.random() - 0.5) * 1.5
      ).normalize().multiplyScalar(speed * (0.35 + Math.random()))
      slot.v.copy(tmpVector)
      slot.life = slot.max = 0.22 + Math.random() * 0.4
      slot.size = 0.55 + Math.random() * 0.9
      slot.c.copy(base).multiplyScalar(1.6 + Math.random())
    }
  }

  debrisAt(position, count, colour, speed = 7) {
    const base = new THREE.Color(colour)
    for (let i = 0; i < count; i++) {
      const slot = this.debris[this.debrisCursor]
      this.debrisCursor = (this.debrisCursor + 1) % DEBRIS
      slot.p.copy(position)
      slot.v.set(
        (Math.random() - 0.5) * 2,
        Math.random() * 1.4 + 0.2,
        (Math.random() - 0.5) * 2
      ).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.9))
      slot.life = slot.max = 1.1 + Math.random() * 1.4
      slot.size = 0.6 + Math.random() * 1.1
      slot.spin = (Math.random() - 0.5) * 14
      slot.angle = 0
      slot.c.copy(base)
    }
  }

  tracer(from, to, colour = 0x8cffe8, width = 0.05) {
    const slot = this.tracers[this.tracerCursor]
    this.tracerCursor = (this.tracerCursor + 1) % TRACERS
    tmpVector.subVectors(to, from)
    const length = tmpVector.length()
    if (length < 0.01) return
    tmpVector.divideScalar(length)
    slot.mesh.position.copy(from).addScaledVector(tmpVector, length / 2)
    tmpQuaternion.setFromUnitVectors(forward, tmpVector)
    slot.mesh.quaternion.copy(tmpQuaternion)
    slot.mesh.scale.set(width, width, length)
    slot.mesh.material.color.set(colour).multiplyScalar(3.4)
    slot.mesh.material.opacity = 0.95
    slot.mesh.visible = true
    slot.life = slot.max = 0.07
  }

  blast(position, size, colour = 0xffa447, ring = true) {
    const slot = this.blasts[this.blastCursor]
    this.blastCursor = (this.blastCursor + 1) % BLASTS
    slot.mesh.position.copy(position)
    slot.mesh.scale.setScalar(size * 0.35)
    slot.mesh.material.uniforms.colour.value.set(colour).multiplyScalar(2.2)
    slot.mesh.material.uniforms.alpha.value = 1
    slot.mesh.material.uniforms.time.value = 0
    slot.mesh.visible = true
    slot.life = slot.max = 0.6
    slot.size = size
    if (ring) this.shockRing(position, size * 1.5, colour)
    this.flash.position.copy(position)
    this.flash.color.set(colour)
    this.flash.intensity = 90 * size
    this.flashLife = 0.22
  }

  shockRing(position, size, colour = 0xffc07a) {
    const slot = this.rings[this.ringCursor]
    this.ringCursor = (this.ringCursor + 1) % RINGS
    slot.mesh.position.set(position.x, Math.max(0.06, position.y), position.z)
    slot.mesh.scale.setScalar(size * 0.35)
    slot.mesh.material.color.set(colour).multiplyScalar(2.6)
    slot.mesh.material.opacity = 0.85
    slot.mesh.visible = true
    slot.life = slot.max = 0.55
    slot.size = size
  }

  muzzle(position, colour = 0x9df0ff, strength = 1) {
    this.flash.position.copy(position)
    this.flash.color.set(colour)
    this.flash.intensity = 26 * strength
    this.flashLife = 0.07
  }

  update(dt) {
    this.time += dt
    this.flashLife -= dt
    if (this.flashLife <= 0) this.flash.intensity = 0

    for (let i = 0; i < SPARKS; i++) {
      const slot = this.sparks[i]
      if (slot.life <= 0) {
        tmpObject.position.set(0, -999, 0)
        tmpObject.scale.setScalar(0)
        tmpObject.updateMatrix()
        this.sparkMesh.setMatrixAt(i, tmpObject.matrix)
        continue
      }
      slot.life -= dt
      slot.v.y -= 16 * dt
      slot.v.multiplyScalar(1 - 2.4 * dt)
      slot.p.addScaledVector(slot.v, dt)
      const k = Math.max(0, slot.life / slot.max)
      tmpObject.position.copy(slot.p)
      tmpObject.rotation.set(slot.p.x * 3, slot.p.y * 3, slot.p.z * 3)
      tmpObject.scale.setScalar(slot.size * k)
      tmpObject.updateMatrix()
      this.sparkMesh.setMatrixAt(i, tmpObject.matrix)
      this.sparkMesh.setColorAt(i, slot.c.clone().multiplyScalar(k))
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true

    for (let i = 0; i < DEBRIS; i++) {
      const slot = this.debris[i]
      if (slot.life <= 0) {
        tmpObject.position.set(0, -999, 0)
        tmpObject.scale.setScalar(0)
        tmpObject.updateMatrix()
        this.debrisMesh.setMatrixAt(i, tmpObject.matrix)
        continue
      }
      slot.life -= dt
      slot.v.y -= 22 * dt
      slot.p.addScaledVector(slot.v, dt)
      if (slot.p.y < 0.13) {
        slot.p.y = 0.13
        slot.v.y = Math.abs(slot.v.y) * 0.32
        slot.v.x *= 0.72
        slot.v.z *= 0.72
        slot.spin *= 0.7
      }
      tmpVector.copy(slot.p)
      if (tmpVector.length() > 400) slot.life = 0
      slot.angle += slot.spin * dt
      tmpQuaternion.setFromAxisAngle(slot.axis, slot.angle)
      const k = Math.max(0, Math.min(1, slot.life / 0.6))
      tmpObject.position.copy(slot.p)
      tmpObject.quaternion.copy(tmpQuaternion)
      tmpObject.scale.setScalar(slot.size * k)
      tmpObject.updateMatrix()
      this.debrisMesh.setMatrixAt(i, tmpObject.matrix)
      this.debrisMesh.setColorAt(i, slot.c)
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true

    for (const tracer of this.tracers) {
      if (tracer.life <= 0) continue
      tracer.life -= dt
      tracer.mesh.material.opacity = Math.max(0, tracer.life / tracer.max) * 0.95
      if (tracer.life <= 0) tracer.mesh.visible = false
    }

    for (const blast of this.blasts) {
      if (blast.life <= 0) continue
      blast.life -= dt
      const k = 1 - Math.max(0, blast.life / blast.max)
      blast.mesh.scale.setScalar(blast.size * (0.3 + k * 1.25))
      blast.mesh.material.uniforms.alpha.value = (1 - k) * 1.15
      blast.mesh.material.uniforms.time.value = this.time
      if (blast.life <= 0) blast.mesh.visible = false
    }

    for (const ring of this.rings) {
      if (ring.life <= 0) continue
      ring.life -= dt
      const k = 1 - Math.max(0, ring.life / ring.max)
      ring.mesh.scale.setScalar(ring.size * (0.25 + k * 1.6))
      ring.mesh.material.opacity = (1 - k) * 0.8
      if (ring.life <= 0) ring.mesh.visible = false
    }
  }
}
