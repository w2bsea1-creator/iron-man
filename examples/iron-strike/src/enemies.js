// Mirrors the simulation's enemy list onto instanced meshes.
//
// Hull, ring, eye, fins, health bars and plasma bolts are six draw calls for
// the whole wave; the warden gets a small group of its own because it is one
// boss with bespoke weak points.

import * as THREE from 'three'
import { KINDS } from './sim.js'

const CAPACITY = 48
const BOLT_CAPACITY = 220

const object = new THREE.Object3D()
const right = new THREE.Vector3()
const boltForward = new THREE.Vector3(0, 0, 1)
const boltDirection = new THREE.Vector3()
const colour = new THREE.Color()
const flashColour = new THREE.Color(4, 4, 4)
const barColour = new THREE.Color()
const euler = new THREE.Euler()

export class EnemyView {
  constructor(scene) {
    this.scene = scene

    const hull = new THREE.IcosahedronGeometry(1, 1)
    hull.scale(1, 0.62, 1.06)
    this.hull = new THREE.InstancedMesh(
      hull,
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.92, roughness: 0.3, flatShading: true }),
      CAPACITY
    )
    this.hull.castShadow = true
    this.hull.frustumCulled = false
    this.hull.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(this.hull)

    const ring = new THREE.TorusGeometry(1.22, 0.085, 5, 32)
    ring.rotateX(Math.PI / 2)
    this.ring = new THREE.InstancedMesh(
      ring,
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      CAPACITY
    )
    this.ring.frustumCulled = false
    scene.add(this.ring)

    const fin = new THREE.BoxGeometry(1.9, 0.06, 0.34)
    this.fins = new THREE.InstancedMesh(
      fin,
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.34, flatShading: true }),
      CAPACITY
    )
    this.fins.frustumCulled = false
    scene.add(this.fins)

    const eye = new THREE.SphereGeometry(0.3, 12, 8)
    eye.translate(0, 0, 0.78)
    this.eye = new THREE.InstancedMesh(
      eye,
      new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false
      }),
      CAPACITY
    )
    this.eye.frustumCulled = false
    scene.add(this.eye)

    // Health bars, only shown once something has been hit.
    const barGeometry = new THREE.PlaneGeometry(1, 1)
    this.barBack = new THREE.InstancedMesh(
      barGeometry,
      new THREE.MeshBasicMaterial({ color: 0x05090d, transparent: true, opacity: 0.6, depthWrite: false }),
      CAPACITY
    )
    this.barBack.frustumCulled = false
    this.barBack.renderOrder = 4
    scene.add(this.barBack)

    this.barFill = new THREE.InstancedMesh(
      barGeometry,
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false }),
      CAPACITY
    )
    this.barFill.frustumCulled = false
    this.barFill.renderOrder = 5
    scene.add(this.barFill)

    this.parts = [this.hull, this.ring, this.fins, this.eye, this.barBack, this.barFill]
    for (const mesh of this.parts) {
      for (let i = 0; i < CAPACITY; i++) mesh.setColorAt(i, colour.setRGB(0, 0, 0))
    }

    // Plasma bolts.
    const boltGeometry = new THREE.IcosahedronGeometry(1, 1)
    this.bolts = new THREE.InstancedMesh(
      boltGeometry,
      new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false
      }),
      BOLT_CAPACITY
    )
    this.bolts.frustumCulled = false
    for (let i = 0; i < BOLT_CAPACITY; i++) this.bolts.setColorAt(i, colour.setRGB(0, 0, 0))
    scene.add(this.bolts)

    this.boltTint = {
      scout: new THREE.Color(0.35, 1.8, 3.2),
      gunner: new THREE.Color(3.4, 0.9, 0.35),
      heavy: new THREE.Color(1.9, 0.55, 3.2),
      warden: new THREE.Color(3.6, 1.3, 0.25)
    }

    // The warden.
    this.boss = new THREE.Group()
    this.boss.visible = false
    const bossHull = new THREE.Mesh(
      new THREE.IcosahedronGeometry(4.2, 1),
      new THREE.MeshStandardMaterial({ color: 0x2a2228, metalness: 0.95, roughness: 0.28, flatShading: true })
    )
    bossHull.scale.set(1.2, 0.6, 1)
    bossHull.castShadow = true
    this.boss.add(bossHull)
    this.bossCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.1, 0.25) })
    )
    this.bossCore.position.z = 0.5
    this.boss.add(this.bossCore)
    this.bossWeak = []
    for (const side of [-1, 1]) {
      const weak = new THREE.Mesh(
        new THREE.SphereGeometry(1.15, 20, 14),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.5, 0.4) })
      )
      weak.position.set(side * 3.1, 0.7, 0)
      this.boss.add(weak)
      this.bossWeak.push(weak)
      const cage = new THREE.Mesh(
        new THREE.TorusGeometry(1.4, 0.07, 6, 28),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.8, 0.25) })
      )
      cage.position.copy(weak.position)
      this.boss.add(cage)
    }
    this.bossRing = new THREE.Mesh(
      new THREE.TorusGeometry(5.4, 0.16, 6, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.4, 1.6, 2.4), transparent: true, opacity: 0.75,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    )
    this.bossRing.rotation.x = 1.15
    this.boss.add(this.bossRing)
    scene.add(this.boss)
  }

  sync(sim, camera, time) {
    let index = 0
    let bossEnemy = null
    for (const enemy of sim.enemies) {
      if (!enemy.alive || index >= CAPACITY) continue
      const cfg = enemy.cfg
      const scale = cfg.boss ? 1 : cfg.scale
      const flash = enemy.flash
      const pulse = 1 + Math.sin(time * 3 + enemy.phase) * 0.02

      // Hull.
      object.position.copy(enemy.pos)
      object.quaternion.setFromEuler(euler.set(0, enemy.yaw, enemy.roll, 'YXZ'))
      object.scale.setScalar(cfg.radius / 1.0 * 0.98 * pulse)
      object.updateMatrix()
      this.hull.setMatrixAt(index, object.matrix)
      colour.setRGB(cfg.colour[0], cfg.colour[1], cfg.colour[2]).multiplyScalar(0.85)
      if (flash > 0) colour.lerp(flashColour, Math.min(1, flash))
      this.hull.setColorAt(index, colour)

      // Glowing ring, spinning.
      object.position.copy(enemy.pos)
      object.quaternion.setFromEuler(euler.set(
        Math.sin(time * 0.8 + enemy.phase) * 0.18, enemy.yaw, enemy.spin, 'YXZ'
      ))
      object.scale.setScalar(cfg.radius * 0.98)
      object.updateMatrix()
      this.ring.setMatrixAt(index, object.matrix)
      colour.setRGB(cfg.colour[0], cfg.colour[1], cfg.colour[2]).multiplyScalar(2.4)
      if (flash > 0) colour.lerp(flashColour, Math.min(1, flash) * 0.8)
      this.ring.setColorAt(index, colour)

      // Fins sit in the hull's frame.
      object.position.copy(enemy.pos)
      object.position.y += cfg.radius * 0.25
      object.quaternion.setFromEuler(euler.set(0, enemy.yaw, enemy.roll, 'YXZ'))
      object.scale.setScalar(cfg.radius * 0.78)
      object.updateMatrix()
      this.fins.setMatrixAt(index, object.matrix)
      colour.setRGB(cfg.colour[0], cfg.colour[1], cfg.colour[2]).multiplyScalar(0.5)
      if (flash > 0) colour.lerp(flashColour, flash)
      this.fins.setColorAt(index, colour)

      // Eye brightens while the drone is charging a shot.
      object.position.copy(enemy.pos)
      object.quaternion.setFromEuler(euler.set(0, enemy.yaw, 0, 'YXZ'))
      object.scale.setScalar(cfg.radius * (enemy.aim > 0 ? 1.5 : 1))
      object.updateMatrix()
      this.eye.setMatrixAt(index, object.matrix)
      const heat = enemy.aim > 0 ? 1 : 0
      colour.setRGB(2.6 + heat * 3, 0.55 + heat * 0.9, 0.3).multiplyScalar(0.9 + Math.sin(time * 12 + enemy.phase) * 0.1)
      this.eye.setColorAt(index, colour)

      // Billboards for the health bar.
      const ratio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp))
      const showBar = ratio < 0.999
      const barWidth = cfg.radius * 2.4
      right.set(1, 0, 0).applyQuaternion(camera.quaternion)
      object.position.copy(enemy.pos)
      object.position.y += cfg.radius + 0.85
      object.quaternion.copy(camera.quaternion)
      object.scale.set(showBar ? barWidth : 0, showBar ? 0.11 : 0, 1)
      object.updateMatrix()
      this.barBack.setMatrixAt(index, object.matrix)
      this.barBack.setColorAt(index, colour.setRGB(0.02, 0.03, 0.05))

      object.position.copy(enemy.pos)
      object.position.y += cfg.radius + 0.85
      object.position.addScaledVector(right, -barWidth * (1 - ratio) * 0.5)
      object.quaternion.copy(camera.quaternion)
      object.scale.set(showBar ? barWidth * ratio : 0, showBar ? 0.075 : 0, 1)
      object.updateMatrix()
      this.barFill.setMatrixAt(index, object.matrix)
      barColour.setRGB(1 - ratio * 0.7, 0.15 + ratio * 0.75, 0.18).multiplyScalar(2.2)
      this.barFill.setColorAt(index, barColour)

      if (cfg.boss) bossEnemy = enemy
      index++
    }

    // Park unused instances far below the roof.
    for (let i = index; i < CAPACITY; i++) {
      object.position.set(0, -999, 0)
      object.quaternion.identity()
      object.scale.setScalar(0)
      object.updateMatrix()
      for (const mesh of this.parts) mesh.setMatrixAt(i, object.matrix)
    }
    for (const mesh of this.parts) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }

    if (bossEnemy) {
      this.boss.visible = true
      this.boss.position.copy(bossEnemy.pos)
      this.boss.rotation.set(Math.sin(time * 0.7) * 0.06, bossEnemy.yaw, Math.sin(time * 0.5) * 0.05)
      this.bossRing.rotation.y = time * 0.6
      this.bossRing.rotation.z = Math.sin(time * 0.4) * 0.2
      const charge = bossEnemy.aim > 0 ? 1.6 : 1
      this.bossCore.scale.setScalar(charge)
      this.bossWeak.forEach((weak, i) => {
        weak.scale.setScalar(1 + Math.sin(time * 4 + i) * 0.07)
        weak.material.color.setRGB(5, 1.5 + (bossEnemy.hp / bossEnemy.maxHp) * 0.8, 0.4)
      })
    } else {
      this.boss.visible = false
    }

    // Plasma bolts, stretched along their travel direction.
    let boltIndex = 0
    for (const bolt of sim.bolts) {
      if (boltIndex >= BOLT_CAPACITY) break
      boltDirection.set(bolt.vx, bolt.vy, bolt.vz).normalize()
      object.position.set(bolt.x, bolt.y, bolt.z)
      object.quaternion.setFromUnitVectors(boltForward, boltDirection)
      object.scale.set(bolt.radius, bolt.radius, bolt.radius * 3.6)
      object.updateMatrix()
      this.bolts.setMatrixAt(boltIndex, object.matrix)
      colour.copy(this.boltTint[bolt.kind] ?? this.boltTint.scout)
        .multiplyScalar(0.85 + Math.sin(time * 20 + boltIndex) * 0.15)
      this.bolts.setColorAt(boltIndex, colour)
      boltIndex++
    }
    for (let i = boltIndex; i < BOLT_CAPACITY; i++) {
      object.position.set(0, -999, 0)
      object.scale.setScalar(0)
      object.updateMatrix()
      this.bolts.setMatrixAt(i, object.matrix)
    }
    this.bolts.instanceMatrix.needsUpdate = true
    if (this.bolts.instanceColor) this.bolts.instanceColor.needsUpdate = true

    return bossEnemy
  }

  // A doomed drone's colours, for the wreck and kill effects.
  static tint(kind) {
    const cfg = KINDS[kind]
    return new THREE.Color(cfg.colour[0], cfg.colour[1], cfg.colour[2])
  }
}
