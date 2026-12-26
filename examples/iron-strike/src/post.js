// HDR post chain: scene -> bright pass -> three blurred mips -> composite.
//
// The scene is rendered linear with no renderer tone mapping. The composite
// applies exposure, ACES, bloom, vignette, grain and the damage grade in one
// place, which keeps the lighting and the grade consistent across materials.

import * as THREE from 'three'

const VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const BRIGHT = /* glsl */`
  uniform sampler2D tScene;
  uniform float threshold, knee;
  varying vec2 vUv;
  void main() {
    vec3 colour = texture2D(tScene, vUv).rgb;
    float luma = max(colour.r, max(colour.g, colour.b));
    float soft = clamp(luma - threshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee + 0.0001);
    float weight = max(soft, luma - threshold) / max(luma, 0.0001);
    gl_FragColor = vec4(colour * weight, 1.0);
  }
`

const BLUR = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform vec2 direction;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
    vec2 o1 = direction * 1.3846153846;
    vec2 o2 = direction * 3.2307692308;
    sum += (texture2D(tDiffuse, vUv + o1).rgb + texture2D(tDiffuse, vUv - o1).rgb) * 0.3162162162;
    sum += (texture2D(tDiffuse, vUv + o2).rgb + texture2D(tDiffuse, vUv - o2).rgb) * 0.0702702703;
    gl_FragColor = vec4(sum, 1.0);
  }
`

const COMPOSITE = /* glsl */`
  uniform sampler2D tScene, tBloom0, tBloom1, tBloom2;
  uniform float exposure, bloomStrength, damage, lowHealth, charge, time, aberration;
  varying vec2 vUv;

  // Narkowicz's ACES fit: cheap, and close enough for a game frame.
  vec3 aces(vec3 x) {
    const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
  }

  void main() {
    vec2 centred = vUv - 0.5;
    float r2 = dot(centred, centred);
    vec2 fringe = centred * (0.25 + r2) * aberration * 0.012;
    vec3 scene = vec3(
      texture2D(tScene, vUv + fringe).r,
      texture2D(tScene, vUv).g,
      texture2D(tScene, vUv - fringe).b
    );
    vec3 bloom =
      texture2D(tBloom0, vUv).rgb * 0.52 +
      texture2D(tBloom1, vUv).rgb * 0.32 +
      texture2D(tBloom2, vUv).rgb * 0.20;
    vec3 colour = scene + bloom * bloomStrength;

    // Charged repulsor bleeds cyan from the edges of the visor.
    colour += charge * smoothstep(0.18, 0.75, length(centred)) * vec3(0.10, 0.34, 0.46);

    // Damage grade: red crush plus a pulse while integrity is critical.
    float hurt = clamp(damage, 0.0, 1.0);
    colour = mix(colour, colour * vec3(1.55, 0.42, 0.38) + vec3(0.05, 0.0, 0.0), hurt * 0.6);
    colour *= 1.0 + lowHealth * (0.04 + 0.05 * sin(time * 7.0));

    float vignette = smoothstep(0.95, 0.24, length(centred) * 1.2);
    colour *= mix(0.5, 1.0, vignette);

    colour *= exposure;
    colour = aces(colour);

    float grain = hash(vUv * 1024.0 + fract(time) * 91.7) - 0.5;
    colour += grain * 0.024 + (hash(vUv * 431.0 + time) - 0.5) / 255.0;
    colour = pow(max(colour, 0.0), vec3(1.0 / 2.2));
    gl_FragColor = vec4(colour, 1.0);
  }
`

export class Post {
  constructor(renderer, options = {}) {
    this.renderer = renderer
    this.threshold = options.threshold ?? 0.82
    this.knee = options.knee ?? 0.32
    this.bloomStrength = options.bloomStrength ?? 1.35
    this.exposure = options.exposure ?? 1.15
    this.aberration = options.aberration ?? 1

    this.width = 2
    this.height = 2

    this.quadScene = new THREE.Scene()
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.geometry = new THREE.PlaneGeometry(2, 2)
    this.quad = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial())
    this.quad.frustumCulled = false
    this.quadScene.add(this.quad)

    this.sceneTarget = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      samples: 4
    })
    this.sceneTarget.texture.colorSpace = THREE.LinearSRGBColorSpace

    this.levels = [0, 1, 2].map(() => {
      const make = () => new THREE.WebGLRenderTarget(2, 2, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false
      })
      return { a: make(), b: make() }
    })

    this.brightMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        threshold: { value: this.threshold },
        knee: { value: this.knee }
      },
      vertexShader: VERTEX,
      fragmentShader: BRIGHT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    })

    this.blurMaterial = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, direction: { value: new THREE.Vector2() } },
      vertexShader: VERTEX,
      fragmentShader: BLUR,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    })

    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.sceneTarget.texture },
        tBloom0: { value: this.levels[0].a.texture },
        tBloom1: { value: this.levels[1].a.texture },
        tBloom2: { value: this.levels[2].a.texture },
        exposure: { value: this.exposure },
        bloomStrength: { value: this.bloomStrength },
        damage: { value: 0 },
        lowHealth: { value: 0 },
        charge: { value: 0 },
        time: { value: 0 },
        aberration: { value: this.aberration }
      },
      vertexShader: VERTEX,
      fragmentShader: COMPOSITE,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    })

    this.renderer.autoClear = false
  }

  setSize(width, height) {
    this.width = Math.max(2, Math.floor(width))
    this.height = Math.max(2, Math.floor(height))
    this.sceneTarget.setSize(this.width, this.height)
    this.levels.forEach((level, index) => {
      const w = Math.max(1, Math.floor(this.width / Math.pow(2, index + 1)))
      const h = Math.max(1, Math.floor(this.height / Math.pow(2, index + 1)))
      level.a.setSize(w, h)
      level.b.setSize(w, h)
    })
  }

  pass(material, target) {
    this.quad.material = material
    this.renderer.setRenderTarget(target)
    this.renderer.render(this.quadScene, this.quadCamera)
  }

  render(scene, camera, params = {}) {
    const renderer = this.renderer
    renderer.setRenderTarget(this.sceneTarget)
    renderer.clear(true, true, true)
    renderer.render(scene, camera)

    // Bright pass at half resolution, then a wide double blur per mip.
    this.brightMaterial.uniforms.tScene.value = this.sceneTarget.texture
    this.pass(this.brightMaterial, this.levels[0].a)

    for (let level = 1; level < this.levels.length; level++) {
      this.brightMaterial.uniforms.tScene.value = this.levels[level - 1].a.texture
      this.pass(this.brightMaterial, this.levels[level].a)
    }

    for (let level = 0; level < this.levels.length; level++) {
      const { a, b } = this.levels[level]
      const width = a.width, height = a.height
      this.blurMaterial.uniforms.tDiffuse.value = a.texture
      this.blurMaterial.uniforms.direction.value.set((1.15 + level * 0.55) / width, 0)
      this.pass(this.blurMaterial, b)
      this.blurMaterial.uniforms.tDiffuse.value = b.texture
      this.blurMaterial.uniforms.direction.value.set(0, (1.15 + level * 0.55) / height)
      this.pass(this.blurMaterial, a)
    }

    const uniforms = this.compositeMaterial.uniforms
    uniforms.time.value = params.time ?? 0
    uniforms.damage.value = params.damage ?? 0
    uniforms.lowHealth.value = params.lowHealth ?? 0
    uniforms.charge.value = params.charge ?? 0
    uniforms.exposure.value = this.exposure * (params.exposure ?? 1)
    uniforms.bloomStrength.value = this.bloomStrength * (params.bloom ?? 1)
    uniforms.aberration.value = this.aberration * (params.aberration ?? 1)

    this.pass(this.compositeMaterial, null)
  }
}
