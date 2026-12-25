import * as THREE from './vendor/three.module.js';

const $ = id => document.getElementById(id);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const lerp = (a,b,t)=>a+(b-a)*t;
const rand = (a,b)=>a+Math.random()*(b-a);
const pad2 = n=>String(n).padStart(2,'0');
function fmtTime(s){s=Math.floor(s);return pad2(Math.floor(s/3600))+':'+pad2(Math.floor(s/60)%60)+':'+pad2(s%60)}
function fmtTimeShort(s){s=Math.floor(s);return pad2(Math.floor(s/60))+':'+pad2(s%60)}
const V3 = (x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);

/* ============================ SUITS ============================ */
const SUITS = [
 {name:'TITAN PRIME', mark:'MARK I', cls:'Balanced', desc:'The definitive all-rounder. Tuned repulsors, balanced thrusters and armor that shrugs off a skyline.', main:0xc8102e, second:0xf3c34b, dark:0x2b2f36, glow:0x9beaff, topSpeed:367, impact:1.00, boost:6.1, armor:100, agility:72, speed:56, accel:95},
 {name:'VELOCITY', mark:'MARK II', cls:'Interceptor', desc:'A missile with a pilot. Featherweight frame, overclocked turbines — built to outrun its own shockwave.', main:0xb91c2d, second:0xd7dde6, dark:0x1f242c, glow:0x7dd3fc, topSpeed:429, impact:0.82, boost:5.2, armor:78, agility:96, speed:70, accel:125},
 {name:'WARHAMMER', mark:'MARK III', cls:'Assault', desc:'Slow to launch, impossible to stop. Siege-grade plating turns every landing into a demolition event.', main:0x3f4652, second:0xc8102e, dark:0x14181f, glow:0xffd166, topSpeed:318, impact:1.55, boost:4.8, armor:150, agility:44, speed:46, accel:85},
 {name:'STEALTH', mark:'MARK IV', cls:'Night Ops', desc:'Radar-black composite and a whisper mode for the turbines. The skyline never sees it coming.', main:0x11151c, second:0x2dd4bf, dark:0x05070a, glow:0x2dd4bf, topSpeed:391, impact:0.95, boost:6.8, armor:86, agility:90, speed:62, accel:115},
 {name:'NOVA', mark:'MARK V', cls:'Solar', desc:'Gold-titanium ceremonial frame with solar-fed cells. Longer boosts, brighter skies.', main:0xd4a017, second:0xf5f0dc, dark:0x3a2f14, glow:0xfff3b0, topSpeed:384, impact:1.08, boost:9.4, armor:104, agility:78, speed:60, accel:102},
 {name:'JUGGERNAUT', mark:'MARK VI', cls:'Heavy', desc:'Proof against tank fire and bad decisions. Maximum impact on anything it touches — including the ground.', main:0x9f1d2e, second:0x232830, dark:0x0d1015, glow:0xffb703, topSpeed:296, impact:1.9, boost:4.4, armor:185, agility:36, speed:42, accel:78},
 {name:'SKYGUARD', mark:'MARK VII', cls:'Rescue', desc:'Search-and-rescue configuration with reinforced shielding. Built to arrive fast and leave slower, carrying everyone.', main:0x1d4ed8, second:0xe2e8f0, dark:0x17233b, glow:0xa5f3fc, topSpeed:375, impact:1.12, boost:7.2, armor:128, agility:70, speed:55, accel:94},
 {name:'PHANTOM', mark:'MARK VIII', cls:'Agility', desc:'Holographic sheen, gyroscopic frame. It does not fly through the city — it threads it.', main:0xe8e6f0, second:0x7c3aed, dark:0x4c1d95, glow:0xc4b5fd, topSpeed:412, impact:0.9, boost:7.8, armor:82, agility:100, speed:66, accel:132},
 {name:'SOLARIS', mark:'MARK IX', cls:'Cosmic', desc:'Prototype cosmic frame from beyond the sky ceiling. Absurd boost endurance. Do not ask how it flies.', main:0xea580c, second:0xfbbf24, dark:0x431407, glow:0xfde68a, topSpeed:448, impact:1.24, boost:11.2, armor:112, agility:84, speed:74, accel:118},
];

/* ============================ SETTINGS + STATS ============================ */
const defaultSettings = {quality:'balanced', renderScale:100, shadows:true, aa:true, reflections:true, contact:true, bloom:true, fps:true, adaptive:true, clouds:'normal', volMaster:100, volAmbience:100, volFlight:100, volEffects:100, volInterface:100, mute:false, invertY:false, sensitivity:100, deadzone:16};
let settings = {...defaultSettings};
try{ const s = JSON.parse(localStorage.getItem('sea-steelskies-settings-v1')); if(s) settings = {...defaultSettings, ...s}; }catch(e){}
function saveSettings(){ try{localStorage.setItem('sea-steelskies-settings-v1', JSON.stringify(settings))}catch(e){} }

const defaultStats = {flightKm:0, runKm:0, topSpeed:0, peakAlt:0, longestFlight:0, timePlayed:0, damageArea:0, collapses:0, carsDamaged:0, lightsDown:0, enemies:0, incidents:0, rings:0, bestScore:0};
let lifetime = {...defaultStats};
try{ const s = JSON.parse(localStorage.getItem('sea-steelskies-stats-v1')); if(s) lifetime = {...defaultStats, ...s}; }catch(e){}
function saveStats(){ lifetime.bestScore = Math.max(lifetime.bestScore, run.score); try{localStorage.setItem('sea-steelskies-stats-v1', JSON.stringify(lifetime))}catch(e){} }

/* ============================ AUDIO (synthesised, no assets) ============================ */
const AudioSys = {
  ctx:null, gains:{}, windGain:null, windFilter:null, turbGain:null, turbOsc:null, beamOsc:null, beamGain:null,
  init(){
    if(this.ctx) { if(this.ctx.state==='suspended') this.ctx.resume(); return; }
    try{
      const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return;
      this.ctx = new AC();
      const master = this.ctx.createGain(); master.connect(this.ctx.destination); this.gains.master = master;
      for(const ch of ['amb','flight','fx','ui']){ const g=this.ctx.createGain(); g.connect(master); this.gains[ch]=g; }
      // wind loop
      const len = this.ctx.sampleRate*2, buf = this.ctx.createBuffer(1,len,this.ctx.sampleRate), d = buf.getChannelData(0);
      for(let i=0;i<len;i++) d[i]=Math.random()*2-1;
      const wind = this.ctx.createBufferSource(); wind.buffer=buf; wind.loop=true;
      const wf = this.ctx.createBiquadFilter(); wf.type='bandpass'; wf.frequency.value=480; wf.Q.value=0.6;
      this.windGain = this.ctx.createGain(); this.windGain.gain.value=0;
      wind.connect(wf).connect(this.windGain).connect(this.gains.amb); wind.start();
      this.windFilter = wf;
      // turbine hum
      const osc = this.ctx.createOscillator(); osc.type='sawtooth'; osc.frequency.value=52;
      const tf = this.ctx.createBiquadFilter(); tf.type='lowpass'; tf.frequency.value=320;
      this.turbGain = this.ctx.createGain(); this.turbGain.gain.value=0;
      osc.connect(tf).connect(this.turbGain).connect(this.gains.flight); osc.start(); this.turbOsc=osc;
      this.applyVolumes();
    }catch(e){}
  },
  applyVolumes(){
    if(!this.ctx) return;
    const m = settings.mute?0:settings.volMaster/100;
    this.gains.master.gain.setTargetAtTime(m, this.ctx.currentTime, 0.05);
    this.gains.amb.gain.value = settings.volAmbience/100;
    this.gains.flight.gain.value = settings.volFlight/100;
    this.gains.fx.gain.value = settings.volEffects/100;
    this.gains.ui.gain.value = settings.volInterface/100;
  },
  tone(freq,dur,type='sine',vol=0.2,channel='fx',slideTo=null){
    if(!this.ctx) return;
    const t=this.ctx.currentTime, o=this.ctx.createOscillator(), g=this.ctx.createGain();
    o.type=type; o.frequency.setValueAtTime(freq,t);
    if(slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20,slideTo), t+dur);
    g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
    o.connect(g).connect(this.gains[channel]); o.start(t); o.stop(t+dur+0.02);
  },
  noise(dur,vol=0.3,channel='fx',freq=1000){
    if(!this.ctx) return;
    const t=this.ctx.currentTime, len=Math.max(1,(this.ctx.sampleRate*dur)|0), buf=this.ctx.createBuffer(1,len,this.ctx.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*(1-i/len);
    const src=this.ctx.createBufferSource(); src.buffer=buf;
    const f=this.ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=freq;
    const g=this.ctx.createGain(); g.gain.value=vol;
    src.connect(f).connect(g).connect(this.gains[channel]); src.start(t);
  },
  shoot(){ this.tone(880,0.14,'square',0.10,'fx',180); },
  rail(){ this.tone(1400,0.3,'sawtooth',0.16,'fx',90); this.noise(0.18,0.12,'fx',4000); },
  missile(){ this.noise(0.4,0.16,'fx',1800); this.tone(300,0.35,'sawtooth',0.08,'fx',700); },
  explosion(big=false){ this.noise(big?0.9:0.45, big?0.5:0.3,'fx',big?500:900); this.tone(big?70:120, big?0.7:0.35,'sine',0.35,'fx',34); },
  emp(){ this.tone(1200,0.5,'sine',0.22,'fx',60); this.noise(0.4,0.18,'fx',2500); },
  ring(){ this.tone(880,0.18,'sine',0.18,'ui'); setTimeout(()=>this.tone(1320,0.28,'sine',0.18,'ui'),90); },
  powerup(){ this.tone(620,0.12,'sine',0.15,'ui',990); },
  ui(){ this.tone(660,0.07,'sine',0.10,'ui',880); },
  uiBack(){ this.tone(520,0.08,'sine',0.10,'ui',340); },
  dodge(){ this.noise(0.25,0.18,'flight',2200); },
  hurt(){ this.tone(160,0.18,'square',0.16,'fx',70); this.noise(0.15,0.15,'fx',700); },
  trick(){ this.tone(500,0.3,'triangle',0.14,'flight',1150); },
  launchSound(){ this.noise(0.8,0.22,'flight',1200); this.tone(180,0.7,'sawtooth',0.12,'flight',520); },
  setBeam(on){
    if(!this.ctx) return;
    if(on && !this.beamOsc){
      const o=this.ctx.createOscillator(); o.type='sawtooth'; o.frequency.value=84;
      const g=this.ctx.createGain(); g.gain.value=0.07;
      const f=this.ctx.createBiquadFilter(); f.type='bandpass'; f.frequency.value=900; f.Q.value=2;
      o.connect(f).connect(g).connect(this.gains.fx); o.start(); this.beamOsc=o; this.beamGain=g;
    } else if(!on && this.beamOsc){
      try{this.beamOsc.stop()}catch(e){} this.beamOsc=null; this.beamGain=null;
    }
  },
  updateFlight(speedNorm, thrust, dt){
    if(!this.ctx) return;
    const t=this.ctx.currentTime;
    if(this.windGain) this.windGain.gain.setTargetAtTime(clamp(speedNorm*0.24 + thrust*0.05,0,0.3), t, 0.1);
    if(this.windFilter) this.windFilter.frequency.setTargetAtTime(380+speedNorm*700, t, 0.1);
    if(this.turbGain) this.turbGain.gain.setTargetAtTime(thrust*0.10 + speedNorm*0.03, t, 0.08);
    if(this.turbOsc) this.turbOsc.frequency.setTargetAtTime(48 + thrust*36 + speedNorm*22, t, 0.08);
  }
};
window.addEventListener('pointerdown', ()=>AudioSys.init(), {passive:true});
window.addEventListener('keydown', ()=>AudioSys.init());

/* ============================ RENDERER / SCENE ============================ */
const canvas = $('gameCanvas');
const renderer = new THREE.WebGLRenderer({canvas, antialias:settings.aa, powerPreference:'high-performance'});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = settings.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xc79a72, 0.00135);
const camera = new THREE.PerspectiveCamera(62, innerWidth/innerHeight, 0.1, 2400);
camera.position.set(0,70,-70);

// sky dome gradient
{
  const skyMat = new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false, fog:false,
    uniforms:{},
    vertexShader:`varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader:`varying vec3 vP;
      void main(){
        float h = normalize(vP).y;
        vec3 zen = vec3(0.10,0.23,0.42);
        vec3 mid = vec3(0.36,0.55,0.74);
        vec3 hor = vec3(1.0,0.66,0.38);
        vec3 low = vec3(0.16,0.20,0.28);
        vec3 c = h > 0.12 ? mix(mid, zen, smoothstep(0.12,0.65,h)) : mix(hor, mid, smoothstep(-0.02,0.12,h));
        if(h < -0.02) c = mix(hor, low, smoothstep(-0.02,-0.3,h));
        gl_FragColor = vec4(c,1.0);
      }`
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1100,24,16), skyMat));
}

const hemi = new THREE.HemisphereLight(0xcfe5ff, 0x3a2a1c, 0.85); scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xffd9a3, 2.1);
sunLight.position.set(-220,190,-160);
sunLight.castShadow = settings.shadows;
sunLight.shadow.mapSize.set(2048,2048);
sunLight.shadow.camera.left=-210; sunLight.shadow.camera.right=210; sunLight.shadow.camera.top=210; sunLight.shadow.camera.bottom=-210;
sunLight.shadow.camera.near=10; sunLight.shadow.camera.far=900; sunLight.shadow.bias=-0.0006;
scene.add(sunLight); scene.add(sunLight.target);
scene.add(new THREE.AmbientLight(0x8fb4d8, 0.22));

/* ============================ TEXTURE HELPERS ============================ */
function canvasTexture(w,h,draw,repeat){
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if(repeat){ t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(repeat[0],repeat[1]); }
  t.anisotropy=4;
  return t;
}
const glowTex = canvasTexture(128,128,(g)=>{
  const gr=g.createRadialGradient(64,64,2,64,64,62);
  gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(0.3,'rgba(255,255,255,.55)'); gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gr; g.fillRect(0,0,128,128);
});
function facadeTexture(base, litRatio){
  const tex = canvasTexture(128,256,(g,w,h)=>{
    g.fillStyle=base; g.fillRect(0,0,w,h);
    for(let y=8;y<h-10;y+=16) for(let x=8;x<w-8;x+=16){
      const lit=Math.random()<litRatio;
      g.fillStyle = lit ? (Math.random()<0.75?'rgba(255,214,140,.95)':'rgba(165,243,252,.95)') : 'rgba(12,22,36,.9)';
      g.fillRect(x,y,10,11);
    }
    g.fillStyle='rgba(0,0,0,.18)'; g.fillRect(0,h-10,w,10);
  });
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.repeat.set(1,3);
  return tex;
}
const roadTex = canvasTexture(128,256,(g,w,h)=>{
  g.fillStyle='#141a26'; g.fillRect(0,0,w,h);
  g.fillStyle='rgba(255,255,255,.06)'; for(let i=0;i<300;i++) g.fillRect(Math.random()*w,Math.random()*h,2,2);
  g.fillStyle='rgba(243,195,75,.85)'; g.fillRect(w/2-2,8,4,42); g.fillRect(w/2-2,84,4,42); g.fillRect(w/2-2,160,4,42); g.fillRect(w/2-2,236,4,20);
  g.fillStyle='rgba(226,232,240,.5)'; g.fillRect(6,0,3,h); g.fillRect(w-9,0,3,h);
},[1,10]);
const waterTex = canvasTexture(256,256,(g,w,h)=>{
  const gr=g.createLinearGradient(0,0,0,h); gr.addColorStop(0,'#1b769e'); gr.addColorStop(1,'#0d4d6f');
  g.fillStyle=gr; g.fillRect(0,0,w,h);
  g.strokeStyle='rgba(255,255,255,.13)';
  for(let i=0;i<60;i++){ g.beginPath(); const y=Math.random()*h; g.moveTo(Math.random()*w,y); g.lineTo(Math.random()*w,y+rand(-3,3)); g.stroke(); }
},[14,8]);
const cloudTex = canvasTexture(256,128,(g,w,h)=>{
  g.clearRect(0,0,w,h);
  for(let i=0;i<26;i++){
    const x=rand(30,w-30), y=rand(38,h-38), r=rand(16,44);
    const gr=g.createRadialGradient(x,y,1,x,y,r);
    gr.addColorStop(0,'rgba(255,255,255,.20)'); gr.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=gr; g.beginPath(); g.arc(x,y,r,0,7); g.fill();
  }
});
const seaTowerTex = canvasTexture(128,512,(g,w,h)=>{
  g.fillStyle='#0a1424'; g.fillRect(0,0,w,h);
  g.strokeStyle='rgba(103,232,249,.9)'; g.lineWidth=4; g.strokeRect(8,8,w-16,h-16);
  g.fillStyle='#a5f3fc'; g.font='bold 44px Orbitron, sans-serif'; g.textAlign='center';
  const word='SEA TOWER';
  word.split('').forEach((ch,i)=>g.fillText(ch, w/2, 70+i*48));
});
const smokeTex = canvasTexture(128,128,(g)=>{
  const gr=g.createRadialGradient(64,64,4,64,64,60);
  gr.addColorStop(0,'rgba(30,30,34,.85)'); gr.addColorStop(0.6,'rgba(30,30,34,.45)'); gr.addColorStop(1,'rgba(30,30,34,0)');
  g.fillStyle=gr; g.fillRect(0,0,128,128);
});

/* ============================ WORLD ============================ */
const colliders = [];   // {minX,maxX,minZ,maxZ,h, building}
const buildings = [];
const lamps = [];
const cars = [];
const rings = [];
const orbs = [];
const drones = [];
const glowSprites = []; // bloom toggle targets
function addGlowSprite(parent, color, scale, opacity=0.85){
  const m = new THREE.SpriteMaterial({map:glowTex, color, transparent:true, opacity, depthWrite:false, blending:THREE.AdditiveBlending});
  const s = new THREE.Sprite(m); s.scale.setScalar(scale); parent.add(s); glowSprites.push(s); return s;
}
const TOWER = {x:0, z:-50, topY:64, r:17};

function groundHeightAt(x,z,y){
  let g = 0;
  // tower platform + runway
  const dx=x-TOWER.x, dz=z-TOWER.z;
  if(dx*dx+dz*dz < TOWER.r*TOWER.r && y >= TOWER.topY-2.5) g=Math.max(g,TOWER.topY);
  if(x>-6 && x<6 && z>-42 && z<22 && y>=TOWER.topY-2.5) g=Math.max(g,TOWER.topY);
  // bridge deck
  if(z>211 && z<227 && x>-230 && x<230 && y>=5) g=Math.max(g,7);
  // boat deck
  if(boatGroup){
    const bx=boatGroup.position.x, bz=boatGroup.position.z;
    if(Math.abs(x-bx)<17 && Math.abs(z-bz)<4.6 && y>=2.2) g=Math.max(g,4.4);
  }
  // building roofs
  for(const c of colliders){
    if(x>c.minX && x<c.maxX && z>c.minZ && z<c.maxZ && c.h<=y+1.8 && c.h>g){
      // skip collapsed buildings (roof lowered)
      const roof = c.building ? c.building.currentRoof : c.h;
      if(roof<=y+1.8) g=Math.max(g,roof);
    }
  }
  return g;
}

let boatGroup=null, waterMat=null;
const worldGroup = new THREE.Group(); scene.add(worldGroup);
function buildWorld(){
  // ground + city base
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1050,48), new THREE.MeshStandardMaterial({color:0x27334a, roughness:1}));
  ground.rotation.x=-Math.PI/2; ground.position.y=-0.25; ground.receiveShadow=true; worldGroup.add(ground);
  const base = new THREE.Mesh(new THREE.PlaneGeometry(620,500), new THREE.MeshStandardMaterial({color:0x2c3a50, roughness:0.95}));
  base.rotation.x=-Math.PI/2; base.position.set(0,0,-40); base.receiveShadow=true; worldGroup.add(base);

  // harbor water (south)
  waterMat = new THREE.MeshStandardMaterial({map:waterTex, color:0x9fd4e8, metalness:0.55, roughness:settings.reflections?0.16:0.5, transparent:true, opacity:0.96});
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1800,560), waterMat);
  water.rotation.x=-Math.PI/2; water.position.set(0,-0.5,470); water.receiveShadow=true; worldGroup.add(water);

  // roads
  const roadMat = new THREE.MeshStandardMaterial({map:roadTex, roughness:0.9});
  const roadGeoX = new THREE.PlaneGeometry(13,600), roadGeoZ = new THREE.PlaneGeometry(600,13);
  for(let rx=-280; rx<=280; rx+=56){
    const r=new THREE.Mesh(roadGeoX,roadMat); r.rotation.x=-Math.PI/2; r.rotation.z=Math.PI/2; r.position.set(rx,0.06,-40); r.receiveShadow=true; worldGroup.add(r);
  }
  for(let rz=-296; rz<=196; rz+=56){
    const r=new THREE.Mesh(roadGeoZ,roadMat); r.rotation.x=-Math.PI/2; r.position.set(0,0.07,rz); r.receiveShadow=true; worldGroup.add(r);
  }

  // buildings (rejection sampling away from roads / tower)
  const facadeMats = ['#3b4a63','#4a3f3a','#2f4157','#54606e'].map(c=>new THREE.MeshStandardMaterial({map:facadeTexture(c,0.42), roughness:0.85, metalness:0.15}));
  const roofMat = new THREE.MeshStandardMaterial({color:0x1c2635, roughness:1});
  const boxGeoCache = {};
  function getBoxGeo(w,h,d){
    const k=w+'_'+h+'_'+d; if(!boxGeoCache[k]){ const g=new THREE.BoxGeometry(w,h,d); g.translate(0,h/2,0); boxGeoCache[k]=g; } return boxGeoCache[k];
  }
  let attempts=0;
  while(buildings.length<215 && attempts<2600){
    attempts++;
    const x=rand(-290,290), z=rand(-285,185);
    const nearRoadX = ((x+280)%56)<11, nearRoadZ = ((z+296)%56)<11;
    if(nearRoadX||nearRoadZ) continue;
    const dTower=Math.hypot(x-TOWER.x,z-TOWER.z); if(dTower<58) continue;
    const w=rand(12,25), d=rand(12,25);
    const centerFactor = clamp(1-Math.hypot(x,z+40)/340,0,1);
    const h=rand(16,42)+centerFactor*rand(20,72);
    let overlap=false;
    for(const c of colliders){ if(x+w/2+3>c.minX&&x-w/2-3<c.maxX&&z+d/2+3>c.minZ&&z-d/2-3<c.maxZ){overlap=true;break;} }
    if(overlap) continue;
    const mat = facadeMats[(Math.random()*facadeMats.length)|0];
    const mesh = new THREE.Mesh(getBoxGeo(Math.round(w),Math.round(h),Math.round(d)), [mat,mat,roofMat,roofMat,mat,mat]);
    mesh.position.set(x,0,z); mesh.castShadow=true; mesh.receiveShadow=true; worldGroup.add(mesh);
    if(Math.random()<0.4){
      const hvac=new THREE.Mesh(new THREE.BoxGeometry(rand(3,6),rand(1.5,3),rand(3,6)), roofMat);
      hvac.position.set(rand(-w/4,w/4),h+1,rand(-d/4,d/4)); hvac.castShadow=true; mesh.add ? null : null; worldGroup.add(hvac); hvac.position.x+=x; hvac.position.z+=z;
    }
    const b={mesh,x,z,w,d,h,damage:0,currentRoof:h,collapsed:false,collapseT:0,scorched:false};
    buildings.push(b);
    colliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,h:b.h,building:b});
  }

  // street lamps at intersections
  const poleGeo=new THREE.CylinderGeometry(0.12,0.16,5.2,6); poleGeo.translate(0,2.6,0);
  const poleMat=new THREE.MeshStandardMaterial({color:0x39465a,roughness:0.7,metalness:0.6});
  const headGeo=new THREE.SphereGeometry(0.42,10,8);
  for(let rx=-280;rx<=280;rx+=56) for(let rz=-296;rz<=196;rz+=56){
    if(Math.random()<0.35) continue;
    const x=rx+8.5, z=rz+8.5;
    if(Math.hypot(x-TOWER.x,z-TOWER.z)<40) continue;
    const g=new THREE.Group(); g.position.set(x,0,z);
    const pole=new THREE.Mesh(poleGeo,poleMat); pole.castShadow=true; g.add(pole);
    const headMat=new THREE.MeshStandardMaterial({color:0xffe2a8, emissive:0xffc766, emissiveIntensity:2.2});
    const head=new THREE.Mesh(headGeo,headMat); head.position.y=5.3; g.add(head);
    addGlowSprite(head,0xffc766,3.2,0.5);
    worldGroup.add(g);
    lamps.push({group:g,head,headMat,x,z,down:false});
  }

  // SEA tower + platform + runway
  const towerMat=new THREE.MeshStandardMaterial({map:seaTowerTex, roughness:0.55, metalness:0.4});
  const shaft=new THREE.Mesh(new THREE.CylinderGeometry(11,15,TOWER.topY,24), towerMat);
  shaft.position.set(TOWER.x,TOWER.topY/2,TOWER.z); shaft.castShadow=true; shaft.receiveShadow=true; worldGroup.add(shaft);
  const platMat=new THREE.MeshStandardMaterial({color:0x31435e, roughness:0.6, metalness:0.5});
  const plat=new THREE.Mesh(new THREE.CylinderGeometry(TOWER.r,TOWER.r-2,2.2,36), platMat);
  plat.position.set(TOWER.x,TOWER.topY-1.1,TOWER.z); plat.castShadow=true; plat.receiveShadow=true; worldGroup.add(plat);
  const runway=new THREE.Mesh(new THREE.BoxGeometry(11,1.4,66), platMat);
  runway.position.set(0,TOWER.topY-0.7,-10); runway.castShadow=true; runway.receiveShadow=true; worldGroup.add(runway);
  const runwayGlowMat=new THREE.MeshBasicMaterial({color:0x67e8f9});
  for(let i=0;i<9;i++){
    const strip=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.1,3), runwayGlowMat);
    strip.position.set(i%2? -4.6:4.6, TOWER.topY+0.06, -36+i*7); worldGroup.add(strip);
  }
  const padRing=new THREE.Mesh(new THREE.TorusGeometry(6.5,0.22,10,48), new THREE.MeshBasicMaterial({color:0x67e8f9}));
  padRing.rotation.x=Math.PI/2; padRing.position.set(TOWER.x,TOWER.topY+0.08,TOWER.z); worldGroup.add(padRing);
  addGlowSprite(padRing,0x67e8f9,10,0.35).position.set(TOWER.x,TOWER.topY+1,TOWER.z);
  const beacon=new THREE.Mesh(new THREE.SphereGeometry(0.9,12,10), new THREE.MeshBasicMaterial({color:0xff3344}));
  beacon.position.set(TOWER.x,TOWER.topY+7,TOWER.z); worldGroup.add(beacon);
  const beaconPole=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.18,7,8), poleMat);
  beaconPole.position.set(TOWER.x+13,TOWER.topY+3.5,TOWER.z-8); worldGroup.add(beaconPole);
  const beacon2=beacon.clone(); beacon2.material=new THREE.MeshBasicMaterial({color:0x67e8f9}); beacon2.position.set(TOWER.x+13,TOWER.topY+7.2,TOWER.z-8); worldGroup.add(beacon2);
  worldGroup.userData.beacons=[beacon,beacon2];

  // bridge over harbor
  const bridgeMat=new THREE.MeshStandardMaterial({color:0x4a5a72,roughness:0.7,metalness:0.4});
  const deck=new THREE.Mesh(new THREE.BoxGeometry(470,1.6,12), bridgeMat);
  deck.position.set(0,6.2,219); deck.castShadow=true; deck.receiveShadow=true; worldGroup.add(deck);
  for(const bx of [-200,-90,0,90,200]){
    const pier=new THREE.Mesh(new THREE.BoxGeometry(4,7,10), bridgeMat);
    pier.position.set(bx,3,219); worldGroup.add(pier);
  }
  const cableMat=new THREE.LineBasicMaterial({color:0x9fb6cc, transparent:true, opacity:0.8});
  for(const bx of [-90,90]){
    for(const side of [-5.5,5.5]){
      const towerTop=new THREE.Vector3(bx,36,219+side);
      for(const anchorX of [bx-95,bx+95]){
        const anchor=new THREE.Vector3(anchorX,7.2,219+side);
        const mid=new THREE.Vector3((bx+anchorX)/2, 16, 219+side);
        const curve=new THREE.QuadraticBezierCurve3(towerTop,mid,anchor);
        const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(20)), cableMat);
        worldGroup.add(line);
      }
      const tt=new THREE.Mesh(new THREE.BoxGeometry(3,36,3), bridgeMat);
      tt.position.set(bx,18,219+side); tt.castShadow=true; worldGroup.add(tt);
    }
  }

  // moving harbor boat
  boatGroup = new THREE.Group();
  const hullMat=new THREE.MeshStandardMaterial({color:0x8a2f35,roughness:0.55,metalness:0.35});
  const hull=new THREE.Mesh(new THREE.BoxGeometry(36,3,9), hullMat); hull.position.y=1.8; hull.castShadow=true; boatGroup.add(hull);
  const bow=new THREE.Mesh(new THREE.ConeGeometry(4.5,7,4), hullMat);
  bow.rotation.z=-Math.PI/2; bow.rotation.y=Math.PI/4; bow.scale.set(1,1,0.55); bow.position.set(21,1.8,0); boatGroup.add(bow);
  const cabin=new THREE.Mesh(new THREE.BoxGeometry(10,3.4,7), new THREE.MeshStandardMaterial({color:0xe8eef4,roughness:0.5}));
  cabin.position.set(-6,4.8,0); cabin.castShadow=true; boatGroup.add(cabin);
  const stack=new THREE.Mesh(new THREE.CylinderGeometry(0.9,1.1,4,10), hullMat); stack.position.set(-13,5.5,0); boatGroup.add(stack);
  const boatGlow=new THREE.Mesh(new THREE.SphereGeometry(0.5,8,8), new THREE.MeshBasicMaterial({color:0xffe2a8}));
  boatGlow.position.set(19,4.2,0); boatGroup.add(boatGlow); addGlowSprite(boatGlow,0xffe2a8,5,0.6);
  boatGroup.position.set(-140,0.6,300);
  boatGroup.userData={dir:1,speed:6.5,prevX:-140};
  worldGroup.add(boatGroup);

  // distant mountains
  const mMat=new THREE.MeshStandardMaterial({color:0x3b4f68, roughness:1, flatShading:true});
  for(let i=0;i<11;i++){
    const a=(i/11)*Math.PI*2 + rand(-0.1,0.1);
    if(Math.sin(a)>0.55) continue; // keep harbor opening south
    const m=new THREE.Mesh(new THREE.ConeGeometry(rand(120,220),rand(80,190),6), mMat);
    m.position.set(Math.cos(a)*760, rand(20,50), Math.sin(a)*760-60);
    worldGroup.add(m);
  }

  // cars
  const carColors=[0xb91c1c,0x1d4ed8,0xe2e8f0,0x374151,0xd4a017,0x0f766e];
  const lanesX=[-273,-217,-161,-105,-49,63,119,175,231];
  const lanesZ=[-289,-233,-177,-121,-65,-9,47,103,159];
  for(let i=0;i<26;i++){
    const car=new THREE.Group();
    const bodyMat=new THREE.MeshStandardMaterial({color:carColors[i%carColors.length], roughness:0.35, metalness:0.7});
    const body=new THREE.Mesh(new THREE.BoxGeometry(1.9,0.65,4.3), bodyMat); body.position.y=0.65; body.castShadow=true; car.add(body);
    const cab=new THREE.Mesh(new THREE.BoxGeometry(1.7,0.55,2.1), new THREE.MeshStandardMaterial({color:0x111827,roughness:0.2,metalness:0.4}));
    cab.position.set(0,1.2,-0.2); car.add(cab);
    const liteMat=new THREE.MeshBasicMaterial({color:0xfff2b0});
    for(const s of [-0.6,0.6]){ const l=new THREE.Mesh(new THREE.BoxGeometry(0.4,0.18,0.1),liteMat); l.position.set(s,0.72,2.18); car.add(l);
      const tl=new THREE.Mesh(new THREE.BoxGeometry(0.4,0.18,0.1),new THREE.MeshBasicMaterial({color:0xff2233})); tl.position.set(s,0.72,-2.18); car.add(tl); }
    const alongX = Math.random()<0.5;
    const speed=rand(8,15)*(Math.random()<0.5?-1:1);
    if(alongX){ const lane=lanesZ[(Math.random()*lanesZ.length)|0]+ (speed>0?-3:3); car.position.set(rand(-280,280),0,lane); car.rotation.y = speed>0? Math.PI/2 : -Math.PI/2; }
    else { const lane=lanesX[(Math.random()*lanesX.length)|0]+ (speed>0?3:-3); car.position.set(lane,0,rand(-290,190)); car.rotation.y = speed>0? 0 : Math.PI; }
    worldGroup.add(car);
    cars.push({group:car,alongX,speed,baseSpeed:speed,baseColor:carColors[i%carColors.length],damaged:false,smokeT:0});
  }
}

/* ============================ SKY COURSE PROPS ============================ */
let cloudGroup=null, riftGroup=null;
function buildClouds(){
  cloudGroup=new THREE.Group(); scene.add(cloudGroup);
  for(let i=0;i<52;i++){
    const m=new THREE.SpriteMaterial({map:cloudTex, transparent:true, opacity:rand(0.35,0.75), depthWrite:false, color:0xffe9d2});
    const s=new THREE.Sprite(m);
    const a=rand(0,Math.PI*2), r=rand(90,620);
    s.position.set(Math.cos(a)*r, rand(112,185), Math.sin(a)*r-40);
    s.scale.set(rand(90,210), rand(26,54), 1);
    s.userData.speed=rand(0.6,2.2);
    cloudGroup.add(s);
  }
}
function applyCloudDetail(){
  if(!cloudGroup) return;
  const mode=settings.clouds;
  cloudGroup.children.forEach((s,i)=>{
    s.visible = mode==='dense' ? true : mode==='normal' ? (i%3!==2) : (i%4===0);
  });
}

const RING_POINTS = [
  [0,78,42],[95,58,128],[185,42,205],[70,34,272],[-95,58,185],[-185,88,55],[-125,112,-125],[5,138,-195],[150,104,-168]
];
function buildCourse(){
  RING_POINTS.forEach((p,i)=>{
    const mat=new THREE.MeshStandardMaterial({color:0x164e63, emissive:0x22d3ee, emissiveIntensity:1.1, roughness:0.3, metalness:0.4});
    const mesh=new THREE.Mesh(new THREE.TorusGeometry(6,0.38,10,44), mat);
    mesh.position.set(p[0],p[1],p[2]);
    const next=RING_POINTS[(i+1)%RING_POINTS.length];
    mesh.lookAt(next[0],next[1],next[2]);
    const glow=addGlowSprite(mesh,0x22d3ee,9,0.35);
    worldGroup.add(mesh);
    rings.push({mesh,mat,center:mesh.position.clone(),idx:i,spin:rand(0.4,1)});
  });
  // energy orbs
  const orbGeo=new THREE.OctahedronGeometry(0.65);
  for(let i=0;i<16;i++){
    const g=new THREE.Group();
    const core=new THREE.Mesh(orbGeo, new THREE.MeshStandardMaterial({color:0x67e8f9,emissive:0x22d3ee,emissiveIntensity:2.4,roughness:0.2}));
    g.add(core);
    addGlowSprite(g,0x67e8f9,4.2,0.8);
    const a=rand(0,Math.PI*2), r=rand(60,260);
    g.position.set(Math.cos(a)*r, rand(18,120), Math.sin(a)*r-30);
    g.userData.baseY=g.position.y; g.userData.home=g.position.clone();
    worldGroup.add(g);
    orbs.push({group:g,core,active:true,phase:rand(0,6),respawnT:0});
  }
  // sky rift
  riftGroup=new THREE.Group();
  riftGroup.position.set(155,94,-188);
  const torus=new THREE.Mesh(new THREE.TorusGeometry(15,1.15,12,64), new THREE.MeshStandardMaterial({color:0x3b0764,emissive:0x9333ea,emissiveIntensity:1.6,roughness:0.4}));
  riftGroup.add(torus);
  const disc=new THREE.Mesh(new THREE.CircleGeometry(14.2,48), new THREE.MeshBasicMaterial({color:0x7c3aed,transparent:true,opacity:0.30,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,depthWrite:false}));
  riftGroup.add(disc);
  addGlowSprite(riftGroup,0xa855f7,52,0.4);
  const rl=new THREE.PointLight(0xa855f7, 900, 260, 1.8); riftGroup.add(rl);
  riftGroup.lookAt(0,60,0);
  worldGroup.add(riftGroup);
}

/* ============================ PARTICLES / FX POOLS ============================ */
const PMAX=2600;
const pGeo=new THREE.BufferGeometry();
const pPos=new Float32Array(PMAX*3), pCol=new Float32Array(PMAX*3);
const pData=[]; for(let i=0;i<PMAX;i++) pData.push({life:0,max:1,vx:0,vy:0,vz:0,grav:0,drag:0,r:1,g:1,b:1});
let pHead=0;
pPos.fill(99999);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos,3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol,3));
const pMat=new THREE.PointsMaterial({size:1.35, map:glowTex, vertexColors:true, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, sizeAttenuation:true});
const pPoints=new THREE.Points(pGeo,pMat); pPoints.frustumCulled=false; scene.add(pPoints);
const _tmpColor=new THREE.Color();
function spawnParticle(x,y,z,vx,vy,vz,life,color,grav=0,drag=0){
  const i=pHead; pHead=(pHead+1)%PMAX;
  const d=pData[i]; d.life=life; d.max=life; d.vx=vx; d.vy=vy; d.vz=vz; d.grav=grav; d.drag=drag;
  _tmpColor.set(color); d.r=_tmpColor.r; d.g=_tmpColor.g; d.b=_tmpColor.b;
  pPos[i*3]=x; pPos[i*3+1]=y; pPos[i*3+2]=z;
  pCol[i*3]=d.r; pCol[i*3+1]=d.g; pCol[i*3+2]=d.b;
}
function burst(pos,color,count=16,speed=9,life=0.6,grav=-3,dir=null,spread=1){
  for(let i=0;i<count;i++){
    let vx,vy,vz;
    if(dir){
      const jitter=spread;
      vx=(dir.x+rand(-jitter,jitter)*0.6)*speed*rand(0.3,1);
      vy=(dir.y+rand(-jitter,jitter)*0.6)*speed*rand(0.3,1);
      vz=(dir.z+rand(-jitter,jitter)*0.6)*speed*rand(0.3,1);
    } else {
      const a=rand(0,Math.PI*2), b=rand(-1,1), s=rand(0.25,1)*speed;
      vx=Math.cos(a)*Math.sqrt(1-b*b)*s; vz=Math.sin(a)*Math.sqrt(1-b*b)*s; vy=b*s+speed*0.15;
    }
    spawnParticle(pos.x,pos.y,pos.z,vx,vy,vz,life*rand(0.5,1.25),color,grav,1.2);
  }
}
function updateParticles(dt){
  for(let i=0;i<PMAX;i++){
    const d=pData[i]; if(d.life<=0) continue;
    d.life-=dt;
    if(d.life<=0){ pPos[i*3+1]=99999; continue; }
    const dr=Math.exp(-d.drag*dt);
    d.vx*=dr; d.vz*=dr; d.vy=d.vy*dr + d.grav*dt;
    pPos[i*3]+=d.vx*dt; pPos[i*3+1]+=d.vy*dt; pPos[i*3+2]+=d.vz*dt;
    const f=d.life/d.max;
    pCol[i*3]=d.r*f; pCol[i*3+1]=d.g*f; pCol[i*3+2]=d.b*f;
  }
  pGeo.attributes.position.needsUpdate=true;
  pGeo.attributes.color.needsUpdate=true;
}
// smoke sprites
const smokes=[];
for(let i=0;i<56;i++){
  const m=new THREE.SpriteMaterial({map:smokeTex,transparent:true,opacity:0,depthWrite:false});
  const s=new THREE.Sprite(m); s.visible=false; scene.add(s);
  smokes.push({s,m,life:0,max:1,grow:0,vy:0});
}
let smokeHead=0;
function spawnSmoke(pos,scale=4,life=2.4,rise=1.6,opacity=0.55){
  const o=smokes[smokeHead]; smokeHead=(smokeHead+1)%smokes.length;
  o.s.visible=true; o.s.position.copy(pos); o.s.scale.set(scale,scale,1);
  o.life=life; o.max=life; o.grow=scale*1.4; o.vy=rise; o.baseOpacity=opacity;
}
function updateSmokes(dt){
  for(const o of smokes){
    if(o.life<=0) continue;
    o.life-=dt;
    if(o.life<=0){o.s.visible=false; o.m.opacity=0; continue;}
    const f=o.life/o.max;
    o.m.opacity=Math.min(o.baseOpacity||0.5, f*1.6)*(o.life>o.max-0.3?(o.max-o.life)/0.3:1)*0.7;
    o.s.position.y+=o.vy*dt;
    const sc=o.s.scale.x + o.grow*dt*0.4;
    o.s.scale.set(sc,sc,1);
  }
}
// shockwave glow sprites
const shocks=[];
for(let i=0;i<12;i++){
  const m=new THREE.SpriteMaterial({map:glowTex,color:0xffffff,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending});
  const s=new THREE.Sprite(m); s.visible=false; scene.add(s);
  shocks.push({s,m,life:0,max:0.5,end:12});
}
function spawnShock(pos,color=0x9beaff,endScale=13){
  const o=shocks.find(s=>s.life<=0)||shocks[0];
  o.s.visible=true; o.s.position.copy(pos); o.m.color.set(color);
  o.life=o.max=0.5; o.end=endScale; o.s.scale.setScalar(0.5);
}
function updateShocks(dt){
  for(const o of shocks){
    if(o.life<=0) continue;
    o.life-=dt;
    const f=1-Math.max(0,o.life)/o.max;
    o.s.scale.setScalar(0.5+f*o.end);
    o.m.opacity=(1-f)*0.85;
    if(o.life<=0){o.s.visible=false;o.m.opacity=0;}
  }
}
// debris boxes
const debris=[];
{
  const dGeo=new THREE.BoxGeometry(0.5,0.35,0.7);
  const dMats=[0x39465a,0x5a4632,0x222831].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:0.9}));
  for(let i=0;i<64;i++){
    const m=new THREE.Mesh(dGeo, dMats[i%3]); m.visible=false; m.castShadow=true; scene.add(m);
    debris.push({m,vx:0,vy:0,vz:0,rx:0,ry:0,rz:0,life:0});
  }
}
function spawnDebris(pos,count=8,speed=8){
  let spawned=0;
  for(const d of debris){
    if(d.life>0) continue;
    d.life=rand(1.2,2.6); d.m.visible=true; d.m.position.copy(pos); d.m.scale.setScalar(rand(0.6,1.9));
    d.vx=rand(-speed,speed); d.vy=rand(2,speed*1.1); d.vz=rand(-speed,speed);
    d.rx=rand(-6,6); d.ry=rand(-6,6); d.rz=rand(-6,6);
    if(++spawned>=count) break;
  }
}
function updateDebris(dt){
  for(const d of debris){
    if(d.life<=0) continue;
    d.life-=dt;
    if(d.life<=0){d.m.visible=false;continue;}
    d.vy-=18*dt;
    d.m.position.x+=d.vx*dt; d.m.position.y+=d.vy*dt; d.m.position.z+=d.vz*dt;
    const gh=groundHeightAt(d.m.position.x,d.m.position.z,d.m.position.y);
    if(d.m.position.y<gh+0.3 && d.vy<0){ d.m.position.y=gh+0.3; d.vy*=-0.32; d.vx*=0.6; d.vz*=0.6; d.rx*=0.5; d.ry*=0.5; }
    d.m.rotation.x+=d.rx*dt; d.m.rotation.y+=d.ry*dt; d.m.rotation.z+=d.rz*dt;
  }
}
function explosionFX(pos,big=false,color=0xffa03c){
  burst(pos,color,big?46:22,big?17:11,big?1.0:0.65,-4);
  burst(pos,0xffdd88,big?20:10,big?11:7,0.5,-1);
  spawnShock(pos,big?0xffc266:0xff9a4d,big?17:9);
  spawnSmoke(pos,big?6:3.5,big?3.4:2,2.2,0.55);
  spawnDebris(pos,big?12:6,big?12:8);
}

/* ============================ ARMOR MODEL ============================ */
const playerGroup = new THREE.Group(); scene.add(playerGroup);
const visualGroup = new THREE.Group(); playerGroup.add(visualGroup); // trick rolls
const bodyGroup = new THREE.Group(); visualGroup.add(bodyGroup);     // flight pose pitch
let armorParts=null, armorMats=null;
function flameCone(parent,color,x,y,z,r=0.14,len=0.8){
  const mat=new THREE.MeshBasicMaterial({color,transparent:true,opacity:0.75,blending:THREE.AdditiveBlending,depthWrite:false});
  const geo=new THREE.ConeGeometry(r,len,10); geo.rotateX(Math.PI); geo.translate(0,-len/2,0); // base at nozzle (origin), tip extends -Y
  const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); m.visible=false; parent.add(m);
  return m;
}
function buildArmor(suit){
  while(bodyGroup.children.length) bodyGroup.remove(bodyGroup.children[0]);
  const mats={
    main:new THREE.MeshStandardMaterial({color:suit.main, roughness:0.32, metalness:0.85}),
    second:new THREE.MeshStandardMaterial({color:suit.second, roughness:0.28, metalness:0.9}),
    dark:new THREE.MeshStandardMaterial({color:suit.dark, roughness:0.5, metalness:0.8}),
    glow:new THREE.MeshStandardMaterial({color:0xffffff, emissive:suit.glow, emissiveIntensity:3.2, roughness:0.2}),
  };
  armorMats=mats;
  const P={flames:{}};
  const add=(parent,mesh,x=0,y=0,z=0)=>{mesh.position.set(x,y,z); mesh.castShadow=true; parent.add(mesh); return mesh;};
  const box=(w,h,d,mat)=>new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  const cyl=(r1,r2,h,mat,seg=14)=>new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,seg),mat);

  const hips=new THREE.Group(); hips.position.y=1.06; bodyGroup.add(hips); P.hips=hips;
  add(hips, box(0.5,0.3,0.3,mats.dark),0,0.02,0);                    // pelvis
  add(hips, box(0.54,0.14,0.34,mats.second),0,0.16,0);               // belt
  // torso
  const torso=new THREE.Group(); torso.position.y=0.12; hips.add(torso); P.torso=torso;
  add(torso, box(0.62,0.6,0.36,mats.main),0,0.32,0);
  const chest=add(torso,new THREE.Mesh(new THREE.SphereGeometry(0.34,20,14),mats.main),0,0.42,0.07);
  chest.scale.set(1.15,0.95,0.62);
  add(torso, box(0.4,0.2,0.06,mats.second),0,0.16,0.2);               // abs plate
  // arc reactor
  const reactor=new THREE.Group(); reactor.position.set(0,0.44,0.30); torso.add(reactor);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(0.115,0.032,10,24), mats.second); reactor.add(ring);
  const core=new THREE.Mesh(new THREE.CircleGeometry(0.095,24), mats.glow); core.position.z=0.012; reactor.add(core);
  const arcGlow=addGlowSprite(reactor, suit.glow, 1.5, 0.9); arcGlow.position.z=0.15; P.arcGlow=arcGlow;
  // backpack
  add(torso, box(0.46,0.52,0.2,mats.dark),0,0.36,-0.27);
  for(const s of [-1,1]){
    add(torso, cyl(0.075,0.075,0.44,mats.second), s*0.13,0.36,-0.4);
    const slit=add(torso, box(0.05,0.2,0.03,mats.glow), s*0.13,0.36,-0.49); slit.castShadow=false;
  }
  P.flames.pack=flameCone(torso,0x67e8f9,0,0.06,-0.34,0.2,1.0);
  P.flames.pack.rotation.x=-Math.PI/2.4;
  // head
  const headG=new THREE.Group(); headG.position.set(0,0.66,0); torso.add(headG); P.head=headG;
  const helm=add(headG,new THREE.Mesh(new THREE.SphereGeometry(0.215,22,16),mats.main),0,0.17,0); helm.scale.set(0.95,1.18,1.05);
  add(headG, box(0.3,0.16,0.1,mats.second),0,0.05,0.17);              // jaw plate
  add(headG, box(0.1,0.09,0.3,mats.second),0,0.40,0.01);              // crest fin
  for(const s of [-1,1]){
    const eye=add(headG, box(0.085,0.035,0.03,mats.glow), s*0.075,0.2,0.222); eye.castShadow=false;
    eye.rotation.z=s*-0.18;
  }
  addGlowSprite(headG,suit.glow,0.7,0.55).position.set(0,0.18,0.22);
  // arms
  function buildArm(side){ // side -1 left(+x? ), 1 right
    const sh=new THREE.Group(); sh.position.set(side*0.4,0.54,0); torso.add(sh);
    add(sh,new THREE.Mesh(new THREE.SphereGeometry(0.17,14,12),mats.second),side*0.04,0.02,0);
    add(sh, box(0.19,0.44,0.21,mats.main),side*0.07,-0.24,0);
    const el=new THREE.Group(); el.position.set(side*0.07,-0.46,0); sh.add(el);
    add(el,new THREE.Mesh(new THREE.SphereGeometry(0.1,12,10),mats.dark),0,0,0);
    add(el, box(0.17,0.42,0.19,mats.main),0,-0.2,0);
    add(el, box(0.19,0.16,0.21,mats.second),0,-0.3,0);                // gauntlet cuff
    const hand=new THREE.Group(); hand.position.set(0,-0.44,0); el.add(hand);
    add(hand, box(0.17,0.18,0.19,mats.dark),0,-0.06,0);
    const palm=cyl(0.085,0.075,0.05,mats.glow,16); palm.castShadow=false; add(hand,palm,0,-0.17,0.01);
    const f=flameCone(hand,0x8fe8ff,0,-0.2,0.01,0.12,0.6);
    addGlowSprite(hand,suit.glow,0.8,0.75).position.set(0,-0.18,0.03);
    return {sh,el,hand,flame:f};
  }
  const armL=buildArm(-1), armR=buildArm(1);
  P.shoulderL=armL.sh; P.elbowL=armL.el; P.handL=armL.hand;
  P.shoulderR=armR.sh; P.elbowR=armR.el; P.handR=armR.hand;
  P.flames.palmL=armL.flame; P.flames.palmR=armR.flame;
  // legs
  function buildLeg(side){
    const hip=new THREE.Group(); hip.position.set(side*0.17,-0.08,0); hips.add(hip);
    add(hip, box(0.21,0.5,0.23,mats.main),0,-0.25,0);
    const knee=new THREE.Group(); knee.position.set(0,-0.5,0); hip.add(knee);
    add(knee,new THREE.Mesh(new THREE.SphereGeometry(0.11,12,10),mats.second),0,0,0.02);
    add(knee, box(0.18,0.46,0.2,mats.main),0,-0.23,0);
    const boot=new THREE.Group(); boot.position.set(0,-0.40,0); knee.add(boot);
    add(boot, box(0.19,0.15,0.36,mats.second),0,-0.04,0.07);
    const jet=cyl(0.08,0.095,0.06,mats.glow,14); jet.castShadow=false; add(boot,jet,0,-0.13,-0.03);
    const f=flameCone(boot,0x8fe8ff,0,-0.16,-0.03,0.15,0.85);
    addGlowSprite(boot,suit.glow,0.9,0.7).position.set(0,-0.14,-0.02);
    return {hip,knee,flame:f};
  }
  const legL=buildLeg(-1), legR=buildLeg(1);
  P.hipL=legL.hip; P.kneeL=legL.knee; P.hipR=legR.hip; P.kneeR=legR.knee;
  P.flames.bootL=legL.flame; P.flames.bootR=legR.flame;
  // shoulder pads / hip discs
  for(const s of [-1,1]) add(hips,new THREE.Mesh(new THREE.SphereGeometry(0.13,12,10),mats.second),s*0.27,-0.05,0);
  armorParts=P;
  return P;
}
// blob contact shadow
const blobShadow=new THREE.Mesh(new THREE.CircleGeometry(1.1,24), new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.4,depthWrite:false}));
blobShadow.rotation.x=-Math.PI/2; scene.add(blobShadow);

/* ============================ PROJECTILES ============================ */
const projectiles=[];
{
  const pGeoSolid=new THREE.SphereGeometry(0.17,10,8);
  for(let i=0;i<110;i++){
    const g=new THREE.Group();
    const mat=new THREE.MeshBasicMaterial({color:0x9beaff});
    const core=new THREE.Mesh(pGeoSolid,mat); g.add(core);
    const spr=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0x67e8f9,transparent:true,opacity:0.9,depthWrite:false,blending:THREE.AdditiveBlending}));
    spr.scale.setScalar(2.4); g.add(spr);
    g.visible=false; scene.add(g);
    projectiles.push({g,core,mat,spr,active:false,vel:V3(),life:0,dmg:20,kind:'pulse',target:null,trail:0,hostile:false,grav:0});
  }
}
function fireProjectile(origin,dir,speed,dmg,kind='pulse',target=null,hostile=false,color=0x9beaff){
  const p=projectiles.find(x=>!x.active); if(!p) return null;
  p.active=true; p.g.visible=true; p.g.position.copy(origin);
  p.vel.copy(dir).normalize().multiplyScalar(speed);
  p.life = kind==='missile'?4.5:2.2; p.dmg=dmg; p.kind=kind; p.target=target; p.hostile=hostile; p.grav=kind==='missile'?2:0; p.trail=0;
  p.mat.color.set(color); p.spr.material.color.set(color);
  p.spr.scale.setScalar(kind==='rail'?3.4:2.4);
  p.core.scale.setScalar(kind==='rail'?0.8:1); p.core.scale.y=kind==='rail'?2.6:1;
  if(kind==='rail') p.g.lookAt(origin.clone().add(dir));
  return p;
}
// legacy enemy bolt sprites were in glowSprites; keep bloom toggle simple:
function applyBloom(){ pMat.visible=settings.bloom; }

/* ============================ DRONES ============================ */
function buildDroneMesh(){
  const g=new THREE.Group();
  const hullMat=new THREE.MeshStandardMaterial({color:0x2a3342,roughness:0.45,metalness:0.8});
  const accentMat=new THREE.MeshStandardMaterial({color:0x7f1d1d,emissive:0xff2233,emissiveIntensity:2.2,roughness:0.4});
  const core=new THREE.Mesh(new THREE.SphereGeometry(0.62,16,12),hullMat); core.castShadow=true; core.scale.set(1,0.82,1.25); g.add(core);
  const eye=new THREE.Mesh(new THREE.SphereGeometry(0.24,12,10),accentMat); eye.position.set(0,0.02,0.62); g.add(eye);
  const mouth=new THREE.Mesh(new THREE.CylinderGeometry(0.13,0.17,0.3,10),hullMat); mouth.rotation.x=Math.PI/2; mouth.position.set(0,-0.22,0.6); g.add(mouth);
  const rotors=[];
  for(const sx of [-1,1]) for(const sz of [-1,1]){
    const arm=new THREE.Mesh(new THREE.BoxGeometry(0.95,0.09,0.12),hullMat);
    arm.position.set(sx*0.55,0.32,sz*0.55); arm.rotation.y=Math.atan2(sz,sx); g.add(arm);
    const rot=new THREE.Mesh(new THREE.CylinderGeometry(0.52,0.52,0.04,18), new THREE.MeshBasicMaterial({color:0xbcd6e8,transparent:true,opacity:0.35}));
    rot.position.set(sx*0.95,0.42,sz*0.95); g.add(rot); rotors.push(rot);
    const tip=new THREE.Mesh(new THREE.SphereGeometry(0.09,8,6),accentMat); tip.position.set(sx*0.95,0.42,sz*0.95); g.add(tip);
  }
  const under=new THREE.Mesh(new THREE.SphereGeometry(0.2,10,8),accentMat); under.position.set(0,-0.5,0); g.add(under);
  addGlowSprite(eye,0xff3344,2.2,0.7);
  g.userData={rotors,eyeMat:accentMat};
  return g;
}
function spawnDrone(nearPlayer=false){
  const g=buildDroneMesh();
  const a=rand(0,Math.PI*2);
  let x,z,y;
  if(nearPlayer && player.pos){ x=player.pos.x+rand(-90,90); z=player.pos.z+rand(-90,90); y=player.pos.y+rand(-12,22); }
  else { x=Math.cos(a)*rand(50,240); z=Math.sin(a)*rand(50,230)-30; y=rand(28,85); }
  x=clamp(x,-300,300); z=clamp(z,-300,240); y=clamp(y,10,130);
  g.position.set(x,y,z);
  scene.add(g);
  const hp=rand(55,105);
  const d={group:g,hp,maxHp:hp,alive:true,vel:V3(),target:V3(x,y,z),fireT:rand(1,2.4),stunT:0,respawnT:0,phase:rand(0,6),rotors:g.userData.rotors,eyeMat:g.userData.eyeMat,circleDir:Math.random()<0.5?-1:1};
  drones.push(d);
  return d;
}
function resetDrone(d){
  const pos=d.group.position;
  const a=rand(0,Math.PI*2), r=rand(90,250);
  pos.set(clamp(Math.cos(a)*r,-300,300), rand(30,95), clamp(Math.sin(a)*r-30,-300,240));
  d.hp=d.maxHp; d.alive=true; d.group.visible=true; d.vel.set(0,0,0); d.stunT=0; d.fireT=rand(1.2,2.6);
  d.eyeMat.emissive.set(0xff2233);
}

/* ============================ GAME STATE ============================ */
let gameState='hangar'; // hangar | flight | trailer | dead
let paused=false, overlayReturn='hangar', currentOverlay=null, suppressLockPause=false;
let gameMode='free';
let currentSuitIdx=0;
try{ const s=parseInt(localStorage.getItem('sea-steelskies-suit')||'0'); if(s>=0&&s<SUITS.length) currentSuitIdx=s; }catch(e){}
try{ if(localStorage.getItem('sea-steelskies-mode')==='invasion') gameMode='invasion'; }catch(e){}

const run={score:0,time:0,rings:0,drones:0,sessionFlight:0,sessionRun:0,currentFlight:0,longestSession:0};
const mission={stage:0,ringsDone:0,dronesDone:0,flown:false,riftDone:false,victoryShown:false,started:false};
let weaponIdx=0;
const player={
  pos:V3(TOWER.x,TOWER.topY,TOWER.z), vel:V3(), yaw:0, pitch:0.02,
  grounded:true, flying:false, health:100, maxHealth:100, energy:100,
  flyBlend:0, runPhase:0, thrust:0, boosting:false, guarding:false,
  punchT:0, punchSide:1, fireAnimT:0, rollT:0, rollDir:1, invulnT:0, trickType:null, trickT:0, trickDur:0,
  deadT:0, lastLandingSlam:0,
};
const orbit={angle:0.7, dist:7.5, autoT:0};
let camDistUser=7.4, camSnap=true, shake=0, focusHeld=false, timeScale=1;
let nextRingIdx=0;
const keys={};
const touchInput={mx:0,mz:0,lift:false,boost:false,fire:false,beam:false,down:false,active:false};
const padState={prevButtons:[],lookDX:0,lookDY:0,mx:0,mz:0,lift:false,down:false,boost:false,fire:false,beam:false};
let hurtSoundT=0, saveStatsT=0, objectiveT=0;

function suit(){ return SUITS[currentSuitIdx]; }
function fwd3(out){ const cp=Math.cos(player.pitch); return out.set(Math.sin(player.yaw)*cp, Math.sin(player.pitch), Math.cos(player.yaw)*cp); }
function right3(out){ return out.set(Math.cos(player.yaw),0,-Math.sin(player.yaw)); }
const _v1=V3(),_v2=V3(),_v3=V3(),_v4=V3(),_v5=V3();

// shield bubble + chest beam meshes
const shieldMesh=new THREE.Mesh(new THREE.SphereGeometry(2.1,24,18), new THREE.MeshBasicMaterial({color:0x67e8f9,transparent:true,opacity:0.18,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,depthWrite:false}));
shieldMesh.visible=false; scene.add(shieldMesh);
function beamMesh(radius,opacity){
  const geo=new THREE.CylinderGeometry(radius,radius,1,12,1,true); geo.translate(0,0.5,0);
  const mat=new THREE.MeshBasicMaterial({color:0xa5f3fc,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
  const m=new THREE.Mesh(geo,mat); m.visible=false; scene.add(m); return m;
}
const beamCore=beamMesh(0.13,0.95), beamOuter=beamMesh(0.42,0.28);

/* ============================ INPUT ============================ */
let lookDX=0, lookDY=0;
let hangarDrag=null, lastGamepadIndex=null;
canvas.addEventListener('click',()=>{
  AudioSys.init();
  if(gameState==='flight' && !paused && !currentOverlay && document.pointerLockElement!==canvas && !touchInput.active){
    lockPointer();
  }
});
function lockPointer(){
  if(document.pointerLockElement===canvas) return;
  try{ const p=canvas.requestPointerLock({unadjustedMovement:true}); if(p&&p.catch) p.catch(()=>{ try{canvas.requestPointerLock()}catch(e){} }); }
  catch(e){ try{canvas.requestPointerLock()}catch(e2){} }
}
document.addEventListener('pointerlockchange',()=>{
  const locked=document.pointerLockElement===canvas;
  $('flightHint').classList.toggle('hidden', locked || gameState!=='flight');
  if(!locked && gameState==='flight' && !paused && !currentOverlay && !suppressLockPause && run.started){
    openPause();
  }
  suppressLockPause=false;
});
document.addEventListener('mousemove',e=>{
  if(document.pointerLockElement===canvas && gameState==='flight' && !paused){
    const sens=0.0021*(settings.sensitivity/100);
    lookDX+=e.movementX*sens;
    lookDY+=e.movementY*sens*(settings.invertY?-1:1);
  }
});
canvas.addEventListener('mousedown',e=>{
  AudioSys.init();
  if(gameState==='hangar'){ hangarDrag={x:e.clientX,y:e.clientY}; return; }
  if(gameState!=='flight'||paused||currentOverlay) return;
  if(document.pointerLockElement!==canvas && !touchInput.active){ lockPointer(); return; }
  if(e.button===0) mouseFire=true;
  if(e.button===2) mouseBeam=true;
});
window.addEventListener('mouseup',e=>{
  if(e.button===0) mouseFire=false;
  if(e.button===2) mouseBeam=false;
  hangarDrag=null;
});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  if(gameState==='hangar'){ orbit.dist=clamp(orbit.dist+Math.sign(e.deltaY)*0.8,4.5,15); }
  else if(gameState==='flight'){ camDistUser=clamp(camDistUser+Math.sign(e.deltaY)*0.7,4.2,14); }
},{passive:false});
canvas.addEventListener('pointermove',e=>{
  if(hangarDrag && gameState==='hangar'){
    orbit.angle-=(e.clientX-hangarDrag.x)*0.008;
    orbit.autoT=6;
    hangarDrag={x:e.clientX,y:e.clientY};
  }
});
let mouseFire=false, mouseBeam=false;
window.addEventListener('blur',()=>{ for(const k in keys) keys[k]=false; mouseFire=mouseBeam=false; });

window.addEventListener('keydown',e=>{
  AudioSys.init();
  if(['Space','Tab','ArrowUp','ArrowDown'].includes(e.code)) e.preventDefault();
  if(e.code==='Tab') focusHeld=true;
  keys[e.code]=true;
  if(e.repeat) return;
  handleKeyPress(e.code);
});
window.addEventListener('keyup',e=>{
  keys[e.code]=false;
  if(e.code==='Tab') focusHeld=false;
});
function anyOverlayOpen(){ return !!currentOverlay; }
function handleKeyPress(code){
  if(code==='Escape'){
    if(currentOverlay){ closeCurrentOverlay(); return; }
    if(gameState==='trailer'){ endTrailer(); return; }
    if(gameState==='flight' && !paused){ openPause(); return; }
    if(paused){ resumeGame(); return; }
    return;
  }
  if(currentOverlay){
    if(code==='KeyH' && currentOverlay!=='manualOverlay'){ openOverlay('manualOverlay'); }
    return;
  }
  if(gameState==='hangar'){
    if(code==='KeyY'||code==='ArrowRight') selectSuit((currentSuitIdx+1)%SUITS.length);
    else if(code==='ArrowLeft') selectSuit((currentSuitIdx-1+SUITS.length)%SUITS.length);
    else if(code==='Enter') launchGame();
    else if(code==='KeyH') openOverlay('manualOverlay');
    else if(code==='KeyT') startTrailer();
    else if(/^Digit[1-9]$/.test(code)){ const n=parseInt(code.slice(5))-1; if(n<SUITS.length) selectSuit(n); }
    return;
  }
  if(paused){
    if(code==='KeyP') resumeGame();
    else if(code==='KeyR') restartEncounter();
    else if(code==='KeyH') openOverlay('manualOverlay');
    return;
  }
  if(gameState==='dead'){
    if(code==='KeyR') restartEncounter();
    return;
  }
  if(gameState==='trailer'){
    if(code==='KeyT'||code==='Enter') endTrailer();
    return;
  }
  if(gameState==='flight'){
    if(code==='KeyP'){ openPause(); return; }
    if(code==='KeyH'){ openOverlay('manualOverlay'); return; }
    if(code==='KeyR'){ restartEncounter(); return; }
    if(code==='KeyF'){ toggleFlight(); return; }
    if(code==='KeyX'){ triggerEMP(); return; }
    if(code==='KeyJ'){ triggerStrike(); return; }
    if(code==='KeyL'){ triggerDodge(); return; }
    if(code==='KeyU'){ triggerTrick('loop'); return; }
    if(code==='KeyV'){ triggerTrick('flip'); return; }
    if(code==='KeyQ'){ triggerRoll(-1); return; }
    if(code==='KeyE'){ triggerRoll(1); return; }
    if(code==='KeyG'){ teleportPier(); return; }
    if(code==='Digit7'){ teleportMeridian(); return; }
    if(code==='Home'){ teleportTower(); return; }
    if(code==='KeyT'){ startTrailer(); return; }
    if(/^Digit[1-6]$/.test(code)){ setWeapon(parseInt(code.slice(5))-1); return; }
    // double-tap A/D barrel roll
    const now=performance.now();
    if(code==='KeyA'){ if(now-lastTapA<280) triggerRoll(-1); lastTapA=now; }
    if(code==='KeyD'){ if(now-lastTapD<280) triggerRoll(1); lastTapD=now; }
  }
}
let lastTapA=0,lastTapD=0;

/* touch controls */
{
  const joyBase=$('joyBase'), joyNub=$('joyNub');
  let joyId=null, lookId=null, lookLast=null;
  function setJoyFromEvent(e){
    const r=joyBase.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2;
    let dx=(e.clientX-cx)/(r.width/2), dy=(e.clientY-cy)/(r.height/2);
    const len=Math.hypot(dx,dy); if(len>1){dx/=len;dy/=len;}
    joyNub.style.transform=`translate(calc(-50% + ${dx*36}px), calc(-50% + ${dy*36}px))`;
    const dz=settings.deadzone/100*0.4;
    touchInput.mx = Math.abs(dx)>dz?dx:0;
    touchInput.mz = Math.abs(dy)>dz?-dy:0;
  }
  joyBase.addEventListener('pointerdown',e=>{ joyId=e.pointerId; joyBase.setPointerCapture(e.pointerId); touchInput.active=true; setJoyFromEvent(e); e.preventDefault(); });
  joyBase.addEventListener('pointermove',e=>{ if(e.pointerId===joyId) setJoyFromEvent(e); });
  const joyEnd=e=>{ if(e.pointerId===joyId){ joyId=null; touchInput.mx=touchInput.mz=0; joyNub.style.transform='translate(-50%,-50%)'; } };
  joyBase.addEventListener('pointerup',joyEnd); joyBase.addEventListener('pointercancel',joyEnd);
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch' && gameState==='flight' && e.target===canvas){ lookId=e.pointerId; lookLast={x:e.clientX,y:e.clientY}; touchInput.active=true; }
  });
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId===lookId && lookLast){
      const sens=0.005*(settings.sensitivity/100);
      lookDX+=(e.clientX-lookLast.x)*sens; lookDY+=(e.clientY-lookLast.y)*sens*(settings.invertY?-1:1);
      lookLast={x:e.clientX,y:e.clientY};
    }
  });
  const lookEnd=e=>{ if(e.pointerId===lookId){lookId=null;lookLast=null;} };
  canvas.addEventListener('pointerup',lookEnd); canvas.addEventListener('pointercancel',lookEnd);
  document.querySelectorAll('[data-touch]').forEach(btn=>{
    const k=btn.dataset.touch;
    const on=e=>{ e.preventDefault(); btn.classList.add('on'); touchInput[k]=true; touchInput.active=true; AudioSys.init(); };
    const off=e=>{ e.preventDefault(); btn.classList.remove('on'); if(touchInput[k]!==undefined) touchInput[k]=false; };
    btn.addEventListener('pointerdown',on); btn.addEventListener('pointerup',off); btn.addEventListener('pointercancel',off); btn.addEventListener('pointerleave',off);
  });
  if('ontouchstart' in window || navigator.maxTouchPoints>0) touchInput.isTouchDevice=true;
}
window.addEventListener('gamepadconnected',e=>{ lastGamepadIndex=e.gamepad.index; showToast('','CONTROLLER CONNECTED'); });

function pollGamepad(dt){
  padState.mx=0; padState.mz=0; padState.lift=padState.down=padState.boost=padState.fire=padState.beam=false;
  let gp=null;
  try{ const gps=navigator.getGamepads?navigator.getGamepads():[]; for(const g of gps){ if(g){gp=g;break;} } }catch(e){}
  if(!gp) return;
  const dz=settings.deadzone/100;
  const ax=gp.axes[0]||0, ay=gp.axes[1]||0, rx=gp.axes[2]||0, ry=gp.axes[3]||0;
  padState.mx=Math.abs(ax)>dz?ax:0;
  padState.mz=Math.abs(ay)>dz?-ay:0;
  if(gameState==='flight'&&!paused){
    const sens=2.4*(settings.sensitivity/100)*dt;
    if(Math.abs(rx)>dz) lookDX+=rx*sens*3;
    if(Math.abs(ry)>dz) lookDY+=ry*sens*3*(settings.invertY?-1:1);
  }
  const b=i=>!!(gp.buttons[i]&&gp.buttons[i].pressed);
  const bv=i=>gp.buttons[i]?gp.buttons[i].value:0;
  padState.lift=b(0); padState.down=b(1);
  padState.boost=b(5)||bv(7)>0.25;
  padState.fire=bv(7)>0.25;
  padState.beam=bv(6)>0.25;
  const pressed=i=>b(i)&&!padState.prevButtons[i];
  if(gameState==='flight'&&!paused){
    if(pressed(2)) triggerEMP();
    if(pressed(3)) triggerDodge();
    if(pressed(9)) openPause();
  }
  if(gameState==='hangar'){
    if(pressed(5)) selectSuit((currentSuitIdx+1)%SUITS.length);
    if(pressed(4)) selectSuit((currentSuitIdx-1+SUITS.length)%SUITS.length);
    if(pressed(0)) launchGame();
  }
  padState.prevButtons=gp.buttons.map(x=>x.pressed);
}

/* ============================ PLAYER ACTIONS ============================ */
function toggleFlight(){
  if(gameState!=='flight') return;
  if(player.flying){
    player.flying=false;
    showToast('','THRUSTERS OFF — DESCENDING');
  } else if(player.grounded){
    if(player.energy<4){ showToast('NO THRUSTER ENERGY','COLLECT ENERGY ORBS'); return; }
    player.flying=true; player.grounded=false;
    player.vel.y=Math.max(player.vel.y,5);
    AudioSys.launchSound();
    burst(_v1.set(player.pos.x,player.pos.y+0.3,player.pos.z),0x9beaff,22,7,0.5,-2);
  }
}
function triggerStrike(){
  if(gameState!=='flight'||paused) return;
  player.punchT=0.32; player.punchSide*=-1;
  AudioSys.noise(0.15,0.14,'flight',1600);
  let hit=false;
  for(const d of drones){
    if(!d.alive||d.stunT>0) continue;
    if(d.group.position.distanceTo(player.pos)<4.6){
      damageDrone(d,110,d.group.position.clone(),true);
      d.vel.add(_v1.copy(d.group.position).sub(player.pos).normalize().multiplyScalar(16));
      hit=true;
    }
  }
  if(hit){ showToast('STRIKE!','+150'); addScore(150); }
}
let dodgeCooldown=0;
function triggerDodge(){
  if(gameState!=='flight'||paused||dodgeCooldown>0) return;
  dodgeCooldown=0.9;
  fwd3(_v1); right3(_v2);
  const fi=(keys.KeyW?1:0)-(keys.KeyS?1:0)+touchInput.mz+padState.mz;
  const si=(keys.KeyD?1:0)-(keys.KeyA?1:0)+touchInput.mx+padState.mx;
  _v3.set(0,0,0).addScaledVector(_v1,fi).addScaledVector(_v2,si);
  if(_v3.lengthSq()<0.01) _v3.copy(_v1).multiplyScalar(-1);
  _v3.normalize();
  player.vel.addScaledVector(_v3,24);
  player.vel.y+=3;
  player.invulnT=Math.max(player.invulnT,0.35);
  AudioSys.dodge();
  spawnShock(_v1.copy(player.pos).setY(player.pos.y+1.1),0x9beaff,7);
  burst(player.pos,0x67e8f9,16,8,0.4,0);
}
function triggerRoll(dir){
  if(gameState!=='flight'||paused||!player.flying||player.rollT>0) return;
  player.rollT=0.55; player.rollDir=dir; player.invulnT=Math.max(player.invulnT,0.45);
  right3(_v1); player.vel.addScaledVector(_v1,dir*13);
  AudioSys.dodge();
}
function triggerTrick(type){
  if(gameState!=='flight'||paused||!player.flying||player.trickType) return;
  player.trickType=type; player.trickDur=type==='loop'?0.95:0.8; player.trickT=0;
  AudioSys.trick();
  const label=type==='loop'?'LOOP-THE-LOOP!':'BACKFLIP!';
  showTrick(label+'  +'+(type==='loop'?200:150));
  addScore(type==='loop'?200:150);
}
let empCooldown=0;
function triggerEMP(){
  if(gameState!=='flight'||paused||empCooldown>0) return;
  empCooldown=1.4;
  AudioSys.emp();
  player.punchT=0.3;
  const center=_v1.copy(player.pos); center.y+=1.1;
  spawnShock(center,0xa5f3fc,30);
  spawnShock(center,0xffffff,18);
  burst(center,0x9beaff,40,20,0.7,0);
  shake=Math.max(shake,0.35);
  let stunned=0;
  for(const d of drones){
    if(!d.alive) continue;
    const dist=d.group.position.distanceTo(center);
    if(dist<30){
      d.stunT=4; d.eyeMat.emissive.set(0x22d3ee);
      damageDrone(d,22,d.group.position.clone(),false,true);
      stunned++;
    }
  }
  for(const p of projectiles){ if(p.active&&p.hostile){ p.active=false; p.g.visible=false; } }
  if(stunned>0) showToast('EMP BLAST','DRONES STUNNED ×'+stunned);
  explodeAoE(center,10,14,false);
}
function teleportTo(x,y,z,yaw,flying){
  player.pos.set(x,y,z); player.vel.set(0,0,0); player.yaw=yaw; player.pitch=flying?0.15:0.02;
  player.flying=flying; player.grounded=!flying;
  camSnap=true;
}
function teleportTower(){ teleportTo(TOWER.x,TOWER.topY,TOWER.z,0,false); showToast('SEA TOWER','RUNWAY AHEAD'); AudioSys.ui(); }
function teleportPier(){ teleportTo(34,0.4,204,Math.PI,false); showToast('NORTHSTAR PIER','WATCH FOR THE HARBOR BOAT'); AudioSys.ui(); }
function teleportMeridian(){ teleportTo(0,168,-165,0.5,true); player.vel.set(0,0,14); showToast('ABOVE THE CLOUDS','MERIDIAN'); AudioSys.ui(); }

function addScore(n){
  run.score+=n;
  lifetime.bestScore=Math.max(lifetime.bestScore,run.score);
}
let toastTimer=null;
function showToast(title,sub=''){
  const t=$('toast');
  t.innerHTML=(title?title:'')+(sub?`<small>${sub}</small>`:'');
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.classList.remove('show'),2200);
}
function showTrick(text){
  const t=$('trickPop'); t.textContent=text;
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
}
function showHitmarker(){
  const h=$('hitmarker'); h.classList.remove('show'); void h.offsetWidth; h.classList.add('show');
}

/* ============================ COMBAT / DAMAGE ============================ */
function damagePlayer(amount,fromPos=null){
  if(gameState!=='flight'||player.health<=0||gameState==='trailer') return;
  if(player.invulnT>0) amount*=0.25;
  if(player.guarding) amount*=0.15;
  player.health=Math.max(0,player.health-amount);
  const f=$('damageFlash'); f.style.opacity=clamp(amount/14,0.25,0.9);
  clearTimeout(damagePlayer._t);
  damagePlayer._t=setTimeout(()=>f.style.opacity=0,160);
  shake=Math.max(shake,clamp(amount*0.02,0.08,0.4));
  if(hurtSoundT<=0){ AudioSys.hurt(); hurtSoundT=0.25; }
  if(fromPos){
    _v1.copy(player.pos).sub(fromPos); _v1.y=0;
    if(_v1.lengthSq()>0.01) player.vel.addScaledVector(_v1.normalize(),amount*0.22);
  }
  if(player.health<=0) armorOffline();
}
function armorOffline(){
  player.health=0; player.flying=false; player.grounded=false;
  player.vel.y=Math.max(player.vel.y,7);
  explosionFX(_v1.copy(player.pos).setY(player.pos.y+1.2),true);
  AudioSys.explosion(true); AudioSys.setBeam(false);
  shake=1.1;
  player.deadT=1.15;
  gameState='dead';
  suppressLockPause=true;
  document.exitPointerLock&&document.exitPointerLock();
}
function damageDrone(d,dmg,hitPos,melee=false,noKillCredit=false){
  if(!d.alive) return;
  d.hp-=dmg;
  d.aggroT=9;
  burst(hitPos||d.group.position,0xffc266,10,10,0.45,-3);
  showHitmarker();
  if(d.hp<=0){
    d.alive=false; d.group.visible=false; d.respawnT=gameMode==='invasion'?5:8;
    explosionFX(d.group.position,true);
    AudioSys.explosion(true);
    lifetime.enemies++; run.drones++;
    if(!noKillCredit){
      addScore(melee?350:250);
      showToast(melee?'MELEE TAKEDOWN':'DRONE DESTROYED','+'+(melee?350:250));
    }
    if(Math.random()<0.55){
      const orb=orbs.find(o=>!o.active);
      if(orb){ orb.active=true; orb.group.visible=true; orb.group.position.copy(d.group.position); orb.group.userData.baseY=d.group.position.y; }
    }
    mission.dronesDone=Math.min(gameMode==='invasion'?5:3, mission.dronesDone+1);
    explodeAoE(d.group.position,7,24,false);
    updateObjective();
    saveStats();
  }
}
function damageBuilding(b,amount,pos){
  if(!b||b.collapsed) return;
  if(!b.scorched){ b.scorched=true; lifetime.damageArea=Math.round(lifetime.damageArea + b.w*b.d*0.08); }
  b.damage+=amount*(0.55+suit().impact*0.45);
  if(pos && Math.random()<0.6) spawnSmoke(pos,rand(2.5,5),rand(2,3.6),1.8,0.5);
  const threshold=b.h*2.0+70;
  if(b.damage>threshold){
    b.collapsed=true; b.collapseT=0;
    lifetime.collapses++; lifetime.damageArea=Math.round(lifetime.damageArea+b.w*b.d*0.45); lifetime.carsDamaged=lifetime.carsDamaged;
    explosionFX(_v1.set(b.x,b.h*0.4,b.z),true);
    explosionFX(_v1.set(b.x,2,b.z),false);
    spawnDebris(_v1.set(b.x,b.h*0.7,b.z),18,13);
    AudioSys.explosion(true);
    shake=Math.max(shake,0.5);
    showToast('STRUCTURE COLLAPSED','CITY DAMAGE LOGGED');
    saveStats();
  }
}
function damageCar(car){
  if(car.damaged) return;
  car.damaged=true; car.speed=0;
  lifetime.carsDamaged++;
  spawnSmoke(car.group.position.clone().setY(car.group.position.y+1.2),2.4,3,1.4,0.6);
  saveStats();
}
function explodeAoE(pos,radius,dmg,hitFlash=true){
  for(const b of buildings){
    if(b.collapsed) continue;
    const closestX=clamp(pos.x,b.x-b.w/2,b.x+b.w/2), closestZ=clamp(pos.z,b.z-b.d/2,b.z+b.d/2);
    const dist=Math.hypot(pos.x-closestX,Math.max(0,Math.min(pos.y,b.h)-pos.y),pos.z-closestZ);
    if(dist<radius) damageBuilding(b,dmg*(1-dist/(radius*1.6)),V3(pos.x,clamp(pos.y,1,b.h),pos.z));
  }
  for(const c of cars){
    if(Math.random()<0.5) continue;
    if(c.group.position.distanceTo(pos)<radius+2) damageCar(c);
  }
  for(const l of lamps){
    if(l.down) continue;
    if(Math.hypot(l.x-pos.x,l.z-pos.z)<radius && pos.y<9){
      l.down=true; l.head.scale.setScalar(0.01); l.headMat.emissiveIntensity=0;
      lifetime.lightsDown++; saveStats();
    }
  }
}
const WEAPONS=[
  {name:'Pulse', rate:0.16, dmg:30, speed:140, cost:0.6},
  {name:'Burst', rate:0.075, dmg:12, speed:130, cost:0.8},
  {name:'Missile', rate:0.55, dmg:88, speed:58, cost:4},
  {name:'EMP', rate:1.0, dmg:0, speed:0, cost:6},
  {name:'Scatter', rate:0.52, dmg:16, speed:115, cost:3},
  {name:'Railgun', rate:0.9, dmg:155, speed:280, cost:9},
];
let fireCooldown=0, fireSide=1;
function setWeapon(i){
  weaponIdx=clamp(i,0,5);
  document.querySelectorAll('.wslot').forEach((el,j)=>el.classList.toggle('active',j===weaponIdx));
  AudioSys.ui();
  showToast('','WEAPON — '+WEAPONS[weaponIdx].name.toUpperCase());
}
document.querySelectorAll('.wslot').forEach(el=>{
  el.addEventListener('click',()=>setWeapon(parseInt(el.dataset.w)));
  el.style.pointerEvents='auto';
});
function aimOriginAndDir(origin,dir){
  fwd3(dir);
  if(armorParts){
    const hand=fireSide<0?armorParts.handL:armorParts.handR;
    hand.getWorldPosition(origin);
  } else origin.copy(player.pos);
  _v4.copy(player.pos).addScaledVector(dir,70); _v4.y+=1.1;
  _v5.copy(_v4).sub(origin).normalize();
  dir.copy(_v5);
  return dir;
}
function fireWeapon(){
  const w=WEAPONS[weaponIdx];
  if(weaponIdx===3){ triggerEMP(); return; }
  if(player.energy<w.cost) return;
  player.energy=Math.max(0,player.energy-w.cost);
  fireSide*=-1;
  const origin=_v1.clone(), dir=_v2.clone();
  aimOriginAndDir(origin,dir);
  player.fireAnimT=0.16; player.punchT=Math.max(player.punchT,0.12); player.punchSide=fireSide;
  $('crosshair').classList.add('firing');
  setTimeout(()=>$('crosshair').classList.remove('firing'),70);
  const spreadFor=(s)=>{ dir.x+=rand(-s,s); dir.y+=rand(-s,s); dir.z+=rand(-s,s); dir.normalize(); };
  if(weaponIdx===2){
    let target=null,best=1e9;
    for(const d of drones){ if(!d.alive) continue; const dist=d.group.position.distanceTo(player.pos); if(dist<140&&dist<best){best=dist;target=d;} }
    const p=fireProjectile(origin,dir,w.speed,w.dmg,'missile',target,false,0xffc266);
    if(p){ p.core.scale.set(1.1,1.1,2.4); p.g.lookAt(_v3.copy(origin).add(dir)); }
    AudioSys.missile();
  } else if(weaponIdx===4){
    for(let i=0;i<6;i++){ const d2=dir.clone(); d2.x+=rand(-0.09,0.09); d2.y+=rand(-0.09,0.09); d2.z+=rand(-0.09,0.09); d2.normalize(); fireProjectile(origin,d2,w.speed,w.dmg,'scatter',null,false,0xffb703); }
    AudioSys.noise(0.22,0.22,'fx',1400);
    burst(origin,0xffc266,8,5,0.25,0,dir,0.4);
  } else if(weaponIdx===5){
    const p=fireProjectile(origin,dir,w.speed,w.dmg,'rail',null,false,0xc4b5fd);
    if(p) p.pierce=true;
    AudioSys.rail();
    shake=Math.max(shake,0.22);
    burst(origin,0xc4b5fd,14,7,0.35,0,dir,0.2);
  } else {
    spreadFor(weaponIdx===1?0.022:0.005);
    fireProjectile(origin,dir,w.speed,w.dmg,'pulse',null,false,weaponIdx===1?0xa5f3fc:0x9beaff);
    weaponIdx===1?AudioSys.shoot():AudioSys.shoot();
    if(weaponIdx===0) burst(origin,0x9beaff,3,3,0.18,0,dir,0.2);
  }
  // slight recoil
  player.vel.addScaledVector(dir,-0.35);
}
let beamWasOn=false;
function updateBeam(dt,wantBeam){
  const active = wantBeam && gameState==='flight' && !paused && player.energy>1 && player.health>0;
  if(!active){
    if(beamWasOn){ AudioSys.setBeam(false); beamWasOn=false; }
    beamCore.visible=beamOuter.visible=false;
    return;
  }
  beamWasOn=true; AudioSys.setBeam(true);
  player.energy=Math.max(0,player.energy-30*dt);
  player.fireAnimT=0.12;
  fwd3(_v5);
  const origin=_v1.copy(player.pos).addScaledVector(_v5,0.7); origin.y+=1.25;
  // target search
  let target=null,bestScore=-1;
  for(const d of drones){
    if(!d.alive||d.stunT>0) continue;
    _v2.copy(d.group.position).sub(origin);
    const dist=_v2.length(); if(dist>115||dist<2) continue;
    const dot=_v2.normalize().dot(_v5);
    if(dot>0.985 && dot>bestScore){ bestScore=dot; target=d; }
  }
  // march ray for building/ground hit
  let end=_v2.copy(origin).addScaledVector(_v5,115);
  let hitBuilding=null, hitDist=115;
  if(target){ const td=origin.distanceTo(target.group.position); hitDist=td; end.copy(target.group.position); }
  for(let s=2;s<hitDist;s+=2){
    _v3.copy(origin).addScaledVector(_v5,s);
    const gh=groundHeightAt(_v3.x,_v3.z,_v3.y+3);
    let inside=false;
    for(const c of colliders){
      const cr=c.building?c.building.currentRoof:c.h;
      if(_v3.x>c.minX&&_v3.x<c.maxX&&_v3.z>c.minZ&&_v3.z<c.maxZ&&_v3.y<cr&&!c.building?.collapsed){ inside=true; hitBuilding=c.building; break; }
    }
    if(inside || _v3.y<=gh+0.25){ end.copy(_v3); hitDist=s; break; }
  }
  const len=origin.distanceTo(end);
  for(const [mesh] of [[beamCore],[beamOuter]]){
    mesh.visible=true;
    mesh.position.copy(origin);
    mesh.scale.set(1,len,1);
    _v3.copy(end).sub(origin).normalize();
    mesh.quaternion.setFromUnitVectors(_v4.set(0,1,0),_v3);
  }
  beamOuter.material.opacity=0.20+Math.random()*0.12;
  burst(end,0xa5f3fc,2,6,0.3,-1);
  if(target){
    damageDrone(target,135*dt,end.clone());
    target.vel.addScaledVector(_v3,6*dt);
  } else if(hitBuilding){
    damageBuilding(hitBuilding,80*dt,end.clone());
  } else if(end.y<=groundHeightAt(end.x,end.z,end.y+3)+0.4){
    if(Math.random()<dt*8) spawnSmoke(end,2,1.6,1.2,0.4);
  }
  shake=Math.max(shake,0.06);
}
function updateProjectiles(dt){
  for(const p of projectiles){
    if(!p.active) continue;
    p.life-=dt;
    if(p.life<=0){ p.active=false; p.g.visible=false; continue; }
    if(p.kind==='missile'&&p.target&&p.target.alive){
      _v1.copy(p.target.group.position).addScaledVector(p.target.vel,0.25).sub(p.g.position).normalize();
      _v2.copy(p.vel).normalize().lerp(_v1,clamp(3.2*dt,0,1)).normalize();
      const sp=Math.min(95,p.vel.length()+60*dt);
      p.vel.copy(_v2).multiplyScalar(sp);
      p.g.lookAt(_v3.copy(p.g.position).add(p.vel));
      p.trail-=dt;
      if(p.trail<=0){ p.trail=0.03; spawnParticle(p.g.position.x,p.g.position.y,p.g.position.z,rand(-1,1),rand(-1,1),rand(-1,1),0.4,0xffc266,-1,1); }
    }
    p.vel.y-=p.grav*dt;
    const prev=_v3.copy(p.g.position);
    p.g.position.addScaledVector(p.vel,dt);
    const pos=p.g.position;
    // trail for rail
    if(p.kind==='rail'){ spawnParticle(pos.x,pos.y,pos.z,0,0,0,0.25,0xc4b5fd,0,0); }
    const gh=groundHeightAt(pos.x,pos.z,pos.y+2);
    let hitWall=false,hitB=null;
    for(const c of colliders){
      const cr=c.building?c.building.currentRoof:c.h;
      if(pos.x>c.minX&&pos.x<c.maxX&&pos.z>c.minZ&&pos.z<c.maxZ&&pos.y<cr&&!(c.building&&c.building.collapsed)){ hitWall=true; hitB=c.building; break; }
    }
    if(p.hostile){
      _v1.copy(player.pos); _v1.y+=1.1;
      if(pos.distanceToSquared(_v1)<3.1){
        if(player.guarding){ burst(pos,0x67e8f9,10,7,0.3,0); }
        else damagePlayer(p.dmg,pos);
        p.active=false; p.g.visible=false; continue;
      }
      if(hitWall||pos.y<=gh+0.15){ burst(pos,0xff5566,5,6,0.3,-2); p.active=false; p.g.visible=false; continue; }
      continue;
    }
    // player projectiles vs drones
    let consumed=false;
    for(const d of drones){
      if(!d.alive) continue;
      if(pos.distanceToSquared(d.group.position)<2.9){
        damageDrone(d,p.dmg,pos.clone());
        if(p.kind==='missile'){ explosionFX(pos,false); AudioSys.explosion(false); explodeAoE(pos,8,p.dmg*0.4,false); }
        if(!p.pierce){ consumed=true; }
        break;
      }
    }
    if(consumed){ p.active=false; p.g.visible=false; continue; }
    if(hitWall||pos.y<=gh+0.15){
      burst(pos,p.kind==='missile'?0xffa03c:0x9beaff,p.kind==='missile'?20:7,p.kind==='missile'?12:7,0.5,-3);
      if(p.kind==='missile'||p.kind==='rail'){ explosionFX(pos,p.kind==='rail'); AudioSys.explosion(p.kind==='rail'); explodeAoE(pos,p.kind==='rail'?7:9,p.dmg*0.4,false); }
      if(hitB) damageBuilding(hitB,p.dmg*0.7,pos.clone());
      p.active=false; p.g.visible=false;
    }
  }
}

/* ============================ PHYSICS ============================ */
function updatePlayer(dt){
  const s=suit();
  // look
  player.yaw-=lookDX;
  player.pitch=clamp(player.pitch-lookDY,-1.15,1.25);
  lookDX=0; lookDY=0;
  timeScale = focusHeld && gameState==='flight' && !paused ? 0.35 : 1;

  const fIn=((keys.KeyW?1:0)-(keys.KeyS?1:0))+touchInput.mz+padState.mz;
  const sIn=((keys.KeyD?1:0)-(keys.KeyA?1:0))+touchInput.mx+padState.mx;
  const lift=!!keys.Space||touchInput.lift||padState.lift;
  const down=!!keys.KeyC||!!keys.ControlLeft||!!keys.ControlRight||touchInput.down||padState.down;
  const boostHeld=((keys.ShiftLeft||keys.ShiftRight)||touchInput.boost||padState.boost);
  player.boosting=boostHeld&&player.energy>1&&(!player.grounded||player.flying);
  player.guarding=!!keys.KeyK && player.energy>1 && gameState==='flight';
  if(player.guarding) player.energy=Math.max(0,player.energy-22*dt);
  dodgeCooldown=Math.max(0,dodgeCooldown-dt);
  empCooldown=Math.max(0,empCooldown-dt);
  fireCooldown=Math.max(0,fireCooldown-dt);
  player.invulnT=Math.max(0,player.invulnT-dt);
  player.rollT=Math.max(0,player.rollT-dt);
  player.punchT=Math.max(0,player.punchT-dt);
  player.fireAnimT=Math.max(0,player.fireAnimT-dt);
  hurtSoundT=Math.max(0,hurtSoundT-dt);

  const wantFire=(mouseFire||touchInput.fire||padState.fire)&&document.pointerLockElement===canvas||(touchInput.fire&&gameState==='flight');
  const wantBeam=(mouseBeam||touchInput.beam||padState.beam);
  if(gameState==='flight'&&!paused){
    if(wantBeam) updateBeam(dt,true);
    else updateBeam(dt,false);
    if(wantFire&&fireCooldown<=0){
      fireWeapon();
      fireCooldown=WEAPONS[weaponIdx].rate;
    }
  } else {
    updateBeam(dt,false);
  }

  const fwd=fwd3(_v1), right=right3(_v2);
  const prevPos=_v3.copy(player.pos).clone();
  let thrustVisual=0;

  if(player.flying){
    const boostMul=player.boosting?1.6:1;
    const accel=s.accel*0.42*boostMul;
    _v4.set(0,0,0)
      .addScaledVector(fwd,fIn)
      .addScaledVector(right,sIn);
    _v4.y+=(lift?1:0)-(down?1:0);
    if(_v4.lengthSq()>0.0001){
      _v4.normalize().multiplyScalar(accel*Math.min(1,Math.hypot(fIn,sIn)+(lift||down?0.4:0)));
      // note: combined input normalized, magnitude scaled for diagonal friendliness
      player.vel.addScaledVector(_v4,dt);
      thrustVisual=clamp(Math.hypot(fIn,sIn)+(lift?0.6:0)+(player.boosting?0.7:0),0,1.6);
    }
    player.vel.y-=4.2*dt; // gentle sink, thrusters mostly cancel gravity
    const dampRate=(Math.abs(fIn)+Math.abs(sIn)>0.05)?0.5:1.5;
    player.vel.multiplyScalar(Math.exp(-dampRate*dt));
    const maxSp=s.speed*(player.boosting?1.55:1);
    const sp=player.vel.length();
    if(sp>maxSp) player.vel.multiplyScalar(lerp(1,maxSp/sp,clamp(dt*10,0,1)));
    if(player.boosting) player.energy=Math.max(0,player.energy-26*dt);
    else player.energy=Math.min(100,player.energy+15*dt);
    if(lift) player.energy=Math.max(0,player.energy-3*dt);
    player.thrust=lerp(player.thrust,0.35+thrustVisual*0.5,1-Math.exp(-8*dt));
  } else if(player.grounded){
    const runSpeed=(player.boosting?16.5:9.5)*(0.85+s.agility/300);
    const hFwd=_v4.set(Math.sin(player.yaw),0,Math.cos(player.yaw));
    _v5.set(0,0,0).addScaledVector(hFwd,fIn).addScaledVector(right,sIn);
    if(_v5.lengthSq()>0.0001){
      _v5.normalize().multiplyScalar(runSpeed*Math.min(1,Math.hypot(fIn,sIn)));
      const blend=1-Math.exp(-10*dt);
      player.vel.x=lerp(player.vel.x,_v5.x,blend);
      player.vel.z=lerp(player.vel.z,_v5.z,blend);
      // face movement direction
      const targetYaw=Math.atan2(player.vel.x,player.vel.z);
      let dy=targetYaw-player.yaw;
      while(dy>Math.PI)dy-=Math.PI*2; while(dy<-Math.PI)dy+=Math.PI*2;
      player.yaw+=dy*(1-Math.exp(-10*dt));
      player.runPhase+=Math.hypot(player.vel.x,player.vel.z)*dt*1.35;
    } else {
      const blend=1-Math.exp(-12*dt);
      player.vel.x=lerp(player.vel.x,0,blend); player.vel.z=lerp(player.vel.z,0,blend);
    }
    player.vel.y=0;
    const onRunway=player.pos.y>=TOWER.topY-1.5&&Math.abs(player.pos.x-TOWER.x)<6&&player.pos.z>-42&&player.pos.z<22;
    if((lift||(player.boosting&&fIn>0.4&&onRunway))&&player.energy>4){
      player.flying=true; player.grounded=false;
      player.vel.y=5.5;
      AudioSys.launchSound();
      burst(player.pos,0x9beaff,18,7,0.5,-2);
      if(!mission.flown){ /* counted below */ }
    }
    if(player.boosting) player.energy=Math.max(0,player.energy-9*dt);
    else player.energy=Math.min(100,player.energy+10*dt);
    player.thrust=lerp(player.thrust,0,1-Math.exp(-8*dt));
  } else {
    // airborne, thrusters off
    player.vel.y-=24*dt;
    _v4.set(0,0,0).addScaledVector(fwd,fIn*0.35).addScaledVector(right,sIn*0.35);
    _v4.y+=(lift?0.7:0);
    player.vel.addScaledVector(_v4,22*dt);
    player.vel.multiplyScalar(Math.exp(-0.25*dt));
    player.thrust=lerp(player.thrust,0,1-Math.exp(-6*dt));
    if(lift&&player.energy>6){ /* must press F/Space on ground to reignite handled by takeoff only when grounded; allow mid-air reignite: */
      player.flying=true; player.vel.y+=30*dt; player.energy-=10*dt;
    }
  }

  // integrate with substeps (fast flight)
  const speed=player.vel.length();
  const steps=clamp(Math.ceil((speed*dt)/3),1,5);
  const sdt=dt/steps;
  let landedImpact=0;
  for(let step=0;step<steps;step++){
    player.pos.addScaledVector(player.vel,sdt);
    // building side collision
    if(player.pos.y>0.4){
      for(const c of colliders){
        const roof=c.building?c.building.currentRoof:c.h;
        if(player.pos.x>c.minX-0.7&&player.pos.x<c.maxX+0.7&&player.pos.z>c.minZ-0.7&&player.pos.z<c.maxZ+0.7&&player.pos.y<roof-0.5){
          const pushL=player.pos.x-(c.minX-0.7), pushR=(c.maxX+0.7)-player.pos.x;
          const pushB=player.pos.z-(c.minZ-0.7), pushF=(c.maxZ+0.7)-player.pos.z;
          const m=Math.min(pushL,pushR,pushB,pushF);
          const impact=Math.hypot(player.vel.x,player.vel.z);
          if(m===pushL){player.pos.x=c.minX-0.7; if(player.vel.x>0)player.vel.x*=-0.25;}
          else if(m===pushR){player.pos.x=c.maxX+0.7; if(player.vel.x<0)player.vel.x*=-0.25;}
          else if(m===pushB){player.pos.z=c.minZ-0.7; if(player.vel.z>0)player.vel.z*=-0.25;}
          else {player.pos.z=c.maxZ+0.7; if(player.vel.z<0)player.vel.z*=-0.25;}
          if(impact>16&&step===0){
            damagePlayer((impact-14)*0.55*s.impact,player.pos.clone().add(_v1.set(0,0.4,0)));
            burst(player.pos,0xffc266,16,9,0.5,-4);
            AudioSys.explosion(false);
            if(c.building) damageBuilding(c.building,impact*1.4*s.impact,player.pos.clone());
          }
        }
      }
    }
    // ground / roof contact
    const gh=groundHeightAt(player.pos.x,player.pos.z,player.pos.y+1.2);
    if(player.pos.y<=gh+0.02){
      const impactV=-player.vel.y;
      player.pos.y=gh;
      if(!player.grounded||player.flying){
        landedImpact=Math.max(landedImpact,impactV);
        if(impactV>10){
          burst(player.pos,0xcfd8e3,Math.min(30,impactV),9,0.6,-5);
          spawnShock(_v1.copy(player.pos).setY(gh+0.4),0xcfd8e3,impactV>22?13:8);
          AudioSys.explosion(false);
          if(impactV>26) damagePlayer((impactV-24)*1.1*s.impact,null);
          if(impactV>20){
            // landing damage to surface underfoot
            for(const c of colliders){ if(player.pos.x>c.minX&&player.pos.x<c.maxX&&player.pos.z>c.minZ&&player.pos.z<c.maxZ&&c.building&&Math.abs(c.h-gh)<2) damageBuilding(c.building,impactV*2.2*s.impact,player.pos.clone()); }
            lifetime.damageArea+=3;
          }
        }
        shake=Math.max(shake,clamp(impactV*0.012,0,0.35));
      }
      player.vel.y=0;
      player.grounded=true;
      if(player.flying && (down||impactV>1.5)){ player.flying=false; }
      else if(player.flying && gh<player.pos.y-1){ /* handled above */ }
      // if flying and just touching while holding down/lift balance, keep flying hover:
      if(player.flying && impactV<=1.5 && !down){ player.pos.y=gh+0.02; }
    } else {
      if(player.grounded){
        if(gh<player.pos.y-0.45){ player.grounded=false; }
        else player.pos.y=lerp(player.pos.y,gh,1-Math.exp(-18*dt));
      }
    }
  }
  // world bounds
  const horizR=Math.hypot(player.pos.x,player.pos.z+40);
  if(horizR>780){ player.pos.x*=780/horizR; player.pos.z=(player.pos.z+40)*(780/horizR)-40; }
  if(player.pos.y>235){ player.pos.y=235; player.vel.y=Math.min(player.vel.y,0); }
  if(player.pos.y<0.1){ player.pos.y=0.1; }
  // boat carrying
  if(player.grounded&&boatGroup){
    const bx=boatGroup.position.x,bz=boatGroup.position.z;
    if(Math.abs(player.pos.x-bx)<17&&Math.abs(player.pos.z-bz)<4.6){ player.pos.x+=boatGroup.userData.delta||0; }
  }

  // distance + stats bookkeeping
  const moved=player.pos.distanceTo(prevPos);
  const kmh=player.vel.length()*3.6;
  if(player.flying||!player.grounded){
    lifetime.flightKm+=moved/1000;
    run.sessionFlight+=moved/1000; run.currentFlight+=moved;
    lifetime.longestFlight=Math.max(lifetime.longestFlight,run.currentFlight/1000);
    run.longestSession=Math.max(run.longestSession,run.currentFlight/1000);
    lifetime.topSpeed=Math.max(lifetime.topSpeed,Math.round(kmh));
    lifetime.peakAlt=Math.max(lifetime.peakAlt,Math.round(player.pos.y));
    if(!mission.flown&&player.flying&&(moved>1)){
      const fromTower=Math.hypot(player.pos.x-TOWER.x,player.pos.z-TOWER.z);
      if(fromTower>26||player.pos.y>TOWER.topY+8){ mission.flown=true; mission.stage=Math.max(mission.stage,1); updateObjective(); showToast('','AIRBORNE — CLEAR THE GOLD RINGS'); }
    }
  } else {
    lifetime.runKm+=moved/1000;
    run.sessionRun+=moved/1000;
    run.currentFlight=0;
  }
  if(player.grounded&&player.flying) player.flying=false;
  if(player.grounded) run.currentFlight=0;
  player.lastLandingSlam=landedImpact;

  AudioSys.updateFlight(clamp(player.vel.length()/90,0,1), player.thrust, dt);
}

/* ============================ POSE + CAMERA ============================ */
let modelYaw=0;
function angleLerp(a,b,t){
  let d=b-a;
  while(d>Math.PI)d-=Math.PI*2; while(d<-Math.PI)d+=Math.PI*2;
  return a+d*t;
}
function updateArmorPose(dt,t){
  if(!armorParts) return;
  const P=armorParts;
  const horizSpeed=Math.hypot(player.vel.x,player.vel.z);
  let flyTarget=0;
  if(gameState==='flight') flyTarget=player.flying?1:(!player.grounded?0.65:0);
  else if(gameState==='trailer') flyTarget=trailer.t>3.2?1:0;
  else if(gameState==='dead') flyTarget=player.grounded?0.15:0.5;
  player.flyBlend=lerp(player.flyBlend,flyTarget,1-Math.exp(-7*Math.max(dt,0.0001)));
  const fb=player.flyBlend;
  const runAmt=clamp(horizSpeed/10,0,1)*(player.grounded?1:0);
  const s=Math.sin(player.runPhase);
  const mix3=(stand,run,fly)=>lerp(lerp(stand,run,runAmt),fly,fb);

  playerGroup.position.copy(player.pos);
  const targetYaw=gameState==='hangar'?0:player.yaw;
  modelYaw=angleLerp(modelYaw,targetYaw,1-Math.exp(-14*Math.max(dt,0.0001)));
  playerGroup.rotation.y=modelYaw;

  // tricks on visualGroup
  visualGroup.rotation.set(0,0,0);
  visualGroup.position.y=Math.sin(t*2.1)*0.035*fb;
  if(player.rollT>0){
    const p=1-player.rollT/0.55;
    visualGroup.rotation.z=player.rollDir*p*Math.PI*2;
  }
  if(player.trickType){
    player.trickT+=dt;
    const p=clamp(player.trickT/player.trickDur,0,1);
    const e=p<0.5?2*p*p:1-Math.pow(-2*p+2,2)/2;
    if(player.trickType==='loop') visualGroup.rotation.x=e*Math.PI*2;
    else visualGroup.rotation.x=-e*Math.PI*2;
    if(p>=1) player.trickType=null;
  }

  const runLean=runAmt*0.16;
  bodyGroup.rotation.x=fb*(Math.PI/2-player.pitch*0.8)+runLean+(gameState==='dead'?0.35:0);
  bodyGroup.position.y=Math.sin(t*1.7)*0.015*(1-fb);

  const flap=Math.sin(t*2.7)*0.06;
  let shLx=mix3(0.03,-s*0.75,0.98+flap);
  let shRx=mix3(0.03,s*0.75,0.98-flap);
  let shLz=mix3(-0.14,-0.1,-0.38), shRz=mix3(0.14,0.1,0.38);
  let elLx=mix3(-0.2,-0.95+s*0.25,0.5), elRx=mix3(-0.2,-0.95-s*0.25,0.5);
  const hipLx=mix3(0.02,s*0.85,0.22), hipRx=mix3(0.02,-s*0.85,0.22);
  const kneeLx=mix3(0.05,0.25+Math.abs(Math.sin(player.runPhase))*0.75,0.28);
  const kneeRx=mix3(0.05,0.25+Math.abs(Math.cos(player.runPhase))*0.75,0.28);

  // firing / strike arm points forward (overhead in flight)
  const punchX=lerp(-1.35,-2.65,fb);
  if(player.punchT>0){
    if(player.punchSide<0){ shLx=punchX; elLx=-0.08; shLz=-0.05; }
    else { shRx=punchX; elRx=-0.08; shRz=0.05; }
  }
  if(player.guarding){
    shLx=lerp(shLx,-1.5,0.85); shRx=lerp(shRx,-1.5,0.85);
    shLz=lerp(shLz,0.72,0.85); shRz=lerp(shRz,-0.72,0.85);
    elLx=elRx=-0.7;
  }
  P.shoulderL.rotation.set(shLx,0,shLz);
  P.shoulderR.rotation.set(shRx,0,shRz);
  P.elbowL.rotation.set(elLx,0,0);
  P.elbowR.rotation.set(elRx,0,0);
  P.hipL.rotation.set(hipLx,0,0.03);
  P.hipR.rotation.set(hipRx,0,-0.03);
  P.kneeL.rotation.set(kneeLx,0,0);
  P.kneeR.rotation.set(kneeRx,0,0);
  P.head.rotation.set(-fb*1.25-player.pitch*0.12,0,0);
  P.torso.rotation.y=runAmt*Math.sin(player.runPhase)*0.08;

  // thruster flames
  const th=player.thrust;
  const showFlames=th>0.06&&gameState!=='dead';
  for(const k of ['bootL','bootR']){
    const f=P.flames[k]; if(!f)continue;
    f.visible=showFlames&&fb>0.25;
    const sc=0.35+th*1.1; f.scale.set(1,sc,1);
  }
  for(const k of ['palmL','palmR']){
    const f=P.flames[k]; if(!f)continue;
    const firingArm=(k==='palmL'&&player.punchSide<0||k==='palmR'&&player.punchSide>0)&&player.fireAnimT>0;
    f.visible=showFlames&&fb>0.4||firingArm;
    const sc=firingArm?0.5:0.3+th*0.7; f.scale.set(1,sc,1);
  }
  if(P.flames.pack){ P.flames.pack.visible=showFlames&&fb>0.3; P.flames.pack.scale.set(1,0.3+th,1); }
  if(armorMats) armorMats.glow.emissiveIntensity=2.7+Math.sin(t*4)*0.45+th*1.4;
  if(P.arcGlow) P.arcGlow.material.opacity=0.65+Math.sin(t*3)*0.2+th*0.2;

  // exhaust particles while thrusting hard
  if(showFlames&&fb>0.5&&Math.random()<dt*70){
    _v1.copy(player.pos); _v1.y+=0.3;
    spawnParticle(_v1.x+rand(-0.3,0.3),_v1.y,_v1.z+rand(-0.3,0.3),rand(-1,1),rand(-4,-1),rand(-1,1),rand(0.25,0.5),0x67e8f9,-1,1);
  }
  // shield
  shieldMesh.visible=player.guarding&&gameState==='flight';
  if(shieldMesh.visible){
    shieldMesh.position.copy(player.pos); shieldMesh.position.y+=1.05;
    shieldMesh.scale.setScalar(1+Math.sin(t*11)*0.05);
    shieldMesh.material.opacity=0.14+Math.random()*0.08;
  }
}

function updateCamera(dt,t){
  if(gameState==='hangar'){
    orbit.autoT=Math.max(0,orbit.autoT-dt);
    if(orbit.autoT<=0) orbit.angle+=dt*0.1;
    _v1.set(player.pos.x+Math.sin(orbit.angle)*orbit.dist, player.pos.y+2.5, player.pos.z+Math.cos(orbit.angle)*orbit.dist);
    if(camSnap){ camera.position.copy(_v1); camSnap=false; }
    else camera.position.lerp(_v1,1-Math.exp(-8*dt));
    camera.lookAt(player.pos.x,player.pos.y+1.35,player.pos.z);
    if(Math.abs(camera.fov-58)>0.1){camera.fov=lerp(camera.fov,58,1-Math.exp(-6*dt));camera.updateProjectionMatrix();}
    return;
  }
  // flight / dead
  const fwd=fwd3(_v4);
  const right=right3(_v5);
  const dist=camDistUser*(focusHeld?0.8:1);
  const shoulder=player.grounded?0.95:0.35;
  _v1.copy(player.pos).add(_v3.set(0,1.55,0)).addScaledVector(fwd,-dist).addScaledVector(right,shoulder);
  // pull camera in if desired point is inside a building / under ground
  let chosen=_v1.clone();
  for(const f of [1,0.72,0.5,0.32,0.18]){
    const cand=_v2.copy(player.pos).add(_v3.set(0,1.55,0)).addScaledVector(fwd,-dist*f).addScaledVector(right,shoulder*f);
    let bad=cand.y<groundHeightAt(cand.x,cand.z,cand.y+2)+0.35;
    if(!bad){
      for(const c of colliders){
        const roof=c.building?c.building.currentRoof:c.h;
        if(cand.x>c.minX-0.4&&cand.x<c.maxX+0.4&&cand.z>c.minZ-0.4&&cand.z<c.maxZ+0.4&&cand.y<roof-0.3){bad=true;break;}
      }
    }
    if(!bad){ chosen.copy(cand); break; }
    chosen.copy(cand);
  }
  if(camSnap){ camera.position.copy(chosen); camSnap=false; }
  else camera.position.lerp(chosen,1-Math.exp(-16*dt));
  _v3.copy(player.pos).addScaledVector(fwd,9); _v3.y+=1.35;
  if(shake>0.002){
    _v3.x+=rand(-1,1)*shake*0.5; _v3.y+=rand(-1,1)*shake*0.5;
    camera.position.x+=rand(-1,1)*shake*0.16; camera.position.y+=rand(-1,1)*shake*0.16;
  }
  camera.lookAt(_v3);
  const targetFov=focusHeld?52:(player.boosting?74:62);
  if(Math.abs(camera.fov-targetFov)>0.08){
    camera.fov=lerp(camera.fov,targetFov,1-Math.exp(-7*dt));
    camera.updateProjectionMatrix();
  }
  // blob shadow
  const gh=groundHeightAt(player.pos.x,player.pos.z,player.pos.y);
  const altAbove=player.pos.y-gh;
  blobShadow.visible=settings.contact&&altAbove<70&&gameState==='flight';
  if(blobShadow.visible){
    blobShadow.position.set(player.pos.x,gh+0.07,player.pos.z);
    const sc=1+altAbove*0.035;
    blobShadow.scale.set(sc,sc,1);
    blobShadow.material.opacity=clamp(0.42-altAbove*0.005,0.05,0.42);
  }
}

/* ============================ WORLD UPDATE ============================ */
function updateWorld(dt,t){
  // boat
  if(boatGroup){
    const u=boatGroup.userData;
    u.prevX=boatGroup.position.x;
    boatGroup.position.x+=u.dir*u.speed*dt;
    if(boatGroup.position.x>215) u.dir=-1;
    if(boatGroup.position.x<-215) u.dir=1;
    u.delta=boatGroup.position.x-u.prevX;
    boatGroup.position.y=0.6+Math.sin(t*0.8)*0.14;
    boatGroup.rotation.z=Math.sin(t*0.6)*0.012;
    boatGroup.rotation.y=u.dir>0?0:Math.PI;
    if(u.dir<0){ /* hull symmetric enough when flipped */ }
  }
  if(waterTex){ waterTex.offset.x+=dt*0.008; waterTex.offset.y+=dt*0.003; }
  if(cloudGroup){
    for(const s of cloudGroup.children){
      s.position.x+=s.userData.speed*dt;
      if(s.position.x>680) s.position.x=-680;
    }
  }
  const beacons=worldGroup.userData.beacons;
  if(beacons) beacons.forEach((b,i)=>{ const sc=1+Math.sin(t*4+i*2)*0.3; b.scale.setScalar(sc); });
  if(riftGroup){
    riftGroup.rotation.z+=dt*0.25;
    const pl=1+Math.sin(t*1.7)*0.03; riftGroup.scale.setScalar(pl);
  }
  // rings
  for(const r of rings){
    r.mesh.rotateZ(r.spin*dt);
    const isNext=r.idx===nextRingIdx;
    r.mat.emissiveIntensity=isNext?2.1+Math.sin(t*5)*0.7:0.85;
    const sc=isNext?1+Math.sin(t*5)*0.035:1;
    r.mesh.scale.setScalar(sc);
    if(gameState==='flight'&&!paused){
      _v1.copy(player.pos); _v1.y+=1.1;
      if(_v1.distanceToSquared(r.center)<31 && run.time-(r.lastPass||-99)>4){
        r.lastPass=run.time;
        // ring burst particles along torus
        r.mesh.updateMatrixWorld();
        const e=r.mesh.matrixWorld.elements;
        for(let i=0;i<22;i++){
          const a=(i/22)*Math.PI*2;
          const px=r.center.x+(e[0]*Math.cos(a)+e[4]*Math.sin(a))*6;
          const py=r.center.y+(e[1]*Math.cos(a)+e[5]*Math.sin(a))*6;
          const pz=r.center.z+(e[2]*Math.cos(a)+e[6]*Math.sin(a))*6;
          spawnParticle(px,py,pz,rand(-2,2),rand(-1,2),rand(-2,2),0.7,isNext?0xf3c34b:0x67e8f9,0,1);
        }
        AudioSys.ring();
        player.energy=Math.min(100,player.energy+34);
        if(isNext){
          mission.ringsDone++; run.rings++; lifetime.rings++;
          addScore(500);
          showToast('RING CLEARED','+500');
          nextRingIdx=(r.idx+1)%rings.length;
          checkMission();
        } else {
          addScore(100);
          showToast('','RING BONUS +100');
        }
        updateObjective(); saveStats();
      }
    }
  }
  // rift pass
  if(gameState==='flight'&&!paused&&riftGroup&&!mission.riftDone){
    _v1.copy(player.pos); _v1.y+=1.1;
    if(_v1.distanceTo(riftGroup.position)<13.5){
      mission.riftDone=true;
      addScore(1000);
      burst(player.pos,0xa855f7,50,16,1,0);
      spawnShock(player.pos,0xa855f7,26);
      AudioSys.emp();
      showToast('RIFT BREACHED','+1000');
      checkMission(); updateObjective();
    }
  }
  // orbs
  for(const o of orbs){
    if(!o.active){
      o.respawnT-=dt;
      if(o.respawnT<=0){ o.active=true; o.group.visible=true; }
      continue;
    }
    o.group.rotation.y+=dt*2.2;
    o.group.position.y=o.group.userData.baseY+Math.sin(t*2+o.phase)*0.55;
    if(gameState==='flight'&&!paused){
      _v1.copy(player.pos); _v1.y+=1.1;
      if(_v1.distanceToSquared(o.group.position)<9){
        o.active=false; o.group.visible=false; o.respawnT=9;
        player.energy=Math.min(100,player.energy+34);
        player.health=Math.min(player.maxHealth,player.health+6);
        addScore(50);
        AudioSys.powerup();
        burst(o.group.position,0x67e8f9,16,8,0.5,0);
        showToast('','ENERGY +34');
      }
    }
  }
  // cars
  for(const c of cars){
    if(!c.damaged){
      if(c.alongX){
        c.group.position.x+=c.speed*dt;
        if(c.group.position.x>300)c.group.position.x=-300;
        if(c.group.position.x<-300)c.group.position.x=300;
      } else {
        c.group.position.z+=c.speed*dt;
        if(c.group.position.z>200)c.group.position.z=-300;
        if(c.group.position.z<-300)c.group.position.z=200;
      }
      // bonk bouncing off cars on foot
      if(gameState==='flight'&&player.grounded&&player.pos.y<2&&c.group.position.distanceTo(player.pos)<2.6){
        damageCar(c);
        player.vel.y=9;
        _v1.copy(player.pos).sub(c.group.position); _v1.y=0; _v1.normalize();
        player.vel.addScaledVector(_v1,7);
        AudioSys.explosion(false);
        showToast('','CAR BONKED — CITY DAMAGE +1');
      }
    } else if(Math.random()<dt*1.4){
      spawnSmoke(_v1.copy(c.group.position).setY(c.group.position.y+1.3),1.8,2.2,1.3,0.5);
    }
  }
  // buildings collapse animation + smoke
  for(const b of buildings){
    if(b.collapsed&&b.collapseT<1){
      b.collapseT=Math.min(1,b.collapseT+dt/1.2);
      const e=b.collapseT*b.collapseT;
      const sy=lerp(1,0.16,e);
      b.mesh.scale.y=sy;
      b.currentRoof=b.h*sy;
      if(Math.random()<dt*4) spawnSmoke(_v1.set(b.x+rand(-4,4),b.currentRoof+1,b.z+rand(-4,4)),4,2.6,2,0.55);
    } else if(b.scorched&&!b.collapsed&&Math.random()<dt*0.3){
      spawnSmoke(_v1.set(b.x+rand(-3,3),b.h+1,b.z+rand(-3,3)),3,2.4,1.6,0.42);
    }
  }
  updateDrones(dt,t);
}
function updateDrones(dt,t){
  const hostileMode=gameMode==='invasion';
  for(const d of drones){
    if(!d.alive){
      d.respawnT-=dt;
      if(d.respawnT<=0) resetDrone(d);
      continue;
    }
    d.aggroT=Math.max(0,(d.aggroT||0)-dt);
    for(const r of d.rotors) r.rotation.y+=dt*(d.stunT>0?3:34);
    let stunBlink=false;
    if(d.stunT>0){
      d.stunT-=dt;
      stunBlink=Math.floor(t*7)%2===0;
      d.eyeMat.emissive.set(stunBlink?0x22d3ee:0x0e3a44);
      d.vel.multiplyScalar(Math.exp(-2*dt));
      d.vel.y-=3*dt;
      if(d.stunT<=0) d.eyeMat.emissive.set(0xff2233);
    } else {
      d.eyeMat.emissive.set(0xff2233);
    }
    const pos=d.group.position;
    const distToPlayer=pos.distanceTo(player.pos);
    const hostile=d.stunT<=0&&(hostileMode||d.aggroT>0)&&gameState==='flight'&&distToPlayer<115;
    // choose target point
    if(d.stunT<=0){
      if(hostile){
        const a=t*0.7+d.phase;
        _v1.set(player.pos.x+Math.cos(a)*15, player.pos.y+4+Math.sin(t*1.3+d.phase)*2, player.pos.z+Math.sin(a)*15);
        d.target.copy(_v1);
      } else {
        if(pos.distanceTo(d.target)<7||Math.random()<dt*0.05){
          _v1.set(clamp(pos.x+rand(-120,120),-285,285), rand(30,105), clamp(pos.z+rand(-120,120),-285,230));
          d.target.copy(_v1);
        }
      }
      _v2.copy(d.target).sub(pos);
      const dist=_v2.length();
      const desiredSpeed=hostile?17:(dist>60?15:8);
      if(dist>0.5) _v2.normalize().multiplyScalar(desiredSpeed);
      // separation
      for(const o of drones){
        if(o===d||!o.alive) continue;
        const dd=pos.distanceToSquared(o.group.position);
        if(dd<36&&dd>0.001){ _v3.copy(pos).sub(o.group.position).normalize().multiplyScalar((6-Math.sqrt(dd))*3); _v2.add(_v3); }
      }
      d.vel.lerp(_v2,1-Math.exp(-1.6*dt));
      // bob
      d.vel.y+=Math.sin(t*2.4+d.phase)*1.2*dt;
    }
    pos.addScaledVector(d.vel,dt);
    // stay above ground / roofs
    const gh=groundHeightAt(pos.x,pos.z,pos.y+2);
    if(pos.y<gh+3.2){ pos.y=gh+3.2; d.vel.y=Math.abs(d.vel.y)*0.4+2; }
    for(const c of colliders){
      const roof=c.building?c.building.currentRoof:c.h;
      if(pos.x>c.minX&&pos.x<c.maxX&&pos.z>c.minZ&&pos.z<c.maxZ&&pos.y<roof+3){
        pos.y=roof+3; if(d.vel.y<0)d.vel.y=3;
      }
    }
    pos.y=clamp(pos.y,4,165);
    // orientation
    if(d.vel.lengthSq()>3){
      _v4.copy(pos).add(d.vel);
      d.group.lookAt(_v4);
    } else if(gameState==='flight'){
      d.group.lookAt(player.pos.x,pos.y,player.pos.z);
    }
    // firing
    if(hostile&&!paused){
      d.fireT-=dt;
      if(d.fireT<=0&&distToPlayer<88){
        d.fireT=hostileMode?rand(1.3,2.1):rand(2.0,3.0);
        _v1.copy(pos); _v1.y-=0.6;
        _v2.copy(player.pos).addScaledVector(player.vel,clamp(distToPlayer/46,0,1.6)*0.75); _v2.y+=1.0;
        _v2.sub(_v1).normalize();
        _v2.x+=rand(-0.035,0.035); _v2.y+=rand(-0.03,0.03); _v2.z+=rand(-0.035,0.035); _v2.normalize();
        fireProjectile(_v1.clone(),_v2.clone(),46,hostileMode?8:6,'bolt',null,true,0xff4455);
        if(distToPlayer<55) AudioSys.tone(340,0.12,'square',0.05,'fx',150);
      }
    }
  }
}

/* ============================ MISSION / OBJECTIVE ============================ */
function droneRequirement(){ return gameMode==='invasion'?5:3; }
function currentTarget(){
  if(mission.stage===1) return {pos:rings[nextRingIdx].center,label:'RING'};
  if(mission.stage===2){
    let best=null,bd=1e12;
    for(const d of drones){ if(!d.alive)continue; const dd=d.group.position.distanceToSquared(player.pos); if(dd<bd){bd=dd;best=d;} }
    if(best) return {pos:best.group.position,label:'HOSTILE'};
    return null;
  }
  if(mission.stage===3&&riftGroup) return {pos:riftGroup.position,label:'RIFT'};
  return null;
}
function updateObjective(){
  const title=$('objTitle'),detail=$('objDetail'),fill=$('objProgressFill');
  if(!fill) return;
  let p=0;
  if(gameState==='hangar'){ title.textContent='Choose your armor'; detail.textContent='Press Enter or LAUNCH SUIT'; p=0; }
  else if(mission.stage===0){ title.textContent='Take flight'; detail.textContent='Hold W + Shift to leave the tower edge'; p=clamp(Math.hypot(player.pos.x-TOWER.x,player.pos.z-TOWER.z)/40,0,0.9); }
  else if(mission.stage===1){ title.textContent=`Clear the rings ${Math.min(3,mission.ringsDone)}/3`; detail.textContent=gameMode==='invasion'?'Fly through the gold ring':'Follow the gold marker'; p=Math.min(3,mission.ringsDone)/3; }
  else if(mission.stage===2){ const req=droneRequirement(); title.textContent=`Destroy drones ${Math.min(req,mission.dronesDone)}/${req}`; detail.textContent=gameMode==='invasion'?'Hostiles are hunting you. Fight back!':'Shoot, strike or EMP the drones'; p=Math.min(req,mission.dronesDone)/req; }
  else if(mission.stage===3){ title.textContent='Enter the sky rift'; detail.textContent='Climb north-east, above the skyline'; p=mission.riftDone?1:0.15; }
  else { title.textContent='Skyline secured'; detail.textContent='Free flight — the city is yours'; p=1; }
  fill.style.width=(p*100).toFixed(0)+'%';
}
function checkMission(){
  if(mission.stage===1&&mission.ringsDone>=3){
    mission.stage=2;
    showToast('DRONES INBOUND','DESTROY '+droneRequirement()+' HOSTILES');
  }
  if(mission.stage===2&&mission.dronesDone>=droneRequirement()){
    mission.stage=3;
    showToast('THE RIFT IS OPEN','ENTER THE SKY RIFT');
  }
  if(mission.stage===3&&mission.riftDone&&!mission.victoryShown){
    mission.stage=4; mission.victoryShown=true;
    lifetime.incidents++;
    saveStats();
    setTimeout(()=>showVictory(),900);
  }
  updateObjective();
}
function showVictory(){
  if(gameState!=='flight') return;
  $('vicScore').textContent=run.score.toLocaleString();
  $('vicTime').textContent=fmtTimeShort(run.time);
  $('vicDrones').textContent=run.drones;
  $('vicRings').textContent=run.rings;
  $('victoryText').textContent=gameMode==='invasion'?'Invasion repelled. The rift is sealed — for now.':'All objectives complete. Fine flying, officer.';
  paused=true; suppressLockPause=true;
  document.exitPointerLock&&document.exitPointerLock();
  overlayReturn='flight';
  hideOverlayEl('pauseOverlay');
  showOverlayEl('victoryOverlay');
}
function continueVictory(){
  hideOverlayEl('victoryOverlay');
  paused=false;
  if(gameState==='flight') lockPointer();
  AudioSys.ui();
}
/* ============================ OVERLAYS / FLOW ============================ */
function showOverlayEl(id){ $(id).classList.remove('hidden'); currentOverlay=id; }
function hideOverlayEl(id){ $(id).classList.add('hidden'); if(currentOverlay===id) currentOverlay=null; }
function hideAllOverlays(){ for(const id of ['pauseOverlay','offlineOverlay','victoryOverlay','manualOverlay','settingsOverlay','statsOverlay']) $(id).classList.add('hidden'); currentOverlay=null; }
function openPause(reason){
  if(gameState!=='flight'||paused) return;
  paused=true; overlayReturn='flight';
  if(reason) $('pauseSub').textContent=reason;
  suppressLockPause=true;
  document.exitPointerLock&&document.exitPointerLock();
  AudioSys.uiBack();
  showOverlayEl('pauseOverlay');
}
function openOverlay(id){
  AudioSys.init(); AudioSys.ui();
  if(id==='statsOverlay') refreshStatsUI();
  if(id==='settingsOverlay') syncSettingsUI();
  if(currentOverlay==='pauseOverlay') hideOverlayEl('pauseOverlay');
  if(gameState==='flight'&&!paused){
    paused=true; overlayReturn='pause';
    suppressLockPause=true;
    document.exitPointerLock&&document.exitPointerLock();
  } else if(paused) overlayReturn='pause';
  else overlayReturn='hangar';
  showOverlayEl(id);
}
function closeCurrentOverlay(){
  if(!currentOverlay) return;
  if(currentOverlay==='pauseOverlay'){ resumeGame(); return; }
  if(currentOverlay==='victoryOverlay'){ continueVictory(); return; }
  if(currentOverlay==='offlineOverlay'){ return; }
  hideOverlayEl(currentOverlay);
  AudioSys.uiBack();
  if(overlayReturn==='pause'){
    paused=true;
    showOverlayEl('pauseOverlay');
  } else {
    paused=false;
  }
}
function resumeGame(){
  hideOverlayEl('pauseOverlay');
  paused=false; currentOverlay=null;
  AudioSys.ui();
  if(gameState==='flight'){
    if(!touchInput.isTouchDevice&&document.pointerLockElement!==canvas) $('flightHint').classList.remove('hidden');
    lockPointer();
  }
}
function resetPlayerTower(){
  player.pos.set(TOWER.x,TOWER.topY,TOWER.z);
  player.vel.set(0,0,0);
  player.yaw=0; player.pitch=0.02;
  player.flying=false; player.grounded=true;
  player.maxHealth=suit().armor; player.health=player.maxHealth; player.energy=100;
  player.thrust=0; player.boosting=false; player.guarding=false;
  player.punchT=0; player.fireAnimT=0; player.rollT=0; player.invulnT=0;
  player.trickType=null; player.trickT=0; player.deadT=0; player._deadSlam=false;
  modelYaw=0; camSnap=true;
}
function resetEncounterWorld(){
  for(const b of buildings){
    b.mesh.scale.y=1; b.currentRoof=b.h; b.collapsed=false; b.collapseT=0; b.damage=0; b.scorched=false;
  }
  for(const c of cars){
    c.damaged=false; c.speed=c.baseSpeed;
    const body=c.group.children[0];
    if(body&&body.material) body.material.color.set(c.baseColor);
  }
  for(const l of lamps){
    l.down=false; l.head.scale.setScalar(1); l.headMat.emissiveIntensity=2.2;
  }
  for(const d of drones) resetDrone(d);
  for(const p of projectiles){ p.active=false; p.g.visible=false; }
  for(let i=0;i<PMAX;i++){ pData[i].life=0; pPos[i*3+1]=99999; }
  pGeo.attributes.position.needsUpdate=true;
  for(const s of smokes){ s.life=0; s.s.visible=false; s.m.opacity=0; }
  for(const s of shocks){ s.life=0; s.s.visible=false; s.m.opacity=0; }
  for(const d of debris){ d.life=0; d.m.visible=false; }
  for(const o of orbs){
    o.active=true; o.group.visible=true;
    if(o.group.userData.home) o.group.position.copy(o.group.userData.home);
  }
  beamCore.visible=beamOuter.visible=false;
  shieldMesh.visible=false;
  AudioSys.setBeam(false);
}
function resetRun(){
  run.score=0; run.time=0; run.rings=0; run.drones=0;
  run.sessionFlight=0; run.sessionRun=0; run.currentFlight=0; run.longestSession=0;
  mission.stage=0; mission.ringsDone=0; mission.dronesDone=0;
  mission.flown=false; mission.riftDone=false; mission.victoryShown=false;
  nextRingIdx=0;
  for(const r of rings) r.lastPass=-99;
}
function launchGame(){
  if(gameState==='trailer') endTrailer();
  AudioSys.init();
  hideAllOverlays();
  $('trailerBar').classList.add('hidden');
  paused=false;
  gameState='flight';
  document.body.classList.add('inFlight');
  $('hangarUI').style.display='none';
  $('hud').classList.remove('hidden');
  if(touchInput.isTouchDevice) $('touchUI').classList.remove('hidden');
  resetPlayerTower();
  resetEncounterWorld();
  resetRun();
  run.started=true;
  updateObjective();
  updateHUD(0,0);
  if(!touchInput.isTouchDevice){ $('flightHint').classList.remove('hidden'); lockPointer(); }
  AudioSys.ui();
  showToast(suit().name,'HOLD W + SHIFT TO LAUNCH');
}
function toHangar(){
  hideAllOverlays();
  $('trailerBar').classList.add('hidden');
  paused=false;
  gameState='hangar';
  document.body.classList.remove('inFlight');
  $('hangarUI').style.display='';
  $('hud').classList.add('hidden');
  $('touchUI').classList.add('hidden');
  suppressLockPause=true;
  document.exitPointerLock&&document.exitPointerLock();
  resetPlayerTower();
  selectSuit(currentSuitIdx,true);
  camSnap=true;
  AudioSys.setBeam(false);
  AudioSys.updateFlight(0,0,0.1);
  updateObjective();
  AudioSys.uiBack();
}
function restartEncounter(){
  hideAllOverlays();
  $('trailerBar').classList.add('hidden');
  paused=false;
  gameState='flight';
  document.body.classList.add('inFlight');
  $('hangarUI').style.display='none';
  $('hud').classList.remove('hidden');
  if(touchInput.isTouchDevice) $('touchUI').classList.remove('hidden');
  resetPlayerTower();
  resetEncounterWorld();
  resetRun();
  run.started=true;
  updateObjective();
  AudioSys.ui();
  if(!touchInput.isTouchDevice) lockPointer();
  showToast('','ENCOUNTER RESTARTED');
}

/* ============================ SUIT SELECT UI ============================ */
function hexCss(n){ return '#'+n.toString(16).padStart(6,'0'); }
function buildSuitCards(){
  const wrap=$('suitCards');
  wrap.innerHTML='';
  SUITS.forEach((s,i)=>{
    const b=document.createElement('button');
    b.className='suitCard'+(i===currentSuitIdx?' active':'');
    b.dataset.idx=i;
    b.style.setProperty('--sc',hexCss(s.second));
    const pct=Math.round((s.topSpeed-280)/(460-280)*100);
    b.innerHTML=`<div class="scMark">${s.mark}</div><div class="scName">${s.name}</div><div class="scBar"><i style="width:${pct}%"></i></div><div class="scClass">${s.cls} · ${s.topSpeed} km/h</div>`;
    b.addEventListener('click',()=>{ selectSuit(i); AudioSys.init(); });
    wrap.appendChild(b);
  });
}
function selectSuit(i,silent=false){
  currentSuitIdx=((i%SUITS.length)+SUITS.length)%SUITS.length;
  const s=suit();
  try{localStorage.setItem('sea-steelskies-suit',String(currentSuitIdx))}catch(e){}
  buildArmor(s);
  $('suitIndex').textContent=pad2(currentSuitIdx+1)+' / '+pad2(SUITS.length);
  $('suitName').textContent=s.name;
  $('suitMark').textContent=s.mark+' — '+s.name;
  $('suitClass').textContent=s.cls;
  $('suitDesc').textContent=s.desc;
  $('specSpeed').textContent=s.topSpeed;
  $('specImpact').textContent=s.impact.toFixed(2);
  $('specBoost').textContent=s.boost.toFixed(1);
  $('specClass').textContent=s.cls;
  $('barSpeed').style.width=(s.topSpeed/460*100)+'%';
  $('barImpact').style.width=(s.impact/2*100)+'%';
  $('barBoost').style.width=(s.boost/12*100)+'%';
  $('barArmor').style.width=(s.armor/190*100)+'%';
  $('barAgility').style.width=s.agility+'%';
  $('valSpeed').textContent=s.topSpeed+' km/h';
  $('valImpact').innerHTML=s.impact.toFixed(2)+'&times;';
  $('valBoost').textContent=s.boost.toFixed(1)+' s';
  $('valArmor').textContent=s.armor;
  $('valAgility').textContent=s.agility;
  $('armorColorRow').innerHTML=[s.main,s.second,s.glow].map(c=>`<i style="background:${hexCss(c)}"></i>`).join('');
  $('hudSuitIndex').textContent=pad2(currentSuitIdx+1);
  $('hudSuitName').textContent=s.name;
  document.querySelectorAll('.suitCard').forEach((el,j)=>{
    el.classList.toggle('active',j===currentSuitIdx);
    if(j===currentSuitIdx) el.scrollIntoView({behavior:silent?'auto':'smooth',inline:'center',block:'nearest'});
  });
  player.maxHealth=s.armor;
  if(gameState==='hangar') player.health=player.maxHealth;
  if(!silent&&gameState==='hangar'){
    AudioSys.ui();
    spawnShock(_v1.copy(player.pos).setY(player.pos.y+1.2),s.glow,5);
    burst(_v1.set(player.pos.x,player.pos.y+1,player.pos.z),s.glow,20,6,0.6,-1);
  }
}
function setMode(m,silent=false){
  gameMode=m;
  try{localStorage.setItem('sea-steelskies-mode',m)}catch(e){}
  $('modeFree').classList.toggle('active',m==='free');
  $('modeInvasion').classList.toggle('active',m==='invasion');
  $('hudMode').textContent=m==='invasion'?'INVASION':'FREE FLIGHT';
  if(m==='invasion'){ while(drones.length<10) spawnDrone(); }
  else { while(drones.length<8) spawnDrone(); }
  updateObjective();
  if(!silent){ AudioSys.init(); AudioSys.ui(); showToast('',m==='invasion'?'INVASION MODE':'FREE FLIGHT MODE'); }
}

/* ============================ SETTINGS UI ============================ */
let adaptiveScale=1, lastShadowSetting=null;
function updateRangeLabels(){
  document.querySelectorAll('#settingsOverlay .setRow').forEach(row=>{
    const input=row.querySelector('input[type=range]'), b=row.querySelector('b');
    if(input&&b) b.textContent=input.value+'%';
  });
}
function syncSettingsUI(){
  const map={setRenderScale:'renderScale',setVolMaster:'volMaster',setVolAmbience:'volAmbience',setVolFlight:'volFlight',setVolEffects:'volEffects',setVolInterface:'volInterface',setSensitivity:'sensitivity',setDeadzone:'deadzone'};
  for(const id in map){ const el=$(id); if(el) el.value=settings[map[id]]; }
  const checks={setShadows:'shadows',setAA:'aa',setReflections:'reflections',setContact:'contact',setBloom:'bloom',setFps:'fps',setAdaptive:'adaptive',setMute:'mute',setInvertY:'invertY'};
  for(const id in checks){ const el=$(id); if(el) el.checked=settings[checks[id]]; }
  if($('setQuality')) $('setQuality').value=['compact','balanced','high','ultra'].includes(settings.quality)?settings.quality:'balanced';
  if($('setClouds')) $('setClouds').value=settings.clouds;
  updateRangeLabels();
}
function readSettingsFromUI(){
  const num=id=>parseFloat($(id).value);
  settings.renderScale=num('setRenderScale');
  settings.volMaster=num('setVolMaster'); settings.volAmbience=num('setVolAmbience');
  settings.volFlight=num('setVolFlight'); settings.volEffects=num('setVolEffects'); settings.volInterface=num('setVolInterface');
  settings.sensitivity=num('setSensitivity'); settings.deadzone=num('setDeadzone');
  settings.shadows=$('setShadows').checked; settings.aa=$('setAA').checked;
  settings.reflections=$('setReflections').checked; settings.contact=$('setContact').checked;
  settings.bloom=$('setBloom').checked; settings.fps=$('setFps').checked;
  settings.adaptive=$('setAdaptive').checked; settings.mute=$('setMute').checked;
  settings.invertY=$('setInvertY').checked;
  settings.clouds=$('setClouds').value;
}
function applySettings(){
  const base=settings.aa?Math.min(devicePixelRatio||1,2):Math.min(devicePixelRatio||1,1.25);
  renderer.setPixelRatio(Math.max(0.35,base*(settings.renderScale/100)*adaptiveScale));
  renderer.setSize(innerWidth,innerHeight,false);
  if(lastShadowSetting!==settings.shadows){
    renderer.shadowMap.enabled=settings.shadows;
    sunLight.castShadow=settings.shadows;
    scene.traverse(o=>{
      if(o.material){ (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{m.needsUpdate=true;}); }
    });
    lastShadowSetting=settings.shadows;
  }
  if(waterMat){ waterMat.roughness=settings.reflections?0.16:0.55; waterMat.metalness=settings.reflections?0.55:0.15; }
  pPoints.visible=settings.bloom; pMat.visible=settings.bloom;
  for(const s of glowSprites) if(s.parent) s.visible=settings.bloom;
  $('fpsCounter').classList.toggle('hidden',!settings.fps);
  if(!settings.contact) blobShadow.visible=false;
  applyCloudDetail();
  AudioSys.applyVolumes();
  saveSettings();
}
const QUALITY_PRESETS={
  compact:{renderScale:70,shadows:false,reflections:false,contact:true,bloom:false,clouds:'sparse',adaptive:true},
  balanced:{renderScale:100,shadows:true,reflections:true,contact:true,bloom:true,clouds:'normal',adaptive:true},
  high:{renderScale:100,shadows:true,reflections:true,contact:true,bloom:true,clouds:'dense',adaptive:true},
  ultra:{renderScale:100,shadows:true,reflections:true,contact:true,bloom:true,clouds:'dense',adaptive:false},
};
function bindSettingsUI(){
  document.querySelectorAll('#settingsOverlay input, #settingsOverlay select').forEach(el=>{
    el.addEventListener('input',()=>{
      if(el.id==='setQuality'){
        settings.quality=el.value;
        Object.assign(settings,QUALITY_PRESETS[el.value]||{});
        syncSettingsUI();
      } else {
        readSettingsFromUI();
      }
      applySettings();
      updateRangeLabels();
    });
    el.addEventListener('change',()=>{
      if(el.id==='setQuality'){
        settings.quality=el.value;
        Object.assign(settings,QUALITY_PRESETS[el.value]||{});
        syncSettingsUI();
      } else readSettingsFromUI();
      applySettings(); updateRangeLabels();
    });
  });
}

/* ============================ STATS UI ============================ */
function refreshStatsUI(){
  $('statFlightKm').textContent=lifetime.flightKm.toFixed(3);
  $('statRunKm').textContent=lifetime.runKm.toFixed(3);
  $('statTopSpeed').textContent=lifetime.topSpeed;
  $('statPeakAlt').textContent=lifetime.peakAlt;
  $('statLongest').textContent=lifetime.longestFlight.toFixed(3);
  $('statRings').textContent=lifetime.rings;
  $('statBestScore').textContent=(lifetime.bestScore||0).toLocaleString();
  $('statTime').textContent=fmtTime(lifetime.timePlayed);
  $('statDamageArea').textContent=Math.round(lifetime.damageArea).toLocaleString();
  $('statCollapses').textContent=lifetime.collapses;
  $('statCars').textContent=lifetime.carsDamaged;
  $('statLights').textContent=lifetime.lightsDown;
  $('statEnemies').textContent=lifetime.enemies;
  $('statIncidents').textContent=lifetime.incidents;
}
function resetStats(){
  lifetime={...defaultStats};
  run.score=0;
  saveStats(); refreshStatsUI();
  AudioSys.ui();
  showToast('','STATISTICS RESET');
}

/* ============================ TRAILER ============================ */
const trailerHeroCurve=new THREE.CatmullRomCurve3([
  V3(TOWER.x,TOWER.topY,TOWER.z),V3(0,80,50),V3(95,60,135),V3(180,50,205),V3(85,58,275),
  V3(-95,82,185),V3(-150,112,-80),V3(60,128,-150),V3(148,100,-178)
],false,'catmullrom',0.3);
const trailerCamCurve=new THREE.CatmullRomCurve3([
  V3(-26,TOWER.topY+6,TOWER.z+34),V3(-70,95,120),V3(40,70,230),V3(230,62,260),
  V3(120,90,320),V3(-160,110,240),V3(-230,135,-40),V3(-40,165,-230),V3(120,125,-260)
],false,'catmullrom',0.3);
const trailer={t:0,dur:20,lastCaption:-1,snapped:false};
const TRAILER_CAPTIONS=[
  {at:0,text:'SEA PRESENTS'},
  {at:3.2,text:'IRON MAN · STEEL SKIES'},
  {at:7.5,text:'THE CITY IS YOURS'},
  {at:11.5,text:'DANGER IS APPROACHING'},
  {at:15.5,text:'STEEL SKIES — COMING TO YOUR BROWSER'},
];
function startTrailer(){
  AudioSys.init();
  hideAllOverlays();
  paused=false;
  gameState='trailer';
  document.body.classList.add('inFlight');
  $('hangarUI').style.display='none';
  $('hud').classList.add('hidden');
  $('touchUI').classList.add('hidden');
  $('trailerBar').classList.remove('hidden');
  suppressLockPause=true;
  document.exitPointerLock&&document.exitPointerLock();
  resetPlayerTower();
  trailer.t=0; trailer.lastCaption=-1; trailer.snapped=false;
  AudioSys.ui();
}
function endTrailer(){
  if(gameState!=='trailer') return;
  gameState='hangar';
  $('trailerBar').classList.add('hidden');
  document.body.classList.remove('inFlight');
  $('hangarUI').style.display='';
  resetPlayerTower();
  AudioSys.setBeam(false);
  AudioSys.updateFlight(0,0,0.1);
  updateObjective();
}
function updateTrailer(dt,t){
  trailer.t+=dt;
  const u=clamp(trailer.t/trailer.dur,0,1);
  // hero path
  let heroPos,heroTan;
  if(u<0.16){
    heroPos=trailerHeroCurve.getPointAt(0);
    heroTan=_v5.set(0,0,1);
  } else {
    const hu=clamp((u-0.16)/0.84,0,1);
    const eased=hu*hu*(3-2*hu)*0.3+hu*0.7;
    heroPos=trailerHeroCurve.getPointAt(clamp(eased,0,1));
    heroTan=trailerHeroCurve.getTangentAt(clamp(eased,0,1));
  }
  player.pos.copy(heroPos);
  player.yaw=Math.atan2(heroTan.x,heroTan.z);
  player.pitch=clamp(Math.asin(clamp(heroTan.y,-1,1)),-0.7,1.0);
  player.vel.copy(heroTan).multiplyScalar(20);
  // camera path
  const camU=clamp(u*1.04,0,1);
  _v1.copy(trailerCamCurve.getPointAt(camU));
  if(!trailer.snapped){ camera.position.copy(_v1); trailer.snapped=true; }
  else camera.position.lerp(_v1,1-Math.exp(-3.2*dt));
  _v2.copy(player.pos); _v2.y+=1.3;
  camera.lookAt(_v2);
  if(Math.abs(camera.fov-58)>0.1){camera.fov=lerp(camera.fov,58,1-Math.exp(-4*dt));camera.updateProjectionMatrix();}
  // captions
  let capIdx=0;
  TRAILER_CAPTIONS.forEach((c,i)=>{ if(trailer.t>=c.at) capIdx=i; });
  const cap=TRAILER_CAPTIONS[capIdx];
  const el=$('trailerCaption');
  if(capIdx!==trailer.lastCaption){ el.textContent=cap.text; trailer.lastCaption=capIdx; }
  const local=trailer.t-cap.at;
  el.style.opacity=local<0.6?String(local/0.6):(local>3.4?String(clamp(1-(local-3.4)/0.8,0,1)):'1');
  if(u>=1) endTrailer();
}

/* ============================ HUD ============================ */
function buildCompass(){
  const strip=$('compassStrip');
  const names={0:'N',45:'NE',90:'E',135:'SE',180:'S',225:'SW',270:'W',315:'NW'};
  let html='';
  for(let b=-360;b<=720;b+=15){
    const norm=((b%360)+360)%360;
    const label=names[norm]||'·';
    html+=`<span style="display:inline-block;width:36px;text-align:center">${label}</span>`;
  }
  strip.innerHTML=html;
}
function nearestDroneTarget(){
  let best=null,bd=1e12;
  for(const d of drones){ if(!d.alive)continue; const dd=d.group.position.distanceToSquared(player.pos); if(dd<bd){bd=dd;best=d;} }
  return best?{pos:best.group.position,label:'HOSTILE'}:null;
}
let hudFpsT=0;
function updateHUD(dt,t){
  if($('hud').classList.contains('hidden')) return;
  const kmh=Math.round(player.vel.length()*3.6);
  $('hudSpeed').textContent=player.grounded&&!player.flying?Math.round(Math.hypot(player.vel.x,player.vel.z)*3.6):kmh;
  $('hudAlt').textContent=Math.max(0,Math.round(player.pos.y));
  $('hudScore').textContent=run.score.toLocaleString();
  const armorPct=clamp(player.health/player.maxHealth*100,0,100);
  $('hudArmorVal').textContent=Math.max(0,Math.round(player.health));
  $('hudArmorFill').style.width=armorPct+'%';
  $('hudArmorFill').parentElement.classList.toggle('low',armorPct<30);
  $('hudEnergyFill').style.width=clamp(player.energy,0,100)+'%';
  $('hudEnergyVal').textContent=Math.round(player.energy)+'%';
  $('hudTimer').textContent=fmtTimeShort(run.time);
  hudFpsT-=dt;
  if(hudFpsT<=0){ hudFpsT=0.25; if(settings.fps) $('fpsCounter').textContent=Math.round(fpsEMA)+' FPS'; }
  // compass
  const bearing=((180-player.yaw*180/Math.PI)%360+360)%360;
  $('compassStrip').style.transform=`translateX(${-bearing*2.4-18}px)`;
  // target marker
  const marker=$('targetMarker');
  const tgt=gameState==='flight'?(focusHeld?nearestDroneTarget():currentTarget()):null;
  if(tgt){
    _v1.copy(tgt.pos); _v1.y+=1;
    const dist=Math.round(player.pos.distanceTo(tgt.pos));
    _v2.copy(_v1).project(camera);
    let x=(_v2.x*0.5+0.5)*innerWidth;
    let y=(-_v2.y*0.5+0.5)*innerHeight;
    if(_v2.z>1){ x=innerWidth-x; y=innerHeight-90; }
    x=clamp(x,70,innerWidth-70); y=clamp(y,110,innerHeight-140);
    marker.style.left=x+'px'; marker.style.top=y+'px';
    $('targetMarkerText').textContent=tgt.label+' '+dist+'m';
    marker.style.display='block';
  } else {
    marker.style.display='none';
  }
}

/* ============================ MAIN LOOP ============================ */
const clock=new THREE.Clock();
let elapsed=0, fpsEMA=60, adaptiveT=0, statsSaveT=0;
function simpleDeadFall(dt){
  player.vel.y-=24*dt;
  player.pos.addScaledVector(player.vel,dt);
  const gh=groundHeightAt(player.pos.x,player.pos.z,player.pos.y+1);
  if(player.pos.y<=gh){
    player.pos.y=gh;
    if(player.vel.y<-9&&!player._deadSlam){ player._deadSlam=true; explosionFX(player.pos,false); spawnSmoke(player.pos,3,2.5,1.5,0.5); }
    player.vel.set(0,0,0); player.grounded=true;
  }
  playerGroup.position.copy(player.pos);
}
function loop(){
  requestAnimationFrame(loop);
  const dtReal=Math.min(clock.getDelta(),0.05);
  elapsed+=dtReal;
  const t=elapsed;
  fpsEMA=lerp(fpsEMA,1/Math.max(dtReal,0.001),0.05);
  adaptiveT-=dtReal;
  if(adaptiveT<=0){
    adaptiveT=2;
    if(settings.adaptive){
      if(fpsEMA<45&&adaptiveScale>0.55){ adaptiveScale=Math.max(0.55,adaptiveScale*0.88); applySettings(); }
      else if(fpsEMA>58&&adaptiveScale<1){ adaptiveScale=Math.min(1,adaptiveScale*1.06); applySettings(); }
    }
  }
  pollGamepad(dtReal);
  const blocked=paused||currentOverlay==='victoryOverlay'||currentOverlay==='offlineOverlay';
  if(gameState==='trailer'){
    updateTrailer(dtReal,t);
    updateArmorPose(dtReal,t);
    updateWorldAmbient(dtReal,t);
    updateParticles(dtReal); updateSmokes(dtReal); updateShocks(dtReal); updateDebris(dtReal);
  } else if(blocked){
    // frozen world behind menus
    AudioSys.updateFlight(0,0,dtReal);
  } else if(gameState==='hangar'){
    orbit.autoT=Math.max(0,orbit.autoT-dtReal);
    if(orbit.autoT<=0) orbit.angle+=dtReal*0.1;
    player.pos.set(TOWER.x,TOWER.topY,TOWER.z);
    player.vel.set(0,0,0);
    updateArmorPose(dtReal,t);
    updateCamera(dtReal,t);
    updateWorldAmbient(dtReal,t);
    updateParticles(dtReal); updateSmokes(dtReal); updateShocks(dtReal); updateDebris(dtReal);
    AudioSys.updateFlight(0,0,dtReal);
  } else if(gameState==='flight'){
    const dt=dtReal*timeScale;
    run.time+=dt;
    lifetime.timePlayed+=dt;
    updatePlayer(dt);
    updateProjectiles(dt);
    updateWorld(dt,t);
    updateArmorPose(dt,t);
    updateCamera(dt,t);
    updateHUD(dt,t);
    updateParticles(dt); updateSmokes(dt); updateShocks(dt); updateDebris(dt);
    statsSaveT-=dt;
    if(statsSaveT<=0){ statsSaveT=10; saveStats(); saveSettings(); }
    objectiveT-=dt;
    if(objectiveT<=0){ objectiveT=0.5; updateObjective(); }
  } else if(gameState==='dead'){
    const dt=dtReal;
    simpleDeadFall(dt);
    updateArmorPose(dt,t);
    updateCamera(dt,t);
    updateWorldAmbient(dt,t);
    updateParticles(dt); updateSmokes(dt); updateShocks(dt); updateDebris(dt);
    AudioSys.updateFlight(0,0,dt);
    player.deadT-=dt;
    if(player.deadT<=0){
      paused=true; overlayReturn='dead';
      showOverlayEl('offlineOverlay');
    }
  }
  // sun shadow follows the action
  sunLight.position.set(player.pos.x-220,player.pos.y+190,player.pos.z-160);
  sunLight.target.position.copy(player.pos);
  sunLight.target.updateMatrixWorld();
  renderer.render(scene,camera);
}
function updateWorldAmbient(dt,t){
  // world life without gameplay collection (hangar / trailer / death cam)
  if(boatGroup){
    const u=boatGroup.userData;
    boatGroup.position.x+=u.dir*u.speed*dt;
    if(boatGroup.position.x>215)u.dir=-1;
    if(boatGroup.position.x<-215)u.dir=1;
    boatGroup.position.y=0.6+Math.sin(t*0.8)*0.14;
    boatGroup.rotation.z=Math.sin(t*0.6)*0.012;
    boatGroup.rotation.y=u.dir>0?0:Math.PI;
  }
  if(waterTex){ waterTex.offset.x+=dt*0.008; waterTex.offset.y+=dt*0.003; }
  if(cloudGroup) for(const s of cloudGroup.children){ s.position.x+=s.userData.speed*dt; if(s.position.x>680)s.position.x=-680; }
  const beacons=worldGroup.userData.beacons;
  if(beacons) beacons.forEach((b,i)=>b.scale.setScalar(1+Math.sin(t*4+i*2)*0.3));
  if(riftGroup){ riftGroup.rotation.z+=dt*0.25; riftGroup.scale.setScalar(1+Math.sin(t*1.7)*0.03); }
  for(const r of rings) r.mesh.rotateZ(r.spin*dt);
  for(const c of cars){
    if(c.damaged){ if(Math.random()<dt*1.4) spawnSmoke(_v1.copy(c.group.position).setY(c.group.position.y+1.3),1.8,2.2,1.3,0.5); continue; }
    if(c.alongX){ c.group.position.x+=c.speed*dt; if(c.group.position.x>300)c.group.position.x=-300; if(c.group.position.x<-300)c.group.position.x=300; }
    else { c.group.position.z+=c.speed*dt; if(c.group.position.z>200)c.group.position.z=-300; if(c.group.position.z<-300)c.group.position.z=200; }
  }
  for(const o of orbs){ if(o.active){ o.group.rotation.y+=dt*2.2; o.group.position.y=o.group.userData.baseY+Math.sin(t*2+o.phase)*0.55; } }
  updateDrones(dt,t);
}

/* ============================ UI BINDINGS ============================ */
$('btnLaunch').addEventListener('click',()=>launchGame());
$('modeFree').addEventListener('click',()=>setMode('free'));
$('modeInvasion').addEventListener('click',()=>setMode('invasion'));
$('suitPrev').addEventListener('click',()=>selectSuit(currentSuitIdx-1));
$('suitNext').addEventListener('click',()=>selectSuit(currentSuitIdx+1));
$('btnTrailer').addEventListener('click',()=>startTrailer());
$('btnSkipTrailer').addEventListener('click',()=>endTrailer());
$('btnManualTop').addEventListener('click',()=>openOverlay('manualOverlay'));
$('btnSettingsTop').addEventListener('click',()=>openOverlay('settingsOverlay'));
$('btnStatsTop').addEventListener('click',()=>openOverlay('statsOverlay'));
$('btnResume').addEventListener('click',()=>resumeGame());
$('btnRestart').addEventListener('click',()=>restartEncounter());
$('btnPauseManual').addEventListener('click',()=>openOverlay('manualOverlay'));
$('btnPauseSettings').addEventListener('click',()=>openOverlay('settingsOverlay'));
$('btnPauseStats').addEventListener('click',()=>openOverlay('statsOverlay'));
$('btnHangar').addEventListener('click',()=>toHangar());
$('btnOfflineRestart').addEventListener('click',()=>restartEncounter());
$('btnOfflineHangar').addEventListener('click',()=>toHangar());
$('btnVictoryContinue').addEventListener('click',()=>continueVictory());
$('btnVictoryHangar').addEventListener('click',()=>toHangar());
$('btnResetStats').addEventListener('click',()=>resetStats());
$('btnResetStats2').addEventListener('click',()=>resetStats());
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>closeCurrentOverlay()));
document.querySelectorAll('.tab').forEach(tab=>{
  tab.addEventListener('click',()=>{
    document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===tab));
    document.querySelectorAll('.tabPage').forEach(p=>p.classList.toggle('hidden',p.id!==tab.dataset.tab));
    AudioSys.ui();
  });
});
// rotating manual tips
const MANUAL_TIPS=[
  'Tip: Hold W + Shift on the tower runway for a heroic launch.',
  'Tip: The harbor boat is a moving runway — land on it and ride.',
  'Tip: EMP (X) stuns drones silently. Perfect ambush.',
  'Tip: Tab focus slows time. Great for threading the bridge cables.',
  'Tip: Double-tap A or D to barrel roll through drone fire.',
  'Tip: Land on rooftops. Every roof is a runway if you believe.',
];
let tipIdx=0;
setInterval(()=>{ const el=$('pinTip'); if(el){ tipIdx=(tipIdx+1)%MANUAL_TIPS.length; el.textContent=MANUAL_TIPS[tipIdx]; } },7000);

window.addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight,false);
});

/* ============================ INIT ============================ */
$('loadFill').style.width='42%';
$('loadText').textContent='Building the skyline…';
buildWorld();
$('loadFill').style.width='68%';
$('loadText').textContent='Assembling Mark armor…';
buildClouds();
applyCloudDetail();
buildCourse();
buildArmor(suit());
for(let i=0;i<(gameMode==='invasion'?10:8);i++) spawnDrone();
buildSuitCards();
buildCompass();
selectSuit(currentSuitIdx,true);
setMode(gameMode,true);
syncSettingsUI();
lastShadowSetting=settings.shadows;
renderer.shadowMap.enabled=settings.shadows;
sunLight.castShadow=settings.shadows;
applySettings();
bindSettingsUI();
refreshStatsUI();
resetPlayerTower();
player.pos.set(TOWER.x,TOWER.topY,TOWER.z);
updateObjective();
renderer.setSize(innerWidth,innerHeight,false);
camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
camera.position.set(TOWER.x+Math.sin(orbit.angle)*orbit.dist,TOWER.topY+2.5,TOWER.z+Math.cos(orbit.angle)*orbit.dist);
camera.lookAt(TOWER.x,TOWER.topY+1.35,TOWER.z);
$('loadFill').style.width='100%';
$('loadText').textContent='Suits ready — SEA Presents';
requestAnimationFrame(()=>{
  $('loader').classList.add('done');
  setTimeout(()=>{ $('loader').style.display='none'; },800);
});
requestAnimationFrame(loop);




