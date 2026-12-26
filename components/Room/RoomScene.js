// Vanilla three.js scene for the room. React talks to it through the small API returned at the bottom.
// The room itself is modelled and lit in Blender (see /blender); this file loads it and brings it to life.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { META, I, APPS } from "./content";
import BAKE from "./room.json";
import { LIGHTS, roomVert, roomFrag, uvVert, crtFrag, skyFrag, flameVert, flameFrag, haloVert, haloFrag } from "./shaders";
import { cnv, MON_W, MON_H, drawCode, drawProject, drawPhone, drawPoster, drawPixel, drawSky, drawLabel } from "./screens";

// gentle roll-off for highlights, colours below stay exactly as painted
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  "vec3 CustomToneMapping( vec3 color ) { return color; }",
  "vec3 CustomToneMapping( vec3 color ) { color *= toneMappingExposure; vec3 k = max( color - .62, 0. ); return min( color, vec3( .62 ) ) + .38 * ( 1. - exp( -k / .38 ) ); }"
);

const lin = (h) => new THREE.Color(h).convertSRGBToLinear();

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{
 *   fonts:{display:string, body:string},
 *   hotEls:()=>Record<string,HTMLElement>, tip:HTMLElement,
 *   label:(key:string)=>string, onProgress:(p:number)=>void,
 *   onActivate:(key:string|null)=>void, onBook:(i:number)=>void, onReady:()=>void
 * }} opts
 */
export function createRoomScene(canvas, opts) {
const F = opts.fonts;
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const state = { focus:null, proj:0, skill:0, lang:"en", mode:"day" };

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:true, powerPreference:"high-performance" }); } catch (e) { return null; }
if (!renderer.capabilities.isWebGL2) { renderer.dispose(); return null; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 1.06;
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1,1,1,-1,0.1,200);
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const SMALL = Math.min(window.screen.width, window.screen.height) < 820 || renderer.capabilities.maxTextureSize < 4096;
let disposed = false;

/* moving things use normal materials: a studio reflection plus two lamps that follow day and night */
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
const hemi = new THREE.HemisphereLight(0xffffff, 0xb59a7c, .5), sun = new THREE.DirectionalLight(0xfff0dc, .9);
sun.position.set(8, 13, 9.5); scene.add(hemi, sun);
const DYN = [];
const room = new THREE.Group(); scene.add(room);

/* ================= loading ================= */
const manager = new THREE.LoadingManager();
manager.onProgress = (_, n, all) => { if (!disposed) opts.onProgress?.(n/all); };
const texLoader = new THREE.TextureLoader(manager);
function tex(url, o={}){
  const t = texLoader.load(url); t.flipY = false; t.anisotropy = o.aniso || ANISO;
  if (o.srgb) t.encoding = THREE.sRGBEncoding;
  if (o.grey){ t.format = THREE.RedFormat; t.anisotropy = 2; }
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const m_ = SMALL ? "-m" : "";
const maps = (w) => {
  const u = { tAlb:{value:tex(`/room/${w}-alb${w === "props" ? m_ : ""}.webp`, {srgb:true})}, tDay:{value:tex(`/room/${w}-day${m_}.webp`)}, tNight:{value:tex(`/room/${w}-night${m_}.webp`)},
    rDay:{value:BAKE.range["day_"+w]}, rNight:{value:BAKE.range["night_"+w]}, rL:{value:LIGHTS.map(l => BAKE.range[l+"_"+w])} };
  LIGHTS.forEach((l,i) => { u["tL"+i] = {value:tex(`/room/${w}-${l}.webp`, {grey:true})}; });
  return u;
};
const shared = {
  uNight:{value:0},
  uL:{value:LIGHTS.map(() => new THREE.Color(0,0,0))},
  uE:{value:LIGHTS.map(() => new THREE.Color(0,0,0))}
};
const uT = {value:0};
const MAPS = { props:maps("props"), shell:maps("shell") };
const floorTex = tex("/room/floor.webp", {srgb:true, repeat:true});

function canvasTex(w, h, o={}){
  const [c, g] = cnv(w, h), t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = ANISO;
  if (o.srgb !== false) t.encoding = THREE.sRGBEncoding;
  if (o.pixel){ t.magFilter = THREE.NearestFilter; }
  return { t, g, w, h };
}
const monitor = canvasTex(MON_W, MON_H), phone = canvasTex(360, 768), poster = canvasTex(768, 1056), pixel = canvasTex(192, 192, {pixel:true});
const skyDay = canvasTex(512, 488, {srgb:false}), skyNight = canvasTex(512, 488, {srgb:false});

function roomMat(kind, extra){
  return new THREE.ShaderMaterial({ vertexShader:roomVert, fragmentShader:roomFrag, vertexColors:true, side:THREE.DoubleSide,
    defines: kind === "shell" ? {SHELL:1} : extra ? {IMG:1} : {},
    uniforms:{ ...MAPS[kind], ...shared, tExtra:{value: kind === "shell" ? floorTex : extra || null}, uHl:{value:new THREE.Color(0,0,0)} } });
}
const screenMat = (map) => new THREE.MeshBasicMaterial({ map, toneMapped:false });

/* pieces by name; every one sits in its own group so it can move */
const parts = {}, groups = {}, books = [], hl = {};
function group(key){ if (!groups[key]){ const g = new THREE.Group(); g.userData.key = key; g.userData.hl = 0; groups[key] = g; hl[key] = []; room.add(g); } return groups[key]; }
const OWNER = { projects:"projects", f_monitor:"projects", contact:"contact", f_phone:"contact", skills:"skills", about:"about", f_poster:"about", pixel:"pixel", f_pixel:"pixel",
  lamp:"lamp", cole:"cole", coleglow:"cole", f_arcade:"cole", d_cole3d:"cole", pabito:"pabito", f_pabito:"pabito", cat:"cat", led:"led", chair:"chair", guitar:"guitar",
  floorlamp:"warm", d_robot:"robot" };
const solid = [];                            // things that only block the pointer

/* ================= arcade picture ================= */
const crt = { tA:{value:null}, uT, uPow:{value:0}, uFit:{value:1} };
const plain = (t) => { t.flipY = false; t.anisotropy = 4; return t; };
const picLoader = new THREE.TextureLoader();
const coleShots = [], pabitoShots = [];
const pic = (list, i, urls, srgb) => list[i] || (list[i] = plain(picLoader.load(urls[i], (t) => { if (srgb) t.encoding = THREE.sRGBEncoding; t.needsUpdate = true; })));
const CRT_ASPECT = 1.14/.92;
let video = null, videoTex = null, coleShot = -1, pabitoShot = 0, pabitoMat = null;
function startVideo(){
  if (reduce || video) return;
  video = document.createElement("video");
  Object.assign(video, { src:APPS.cole.video, muted:true, loop:true, playsInline:true, preload:"auto" }); video.setAttribute("playsinline", ""); video.setAttribute("muted", "");
  video.addEventListener("playing", () => { if (disposed || videoTex) return; videoTex = plain(new THREE.VideoTexture(video)); showCole(); }, { once:true });
  video.play().catch(() => {});              // refused (battery saver): the still picture stays
}
function showCole(){
  const vid = coleShot < 0 && videoTex, t = vid ? videoTex : pic(coleShots, Math.max(0, coleShot), APPS.cole.shots);
  crt.tA.value = t; crt.uFit.value = vid ? CRT_ASPECT/(512/382) : CRT_ASPECT/(720/331);
}

/* ================= room ================= */
const loader = new GLTFLoader(manager); loader.setMeshoptDecoder(MeshoptDecoder);
let ready = false;
loader.load("/models/room.glb", (gltf) => {
  if (disposed) return;
  const meshes = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes){
    let name = o.name || o.parent.name; if (name.startsWith("shell")) name = "shell";
    o.matrixWorld.decompose(o.position, o.quaternion, o.scale);
    const book = /^book(\d)$/.exec(name), key = book ? "skills" : OWNER[name], g = key ? group(key) : room;
    if (name === "shell") o.material = roomMat("shell");
    else if (name === "f_monitor") o.material = screenMat(monitor.t);
    else if (name === "f_phone") o.material = screenMat(phone.t);
    else if (name === "f_pabito") o.material = pabitoMat = screenMat(pic(pabitoShots, 0, APPS.pabito.shots, true));
    else if (name === "f_arcade") o.material = new THREE.ShaderMaterial({ vertexShader:uvVert, fragmentShader:crtFrag, uniforms:crt, side:THREE.DoubleSide });
    else if (name === "f_sky") o.material = new THREE.ShaderMaterial({ vertexShader:uvVert, fragmentShader:skyFrag, uniforms:{ tA:{value:skyDay.t}, tB:{value:skyNight.t}, uNight:shared.uNight } });
    else if (name === "f_poster") o.material = roomMat("props", poster.t);
    else if (name === "f_pixel") o.material = roomMat("props", pixel.t);
    else if (name.startsWith("d_")){ o.material = new THREE.MeshStandardMaterial({ vertexColors:true, roughness: name === "d_robot" ? .35 : .7, metalness:0 }); DYN.push(o.material); }
    else o.material = roomMat("props");
    const holder = new THREE.Group(); holder.add(o); g.add(holder); parts[name] = holder; o.userData.key = key;
    if (book){ o.userData.book = +book[1]; books[+book[1]] = holder; }
    if (key && o.material.uniforms?.uHl) hl[key].push(o.material.uniforms.uHl.value);
    if (!key && name !== "fairy" && name !== "neon") solid.push(o);
  }
  // things that turn around their own middle
  pivot("chair", .6, 0, -2.65); pivot("cat", -3.92, 1.0, 2.22);
  const cole = parts.d_cole3d; if (cole) cole.position.set(-4.34, 3.93, 4.22);
  if (parts.d_robot) robot.g.add(parts.d_robot);
  ready = true;
}, undefined, () => { opts.onReady(); });
function pivot(n, x, y, z){ const h = parts[n]; if (!h) return; h.children.forEach(c => c.position.sub(new THREE.Vector3(x,y,z))); h.position.set(x,y,z); }

/* soft shadow under things that move */
const blobTex = (() => { const [c,g] = cnv(128,128), r = g.createRadialGradient(64,64,0,64,64,64); r.addColorStop(0,"rgba(20,10,5,.62)"); r.addColorStop(.62,"rgba(20,10,5,.42)"); r.addColorStop(1,"rgba(20,10,5,0)"); g.fillStyle = r; g.fillRect(0,0,128,128); return new THREE.CanvasTexture(c); })();
function blob(size, parent, y){ const b = new THREE.Mesh(new THREE.PlaneGeometry(size,size), new THREE.MeshBasicMaterial({ map:blobTex, transparent:true, depthWrite:false, toneMapped:false })); b.rotation.x = -Math.PI/2; b.position.y = y; parent.add(b); return b; }
{ const b = blob(1.15, room, 0); b.position.set(-4.34, 3.965, 4.22); }

/* ---------- robot vacuum ---------- */
const robot = { g:new THREE.Group(), on:!reduce, d:.12, v:0,
  path:new THREE.CatmullRomCurve3([[1.9,2.75],[3.2,2.6],[4.5,2.9],[4.6,3.9],[3.7,4.55],[2.4,4.5],[1.75,3.7]].map(([x,z]) => new THREE.Vector3(x,0,z)), true) };
group("robot").add(robot.g); blob(1.05, robot.g, .012); robot.len = robot.path.getLength();

/* ---------- clock ---------- */
const clock = new THREE.Group(); clock.position.set(.6, 4.72, -4.8); room.add(clock);
function hand(len, w, c, z){ const p = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color:lin(c), roughness:.5 }); DYN.push(m); const h = new THREE.Mesh(new THREE.BoxGeometry(w,len,.012), m); h.position.y = len/2 - .05; p.add(h); p.position.z = z; clock.add(p); return p; }
const hH = hand(.27,.036,"#16171b",0), hM = hand(.38,.024,"#16171b",.012), hS = hand(.42,.01,"#2b3bff",.024);
{ const m = new THREE.MeshStandardMaterial({ color:lin("#c9993f"), metalness:1, roughness:.3 }); DYN.push(m); const c = new THREE.Mesh(new THREE.CylinderGeometry(.028,.028,.05,20), m); c.rotation.x = Math.PI/2; c.position.z = .015; clock.add(c); }

/* ---------- steam from the mug ---------- */
const steam = [];
{ const [c,g] = cnv(64,64), r = g.createRadialGradient(32,32,0,32,32,32); r.addColorStop(0,"rgba(255,255,255,.55)"); r.addColorStop(1,"rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0,0,64,64); const t = new THREE.CanvasTexture(c);
  for (let i=0;i<5;i++){ const s = new THREE.Sprite(new THREE.SpriteMaterial({ map:t, transparent:true, depthWrite:false, toneMapped:false })); s.userData.o = i/5; steam.push(s); room.add(s); } }

/* ---------- Pabito's flame ---------- */
const flame = new THREE.Group(); flame.position.set(3.6, 1.55, -4.35); group("pabito").add(flame);
const FLAME = [];
{
  // same drop as the app icon: round belly, sides that run straight to the tip
  const drop = (r, h) => { const P = [], cy = r, a0 = Math.asin(Math.min(.92, r/(h-r))); for (let i=0;i<=26;i++){ const a = -Math.PI/2 + i/26*(Math.PI/2 + a0); P.push(new THREE.Vector2(Math.max(1e-4, Math.cos(a)*r), cy + Math.sin(a)*r)); } const e = P[P.length-1]; for (let i=1;i<=22;i++){ const t = i/22; P.push(new THREE.Vector2(Math.max(1e-4, e.x*(1-t)), e.y + (h-e.y)*t)); } return new THREE.LatheGeometry(P, 48); };
  [[.118,.24,"#ff1c2b","#ff3b2b",1,.055,0],[.19,.60,"#ff7a00","#ff8d1a",.30,.03,1],[.285,.96,"#ffa800","#ffc23d",.26,0,2]].forEach(([r,h,c,tip,a,y,i]) => {
    const m = new THREE.ShaderMaterial({ vertexShader:flameVert, fragmentShader:flameFrag, transparent:i>0, depthWrite:i===0, uniforms:{ uT, uSeed:{value:i*.35}, uH:{value:h}, uC:{value:new THREE.Color(c)}, uTip:{value:new THREE.Color(tip)}, uA:{value:a}, uHot:{value:0} } });
    const o = new THREE.Mesh(drop(r,h), m); o.position.y = y; o.renderOrder = i+1; flame.add(o); FLAME.push(m); });
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(.022, 10, 8), new THREE.MeshBasicMaterial({ color:lin("#ff8a1f"), toneMapped:false }), 7); dots.frustumCulled = false; dots.raycast = () => {}; flame.add(dots); flame.userData.dots = dots;
}

/* ---------- globe: Turgut's own model ---------- */
const globe = { kure:null, q0:new THREE.Quaternion(), axis:new THREE.Vector3(0,1,0), spin:0, home:0, glow:0, mats:[] };
const label = canvasTex(640, 128);
const pin = new THREE.Sprite(new THREE.SpriteMaterial({ map:label.t, transparent:true, depthTest:false, toneMapped:false, opacity:0 })); pin.renderOrder = 10; pin.visible = false; label.t.flipY = true;
loader.load("/models/globe.glb", (g) => {
  if (disposed) return;
  const wrap = new THREE.Group(); wrap.position.set(-4.55, 3.69, -2.6); wrap.scale.setScalar(2.4); wrap.rotation.y = .33;
  g.scene.position.set(-.42, 0, -.22); wrap.add(g.scene); hl.globe = hl.globe || [];
  g.scene.traverse((o) => { if (!o.isMesh) return; const m = o.material; if (!DYN.includes(m)) DYN.push(m);
    if (/Parlak$/.test(m.name)){ if (!globe.mats.includes(m)){ m.userData.on = m.emissiveIntensity || 1; m.emissiveIntensity = 0; globe.mats.push(m); } } });
  const k = globe.kure = g.scene.getObjectByName("Globus_Kure"), mark = g.scene.getObjectByName("Almanya_Isaret"), n = g.scene.getObjectByName("Kutup_Kuzey"), s = g.scene.getObjectByName("Kutup_Guney"), txt = g.scene.getObjectByName("Germany_Yazi");
  if (txt) txt.visible = false;
  if (k){ globe.q0.copy(k.quaternion); if (n && s) globe.axis.copy(n.position).sub(s.position).normalize(); }
  if (k && mark){
    // the turn that brings Germany to the viewer of the close-up
    const dir = new THREE.Vector3(Math.sin(Math.PI/4 - .33), .25, Math.cos(Math.PI/4 - .33)).normalize(), v = new THREE.Vector3(), q = new THREE.Quaternion(); let best = -2;
    for (let i=0;i<180;i++){ const a = i/180*Math.PI*2; q.setFromAxisAngle(globe.axis, a).multiply(globe.q0); const c = v.copy(mark.position).normalize().applyQuaternion(q).dot(dir); if (c > best){ best = c; globe.home = a; } }
    pin.position.copy(mark.position).normalize().multiplyScalar(.17); pin.position.y += .03; pin.scale.set(.3,.06,1); k.add(pin);
  }
  group("globe").add(wrap);
});

/* ---------- halos ---------- */
const uPx = {value:60}, uG = {value:new Array(6).fill(0)}, uGC = {value:LIGHTS.map(() => new THREE.Color(1,1,1))};
{
  const P = [], S = [], D = []; const put = (x,y,z,s,l) => { P.push(x,y,z); S.push(s); D.push(LIGHTS.indexOf(l)); };
  BAKE.bulbs.forEach(([x,y,z]) => put(x,y,z,.62,"warm")); put(-4.52,2.86,-.12,2.6,"warm");
  put(-1.32,2.86,-3.86,1.9,"lamp"); put(3.6,1.98,-4.2,2.3,"flame"); put(-3.7,3.61,4.22,2.5,"arcade"); put(-3.95,2.6,4.22,2.6,"arcade");
  for (let i=0;i<5;i++) put(-4.84,5.33,-1.08-i*.45,1.7,"neon");
  for (let i=0;i<3;i++) put(2.48,2.16+i*.33,-3.82,.7,"led");
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P,3)); g.setAttribute("aSize", new THREE.Float32BufferAttribute(S,1)); g.setAttribute("aId", new THREE.Float32BufferAttribute(D,1));
  const h = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader:haloVert, fragmentShader:haloFrag, uniforms:{uPx,uG,uGC}, transparent:true, depthWrite:false, blending:THREE.CustomBlending, blendEquation:THREE.AddEquation, blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor }));
  h.frustumCulled = false; h.renderOrder = 6; room.add(h);
}

/* ---------- hearts for the cat ---------- */
const hearts = [];
const heartTex = (() => { const [c,g] = cnv(64,64); g.fillStyle = "#ff4d6d"; g.beginPath(); g.moveTo(32,56); g.bezierCurveTo(-8,30,8,2,32,20); g.bezierCurveTo(56,2,72,30,32,56); g.fill(); return new THREE.CanvasTexture(c); })();
function petCat(){ cat.t = 1.6; for (let i=0;i<4;i++){ const s = new THREE.Sprite(new THREE.SpriteMaterial({ map:heartTex, transparent:true, depthTest:false, toneMapped:false })); s.renderOrder = 9; s.userData = { t:-i*.16, x:(Math.random()-.5)*.7, z:(Math.random()-.5)*.5 }; room.add(s); hearts.push(s); } }
const cat = { t:0 }, spin = { a:0, to:0 };

/* ---------- guitar: a strummed chord, made on the spot ---------- */
let audio = null;
const CHORDS = [[98,123.5,146.8,196,246.9,392],[82.4,123.5,164.8,196,246.9,329.6],[130.8,164.8,196,261.6,329.6,392],[146.8,220,293.7,370]]; let chord = 0;
function strum(){
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume();
    const sr = audio.sampleRate, out = audio.createGain(); out.gain.value = .16; out.connect(audio.destination);
    CHORDS[chord++ % CHORDS.length].forEach((hz, i) => {                 // plucked string: noise that softens as it goes round
      const n = Math.floor(sr*1.9), b = audio.createBuffer(1, n, sr), d = b.getChannelData(0), N = Math.round(sr/hz), r = Float32Array.from({length:N}, () => Math.random()*2-1);
      for (let k=0;k<n;k++){ const j = k%N; d[k] = r[j]*Math.min(1, (n-k)/4000); r[j] = (r[j] + r[(j+1)%N])*.4985; }
      const s = audio.createBufferSource(); s.buffer = b; s.connect(out); s.start(audio.currentTime + i*.035);
    });
  } catch (e) { /* no sound on this device */ }
  guitarShake = 1;
}
let guitarShake = 0;

/* ================= screens ================= */
const shots = {};
function shot(k){
  const m = META[k]; if (!m.image || /\.(mov|mp4|webm)$/i.test(m.image)) return null;
  if (!shots[k]){ const im = shots[k] = new Image(); im.onload = () => { if (!disposed && state.focus === "projects") paintMonitor(); }; im.src = m.image; }
  return shots[k];
}
function paintMonitor(){ if (state.focus === "projects"){ drawProject(monitor.g, F, state.lang, state.proj, shot(state.proj)); shot((state.proj+1)%META.length); } else drawCode(monitor.g, F); monitor.t.needsUpdate = true; }
function paintPhone(){ drawPhone(phone.g, F, state.lang); phone.t.needsUpdate = true; }
function paintAll(){ paintMonitor(); paintPhone(); drawPoster(poster.g, F); poster.t.needsUpdate = true; drawPixel(pixel.g); pixel.t.needsUpdate = true; drawLabel(label.g, F, I[state.lang].pin); label.t.needsUpdate = true; }
drawSky(skyDay.g, true); drawSky(skyNight.g, false); skyDay.t.needsUpdate = skyNight.t.needsUpdate = true;
paintAll(); showCole();
document.fonts?.ready.then(() => { if (!disposed) paintAll(); });

/* ================= lights ================= */
const LED = ["#4a5cff", "#ff3fa4", "#22d3a6", "#ff8a2b", "#a45bff"].map(lin); let led = 0;
const COL = { lamp:lin("#ffbe73"), warm:lin("#ffc27a"), flame:lin("#ff9a2e"), arcade:lin("#c264ff"), neon:lin("#ff3b6b"), led:LED[0].clone() };
const on = { lamp:true, warm:true };
//          light in the room        glow of the thing itself     halo          [day, night]
const POW = { lamp:[[.2,1.35],[1.0,2.2],[.10,.42]], warm:[[.05,.62],[.55,1.9],[.05,.34]], flame:[[.18,.85],[1,1],[.13,.42]],
  arcade:[[.15,1.5],[.42,.95],[.0,.20]], neon:[[.05,.80],[.9,1.35],[.09,.36]], led:[[.10,.80],[.75,1.3],[.05,.24]] };
const lvl = { lamp:0, warm:0, flame:0, arcade:0, neon:0, led:0 };
let night = 0, nightTo = 0, boot = reduce ? 1 : 0;
const mix = (a,b,t) => a + (b-a)*t, W1 = new THREE.Color(1,1,1), tmpC = new THREE.Color();
function lights(dt, t){
  night += (nightTo - night) * (reduce ? 1 : Math.min(1, dt*3.2)); if (Math.abs(nightTo-night) < .001) night = nightTo;
  shared.uNight.value = night;
  COL.led.lerp(LED[led], Math.min(1, dt*5));
  LIGHTS.forEach((k,i) => {
    const want = on[k] === false ? 0 : 1; lvl[k] += (want*boot - lvl[k]) * (reduce ? 1 : Math.min(1, dt*7));
    let f = lvl[k]; if (!reduce){ if (k === "flame") f *= .9 + .07*Math.sin(t*9.1) + .06*Math.sin(t*14.7+1.3); if (k === "arcade" && coleShot < 0) f *= .93 + .07*Math.sin(t*6.3)*Math.sin(t*2.1); }
    const P = POW[k];
    shared.uL.value[i].copy(COL[k]).multiplyScalar(mix(P[0][0],P[0][1],night)*f);
    if (k === "arcade") shared.uE.value[i].setScalar(mix(P[1][0],P[1][1],night)*f);
    else shared.uE.value[i].copy(COL[k]).lerp(W1, k === "neon" ? .22 : k === "led" ? .12 : .35).multiplyScalar(mix(P[1][0],P[1][1],night)*f);
    uG.value[i] = mix(P[2][0],P[2][1],night)*f; uGC.value[i].copy(COL[k]).lerp(tmpC.copy(COL[k]).convertLinearToSRGB(), .6);
  });
  crt.uPow.value = boot;
  hemi.intensity = mix(.55, .16, night); hemi.color.setRGB(mix(1,.45,night), mix(1,.5,night), 1); sun.intensity = mix(1.0, .10, night);
  const env = mix(.55, .16, night); for (const m of DYN) m.envMapIntensity = env;
}

/* ================= camera ================= */
const VIEWS = {
  null:     {t:[0,2.1,-.3], s:null, yaw:Math.PI/4, el:.6},
  projects: {t:[.6,3.0,-4.43], s:1.3, yaw:.2, el:.5},
  skills:   {t:[-4.4,2.5,-1.9], s:2.3, yaw:1.2, el:.36},
  contact:  {t:[-.6,2.0,-3.42], s:.95, yaw:.35, el:1.05},
  globe:    {t:[-4.55,4.15,-2.6], s:.75, yaw:Math.PI/4, el:.25},
  about:    {t:[-4.95,3.45,1.72], s:1.75, yaw:1.3, el:.3},
  cole:     {t:[-4.1,2.72,4.2], s:3.05, yaw:1.12, el:.26},
  pabito:   {t:[4.0,1.95,-4.3], s:1.12, yaw:.36, el:.3}
};
const PANEL_W = 460;
let W = 1, H = 1, baseH = 7.4;
const cur = { t:new THREE.Vector3(0,2.1,-.3), yaw:Math.PI/4 + (reduce?0:.5), el:reduce?.6:.86, zoom:reduce?1:.8, ox:0, oy:0 };
const tgt = { t:new THREE.Vector3(0,2.1,-.3), yaw:Math.PI/4, el:.6, zoom:1, ox:0, oy:0 };
let dragYaw = 0, dragEl = 0;
function fitZoom(s){
  const aspect = W/H, halfH = baseH, halfW = baseH*aspect;
  const usableW = W >= 900 ? halfW * (1 - PANEL_W/W) : halfW, usableH = W >= 900 ? halfH : halfH*.44;
  return Math.min(usableH / s, usableW / (s*(state.focus === "cole" ? .8 : state.focus === "pabito" ? 1.15 : 1.5)));
}
function computeTarget(){
  const v = VIEWS[state.focus] || VIEWS.null;
  tgt.t.set(...v.t); tgt.yaw = v.yaw; tgt.el = v.el;
  tgt.zoom = v.s ? fitZoom(v.s) : 1;
  tgt.ox = W >= 900 ? (state.focus ? PANEL_W/2 : -Math.min(W*.09, Math.max(0, 1 - 8/(baseH*W/H))*W/2)) : 0;   // step aside for the name, but never past the edge
  tgt.oy = W < 900 ? (state.focus ? H*.26 : -H*.04) : (state.focus ? 0 : -H*.03);
}
let sized = false;
function resize(){
  W = canvas.clientWidth || window.innerWidth; H = canvas.clientHeight || window.innerHeight;
  renderer.setSize(W, H, false);
  const aspect = W/H;
  baseH = W < 900 ? Math.max(8, 8.4/aspect) : Math.max(7.7, 8.4/aspect);
  camera.left = -baseH*aspect; camera.right = baseH*aspect; camera.top = baseH; camera.bottom = -baseH;
  computeTarget(); if (!sized){ sized = true; cur.ox = tgt.ox; cur.oy = tgt.oy; }
}
const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

/* ================= pointer ================= */
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let down = null, hovered = null, moved = null;
function pick(x, y){
  const r = canvas.getBoundingClientRect();
  ptr.set((x - r.left)/W*2-1, -((y - r.top)/H)*2+1); ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects([...Object.values(groups), ...solid], true).find(h => !h.object.isSprite && !h.object.isPoints);
  if (!hit) return null;
  let o = hit.object; while (o && !o.userData.key) o = o.parent;
  return o ? { key:o.userData.key, book:hit.object.userData.book } : null;
}
function hover(x, y){
  const p = (down && down.moved) ? null : pick(x, y);
  hovered = p ? p.key : null;
  if (p && p.key === "skills" && state.focus === "skills" && p.book !== undefined) hovered = "book:" + p.book;
  canvas.style.cursor = hovered ? "pointer" : down && down.moved ? "grabbing" : "grab";
  const tip = opts.tip; if (!tip) return;
  if (hovered && !(state.focus && hovered === state.focus)){
    tip.textContent = opts.label(hovered); tip.style.opacity = 1; const w = tip.offsetWidth;
    tip.style.transform = `translate(${Math.min(x+16, window.innerWidth-w-10)}px,${y+14}px)`;
  } else tip.style.opacity = 0;
}
function onDown(e){ down = {x:e.clientX, y:e.clientY, yaw:dragYaw, el:dragEl, moved:false}; canvas.setPointerCapture(e.pointerId); }
function onMove(e){
  if (down){
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (Math.abs(dx)+Math.abs(dy) > 6) down.moved = true;
    if (down.moved && !state.focus){
      dragYaw = Math.max(-.55, Math.min(.55, down.yaw - dx*.004));
      dragEl = Math.max(-.25, Math.min(.3, down.el + dy*.003));
    }
  }
  if (e.pointerType !== "touch") moved = [e.clientX, e.clientY];         // looked up once per frame
}
const PLAY = {                                                              // small things that react where they stand
  lamp:() => { on.lamp = !on.lamp; }, warm:() => { on.warm = !on.warm; }, led:() => { led = (led+1)%LED.length; }, cat:petCat,
  robot:() => { robot.on = !robot.on; }, chair:() => { spin.to += Math.PI*2; }, guitar:strum
};
function play(k){ if (!PLAY[k]) return false; PLAY[k](); return true; }
function onUp(e){
  if (down && !down.moved){
    const p = pick(e.clientX, e.clientY);
    if (p){
      if (p.key === "skills" && p.book !== undefined) opts.onBook(p.book);
      else if (!play(p.key) && p.key !== state.focus){ clearHover(); opts.onActivate(p.key); }   // the label must not stay behind over the panel
    } else if (state.focus) opts.onActivate(null);
  }
  down = null;
}
function clearHover(){ if (opts.tip) opts.tip.style.opacity = 0; hovered = null; moved = null; }
function onCancel(){ down = null; }
canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove);
canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointerleave", clearHover); canvas.addEventListener("pointercancel", onCancel);

/* hotspot anchors (world space) */
const ANCHOR = { about:[-4.9,4.85,1.72], skills:[-4.1,2.62,-1.5], projects:[.6,4.0,-4.4], contact:[-.66,2.2,-3.42], pixel:[-2.62,4.95,-4.9], lamp:[-1.4,3.62,-4.0],
  globe:[-4.55,4.78,-2.6], cole:[-4.34,5.12,4.22], pabito:[3.6,2.72,-4.35] };
const v3 = new THREE.Vector3(), M4 = new THREE.Matrix4(), HL = lin("#2b3bff");

/* ================= loop ================= */
let last = performance.now(), raf = 0, phoneMin = -1, shown = false, still = 0;
function frame(now){
  if (disposed) return;
  raf = requestAnimationFrame(frame);
  const dt = Math.min(.05, (now-last)/1000); last = now; const t = now/1000; if (!reduce) uT.value = t;
  if (!ready) return;
  const go = shown || reduce, e = reduce ? 1 : Math.min(1, dt*(boot < 1 ? 2.0 : 3.6));
  if (go){
    cur.t.lerp(tgt.t, e);
    cur.yaw += (tgt.yaw + (state.focus?0:dragYaw) + (state.focus||reduce?0:Math.sin(t*.25)*.04) - cur.yaw) * e;
    cur.el += (tgt.el + (state.focus?0:dragEl) - cur.el) * e;
    cur.zoom += (tgt.zoom - cur.zoom) * e;
    cur.ox += (tgt.ox - cur.ox) * e; cur.oy += (tgt.oy - cur.oy) * e;
    boot = Math.min(1, boot + dt*.7);
  }
  const ce = Math.cos(cur.el);
  camera.position.set(cur.t.x + Math.sin(cur.yaw)*ce*40, cur.t.y + Math.sin(cur.el)*40, cur.t.z + Math.cos(cur.yaw)*ce*40);
  camera.lookAt(cur.t); camera.zoom = cur.zoom; camera.setViewOffset(W, H, cur.ox, cur.oy, W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  uPx.value = H*renderer.getPixelRatio()/(2*baseH)*cur.zoom;
  lights(dt, t);

  if (moved){ hover(...moved); moved = null; }
  for (const k in groups){
    const g = groups[k], want = (hovered === k || (hovered && k === "skills" && hovered.startsWith("book:"))) && state.focus !== k ? 1 : 0;
    g.userData.hl += (want - g.userData.hl) * Math.min(1, dt*8); const h = g.userData.hl*.10;
    for (const c of hl[k] || []) c.copy(HL).multiplyScalar(h);
  }
  const k8 = reduce ? 1 : Math.min(1, dt*8);
  books.forEach((b,i) => { const out = (state.focus === "skills" && i === state.skill) ? .38 : (hovered === "book:"+i ? .18 : 0); b.position.x += (out - b.position.x)*k8; });

  /* Project Cole */
  const cole = parts.d_cole3d;
  if (cole){ cole.rotation.y = reduce ? 1.1 : state.focus === "cole" ? 1.1 + Math.sin(t*.9)*.5 : t*.6; cole.position.y = 3.965 + (reduce ? 0 : Math.abs(Math.sin(t*2.2))*.035); }
  /* Pabito */
  const near = state.focus === "pabito" || hovered === "pabito" ? 1 : 0; flame.scale.setScalar(flame.scale.x + (1 + near*.1 - flame.scale.x)*k8);
  if (!reduce){ const dots = flame.userData.dots; for (let i=0;i<7;i++){ const p = (t*(.22+i*.017) + i*.143)%1, a = i*2.4 + t*.5, r = .26 + .12*Math.sin(p*5+i), s = Math.sin(p*Math.PI)*(.6 + (i%3)*.3); M4.makeScale(s,s,s).setPosition(Math.cos(a)*r, .08 + p*1.15, Math.sin(a)*r); dots.setMatrixAt(i, M4); } dots.instanceMatrix.needsUpdate = true; }
  /* cat */
  if (parts.cat){ cat.t = Math.max(0, cat.t - dt); const br = reduce ? 0 : Math.sin(t*1.7)*.014 + (cat.t > 0 ? Math.sin(t*42)*.006 : 0); parts.cat.scale.set(1 - br*.4, 1 + br, 1 - br*.4); }
  for (let i=hearts.length-1;i>=0;i--){ const s = hearts[i], u = s.userData; u.t += dt*.75; const p = Math.max(0, u.t); s.position.set(-3.92 + u.x*.5, 1.5 + p*1.1, 2.22 + u.z + Math.sin(p*7)*.07); s.scale.setScalar(.26*Math.min(1, p*6)); s.material.opacity = u.t < 0 ? 0 : 1 - p*p; if (u.t > 1){ room.remove(s); s.material.dispose(); hearts.splice(i,1); } }
  /* chair, guitar, robot */
  if (parts.chair){ spin.a += (spin.to - spin.a)*(reduce ? 1 : Math.min(1, dt*2.4)); parts.chair.rotation.y = spin.a; }
  if (parts.guitar){ guitarShake *= Math.exp(-dt*5); const s = Math.sin(t*70)*.006*guitarShake; parts.guitar.position.x = s; }
  robot.v += ((robot.on ? .42 : 0) - robot.v)*Math.min(1, dt*3); robot.d = (robot.d + robot.v*dt/robot.len)%1;
  robot.path.getPointAt(robot.d, robot.g.position); robot.path.getTangentAt(robot.d, v3); robot.g.rotation.y = Math.atan2(v3.x, v3.z);
  /* phone buzz, steam, globe, clock */
  const buzz = !reduce && state.focus !== "contact" && t%5 < .45 ? Math.sin(t*80)*.006 : 0; if (parts.contact){ parts.contact.position.x = buzz; parts.f_phone.position.x = buzz; }
  steam.forEach(s => { const p = reduce ? .3 + s.userData.o*.3 : ((t*.28 + s.userData.o) % 1); s.position.set(2.36 + Math.sin(p*7 + s.userData.o*6)*.05, 2.42 + p*.75, -3.36); s.scale.setScalar(.14 + p*.34); s.material.opacity = .30*Math.sin(p*Math.PI)*mix(1,.5,night); });
  if (globe.kure){
    const f = state.focus === "globe"; globe.glow += ((f ? 1 : hovered === "globe" ? .5 : .12) - globe.glow)*Math.min(1, dt*4);
    if (f){ let d = (globe.home - globe.spin)%(Math.PI*2); if (d > Math.PI) d -= Math.PI*2; if (d < -Math.PI) d += Math.PI*2; globe.spin += d*(reduce ? 1 : Math.min(1, dt*3)); } else if (!reduce) globe.spin += dt*.22;
    globe.kure.quaternion.setFromAxisAngle(globe.axis, globe.spin).multiply(globe.q0);
    for (const m of globe.mats) m.emissiveIntensity = m.userData.on*globe.glow;
    pin.material.opacity += ((f ? 1 : 0) - pin.material.opacity)*Math.min(1, dt*4); pin.visible = pin.material.opacity > .02;
  }
  const d = new Date(), sec = d.getSeconds() + (reduce ? 0 : d.getMilliseconds()/1000), mi = d.getMinutes() + sec/60, hr = (d.getHours()%12) + mi/60;
  hS.rotation.z = -sec/60*Math.PI*2; hM.rotation.z = -mi/60*Math.PI*2; hH.rotation.z = -hr/12*Math.PI*2;
  if (d.getMinutes() !== phoneMin){ phoneMin = d.getMinutes(); paintPhone(); }

  renderer.render(scene, camera);

  const hot = opts.hotEls();
  for (const k in hot){
    const el = hot[k]; if (!el || !ANCHOR[k]) continue;
    v3.set(...ANCHOR[k]).project(camera);
    el.style.left = Math.max(14, Math.min(W-14, (v3.x+1)/2*W)) + "px"; el.style.top = ((1-v3.y)/2*H) + "px";
    el.dataset.lit = hovered === k ? "1" : "";
  }
  if (!shown && loaded && ++still > 2){ shown = true; opts.onReady(); startVideo(); }
}
let loaded = false; manager.onLoad = () => { loaded = true; }; manager.onError = (u) => { console.warn("room: could not load", u); };
raf = requestAnimationFrame(frame);

/* ================= API for React ================= */
return {
  setFocus(k){ state.focus = k; dragYaw = 0; dragEl = 0; computeTarget(); paintMonitor(); },
  setProject(i){ state.proj = i; if (state.focus === "projects") paintMonitor(); },
  setSkill(i){ state.skill = i; },
  setLang(l){ state.lang = l; paintMonitor(); paintPhone(); drawLabel(label.g, F, I[l].pin); label.t.needsUpdate = true; },
  setMode(m){ state.mode = m; nightTo = m === "night" ? 1 : 0; if (!shown) night = nightTo; },
  /** picture on the arcade (-1 = gameplay video) or on the Pabito phone */
  setShot(key, i){
    if (key === "cole"){ coleShot = i; showCole(); if (i < 0) video?.play().catch(() => {}); }
    else if (key === "pabito" && pabitoMat){ pabitoShot = i; pabitoMat.map = pic(pabitoShots, pabitoShot, APPS.pabito.shots, true); }
  },
  play,
  dispose(){
    disposed = true; cancelAnimationFrame(raf); ro.disconnect();
    canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointerleave", clearHover); canvas.removeEventListener("pointercancel", onCancel);
    if (video){ video.pause(); video.removeAttribute("src"); video.load(); }
    audio?.close?.();
    const seen = new Set(), free = (x) => { if (x && x.isTexture && !seen.has(x)){ seen.add(x); x.dispose(); } };
    scene.traverse(o => {
      o.geometry?.dispose();
      (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach(m => { for (const k in m) free(m[k]); for (const k in m.uniforms || {}) free(m.uniforms[k].value); m.dispose(); });
    });
    [...coleShots, ...pabitoShots].forEach(free); free(scene.environment);
    pmrem.dispose(); renderer.dispose();
  }
};
}
