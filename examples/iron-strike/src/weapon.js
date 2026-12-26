// First-person repulsor gauntlet. Parented to the camera so it inherits the
// view exactly, with a spring kick, walk bob and a palm that goes from cold
// cyan to an angry orange as the core heats up.

import * as THREE from 'three'

function flashTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.28, 'rgba(180,246,255,0.85)')
  gradient.addColorStop(0.62, 'rgba(60,180,255,0.22)')
  gradient.addColorStop(1, 'rgba(20,60,120,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const cool = new THREE.Color(0x5fe9ff)
const hot = new THREE.Color(0xff8b2e)
const glow = new THREE.Color()

export class Gauntlet {
  constructor(camera) {
    this.root = new THREE.Group()
    this.base = new THREE.Vector3(0.34, -0.31, -0.6)
    this.root.position.copy(this.base)
    camera.add(this.root)

    const red = new THREE.MeshStandardMaterial({ color: 0x9d1520, metalness: 0.85, roughness: 0.26, flatShading: true })
    const gold = new THREE.MeshStandardMaterial({ color: 0xd99a2b, metalness: 1, roughness: 0.22, flatShading: true })
    const dark = new THREE.MeshStandardMaterial({ color: 0x22262e, metalness: 0.8, roughness: 0.45 })

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.5), red)
    forearm.position.z = 0.06
    this.root.add(forearm)

    const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.18, 0.16), red)
    wrist.position.z = -0.2
    this.root.add(wrist)

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), red)
    plate.position.set(0, 0.01, 0.34)
    this.root.add(plate)

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.03, 0.22), gold)
    trim.position.set(0, 0.09, 0.3)
    this.root.add(trim)

    const band = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.035, 0.05), gold)
    band.position.set(0, 0, -0.1)
    this.root.add(band)

    const ventL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.28), dark)
    ventL.position.set(-0.09, 0.04, 0.06)
    this.root.add(ventL)
    const ventR = ventL.clone()
    ventR.position.x = 0.09
    this.root.add(ventR)

    for (let i = 0; i < 3; i++) {
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.1), gold)
      knuckle.position.set(-0.055 + i * 0.055, 0.075, -0.26)
      this.root.add(knuckle)
    }

    // Palm repulsor.
    this.palmMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x6ff0ff) })
    const palm = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.05, 24), this.palmMaterial)
    palm.rotation.x = Math.PI / 2
    palm.position.z = -0.245
    this.root.add(palm)

    this.ringMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9ffbff) })
    this.palmRing = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.014, 6, 26), this.ringMaterial)
    this.palmRing.position.z = -0.255
    this.root.add(this.palmRing)

    this.flashMaterial = new THREE.MeshBasicMaterial({
      map: flashTexture(), transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, opacity: 0
    })
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), this.flashMaterial)
    this.flash.position.z = -0.3
    this.flash.scale.setScalar(0.4)
    this.root.add(this.flash)

    this.chargeMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x7df4ff), transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
    this.charge = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), this.chargeMaterial)
    this.charge.position.z = -0.3
    this.charge.scale.setScalar(0.001)
    this.root.add(this.charge)
    this.chargeHalo = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 28), new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x64e6ff), transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    }))
    this.chargeHalo.position.z = -0.32
    this.root.add(this.chargeHalo)

    this.root.traverse(child => { child.frustumCulled = false })

    this.kick = 0
    this.flashTime = 0
    this.sway = new THREE.Vector2()
  }

  setCamera(camera) {
    camera.add(this.root)
  }

  fire(strength = 1) {
    this.kick = Math.min(1.4, this.kick + strength)
    this.flashTime = 0.075
    this.flash.rotation.z = Math.random() * Math.PI
    this.flash.scale.setScalar(0.5 + Math.random() * 0.5)
  }

  update(dt, state) {
    const { time, heat, charge, overheated, moving, sprint, look } = state
    this.kick = Math.max(0, this.kick - dt * 7.5)
    this.flashTime = Math.max(0, this.flashTime - dt)

    // Idle and walk motion.
    const bob = Math.sin(time * (sprint > 0.4 ? 9 : 6)) * 0.008 * moving
    const sway = Math.sin(time * 3.4) * 0.004
    this.sway.x += ((look?.x ?? 0) - this.sway.x) * Math.min(1, dt * 9)
    this.sway.y += ((look?.y ?? 0) - this.sway.y) * Math.min(1, dt * 9)

    const target = this.base.clone()
    target.x += sway + this.sway.x * 0.04 - charge * 0.11
    target.y += bob + this.sway.y * 0.03 + charge * 0.045
    target.z += this.kick * 0.075

    this.root.position.lerp(target, Math.min(1, dt * 18))
    this.root.rotation.x = -this.kick * 0.16 + this.sway.y * 0.02
    this.root.rotation.z = this.sway.x * 0.012 - charge * 0.05
    this.root.rotation.y = Math.sin(time * 1.6) * 0.012 - this.sway.x * 0.02

    // Heat colour and bloom.
    const heatRatio = Math.max(0, Math.min(1, heat / 100))
    glow.copy(cool).lerp(hot, heatRatio)
    const flicker = overheated ? 0.7 + Math.random() * 0.6 : 1
    this.palmMaterial.color.copy(glow).multiplyScalar((2.6 + heatRatio * 3.4) * flicker)
    this.ringMaterial.color.copy(glow).multiplyScalar((2.2 + heatRatio * 4.5) * flicker)

    // Muzzle flash.
    this.flashMaterial.opacity = this.flashTime > 0 ? this.flashTime / 0.075 : 0
    this.flash.scale.setScalar(0.45 + this.flashTime * 4)

    // Charged shot orb.
    const orb = Math.max(0.0001, charge)
    this.charge.scale.setScalar(orb * 1.35)
    this.chargeMaterial.opacity = 0.35 + orb * 0.65
    this.chargeMaterial.color.setRGB(0.4 + orb, 0.85 + orb * 0.5, 1).multiplyScalar(1.8 + orb * 2.4)
    this.chargeHalo.scale.setScalar(0.4 + orb * 1.6)
    this.chargeHalo.rotation.z = time * 3
    this.chargeHalo.material.opacity = orb * 0.7
    this.charge.visible = charge > 0.01
    this.chargeHalo.visible = charge > 0.01
  }
}
