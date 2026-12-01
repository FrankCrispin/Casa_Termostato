import * as THREE from 'three';
import { OrbitControls } from '/static/OrbitControls.js';

const $ = id => document.getElementById(id);
const CS = window.CASA, cont = $('v3d');
const fmt = v => v.toFixed(1).replace('.', ',');
const NOMBRES = { sala:'sala', cocina:'cocina', dormitorio:'dormitorio', bano:'baño' };
let I = null, visible = false;

const R = { sala:{x0:-5,x1:1,z0:-4.1,z1:.3}, cocina:{x0:1,x1:5,z0:-4.1,z1:.3}, dormitorio:{x0:-5,x1:1,z0:.3,z1:4.1}, bano:{x0:1,x1:5,z0:.3,z1:4.1} };
for (const k in R) { const r = R[k]; r.cx=(r.x0+r.x1)/2; r.cz=(r.z0+r.z1)/2; r.w=r.x1-r.x0; r.d=r.z1-r.z0; }
const PUERTAS = { 'sala-cocina':['z',1,-1.9], 'sala-dormitorio':['x',.3,-2], 'cocina-bano':['x',.3,3], 'dormitorio-bano':['z',1,2.2] };
const VENT = { sala:['x',-4.1,-3.6,1], cocina:['x',-4.1,3.6,1], dormitorio:['z',-5,2.8,-1], bano:['z',5,2.8,1] };
const SPOTS = { sala:[[-3.2,-.2],[-2,-.2]], cocina:[[2.2,-3],[3,-2.6]], dormitorio:[[-2.8,1.2],[-1,1.8]], bano:[[2.2,2],[3.2,2]] };
const AC = { sala:[-4.82,-1.0], cocina:[4.82,-1.0], dormitorio:[.82,1.2], bano:[4.82,1.5] };
const COLP = { Ana:0xe0559a, Luis:0x3a7bd5 };
const ENTRADA = [-1.2, -4.1], AFUERA = [-1.2, -6.8];

function colorT(t, c = new THREE.Color()) { const f = Math.max(0, Math.min(1, (t - 14) / 16)); return c.setHSL((220 - 200 * f) / 360, .65, .55); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function frase(k, h) {
  if (h.P > 20) return 'Subiendo la temperatura sin prisa.';
  if (h.P < -20) return 'Bajando el calor poco a poco.';
  if (h.co2 > 1100) return 'El aire está cargado; vendría bien abrir.';
  if (h.ventana) return 'Con la ventana abierta entra aire de afuera.';
  if (h.gente.length === 1) return `${h.gente[0]} está aquí.`;
  if (h.gente.length > 1) return `${h.gente.join(' y ')} están aquí.`;
  return 'En silencio, sin cambios.';
}
function puertaNombre(id) { return id.split('-').map(p => NOMBRES[p] || p).join(' y '); }
function textoTip(u, e) {
  if (u.tipo === 'ventana') {
    const h = e.hab[u.room];
    return `Ventana de ${h.nombre}: ${h.ventana ? 'abierta' : 'cerrada'} · clic para ${h.ventana ? 'cerrarla' : 'abrirla'}`;
  }
  if (u.tipo === 'puerta') {
    const ab = e.puertas[u.id];
    return `Puerta entre ${puertaNombre(u.id)}: ${ab ? 'abierta' : 'cerrada'} · clic para ${ab ? 'cerrarla' : 'abrirla'}`;
  }
  return `${e.hab[u.room].nombre}: ${fmt(e.hab[u.room].T)} °C · clic para verla`;
}

function iniciar() {
  const W = cont.clientWidth || 800, H = cont.clientHeight || 500;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W, H);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  cont.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9ec6ee); scene.fog = new THREE.Fog(0x9ec6ee, 40, 90);
  const camera = new THREE.PerspectiveCamera(45, W / H, .1, 200); camera.position.set(8.5, 12.5, 11.5);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, .5, 0); controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2 - .03; controls.minDistance = 3; controls.maxDistance = 40;

  const hemi = new THREE.HemisphereLight(0xdbe9ff, 0x4a5a3a, .55); scene.add(hemi);
  const sol = new THREE.DirectionalLight(0xfff1d6, 2.2); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 90 }); sol.shadow.bias = -.0004; scene.add(sol, sol.target);
  const luna = new THREE.DirectionalLight(0x8fa8ff, .35); scene.add(luna);
  const solMesh = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffe9a0, fog: false }));
  const lunaMesh = new THREE.Mesh(new THREE.SphereGeometry(1.2, 24, 16), new THREE.MeshBasicMaterial({ color: 0xdfe6ff, fog: false })); scene.add(solMesh, lunaMesh);

  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x6f9d5c, roughness: 1 }));
  suelo.rotation.x = -Math.PI / 2; suelo.receiveShadow = true; scene.add(suelo);
  const losa = new THREE.Mesh(new THREE.BoxGeometry(11, .1, 9.2), new THREE.MeshStandardMaterial({ color: 0xbfc3c9, roughness: .9 })); losa.position.y = .05; losa.receiveShadow = true; scene.add(losa);
  const camino = new THREE.Mesh(new THREE.BoxGeometry(1.4, .06, 3), new THREE.MeshStandardMaterial({ color: 0xcdbfa6 })); camino.position.set(ENTRADA[0], .03, -5.7); camino.receiveShadow = true; scene.add(camino);
  [[-9, -5], [8.5, -6], [9, 5], [-8.5, 6], [-10, 0]].forEach(([x, z]) => {
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(.15, .22, 1.4, 8), new THREE.MeshStandardMaterial({ color: 0x6b4a2b })); tr.position.set(x, .7, z); tr.castShadow = true;
    const cp = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), new THREE.MeshStandardMaterial({ color: 0x3f7d3a })); cp.position.set(x, 2.1, z); cp.castShadow = true; scene.add(tr, cp);
  });

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf3efe8, roughness: .9 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: .7 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const house = new THREE.Group(); scene.add(house);
  const pick = [];

  function caja(w, h, d, color, x, y, z, parent = house, extra = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: .8, ...extra }));
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  }
  function pared(axis, fixed, a, b, ops) {
    const T = .15, Hh = 2.6; ops = [...ops].sort((p, q) => p.c - q.c);
    const seg = (s, e, y0, y1) => { if (e - s < 1e-3 || y1 - y0 < 1e-3) return; const len = e - s, h = y1 - y0, mid = (s + e) / 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? len : T, h, axis === 'x' ? T : len), wallMat);
      m.position.set(axis === 'x' ? mid : fixed, y0 + h / 2 + .1, axis === 'x' ? fixed : mid); m.castShadow = m.receiveShadow = true; house.add(m); };
    let cur = a;
    for (const o of ops) { seg(cur, o.c - o.w / 2, 0, Hh); seg(o.c - o.w / 2, o.c + o.w / 2, 0, o.y0); seg(o.c - o.w / 2, o.c + o.w / 2, o.y1, Hh); cur = o.c + o.w / 2; }
    seg(cur, b, 0, Hh);
  }
  const op = (c, w, y0, y1) => ({ c, w, y0, y1 });
  const WV = (c) => op(c, 1.2, .9, 2.0), DR = (c) => op(c, 1.0, 0, 2.1);
  pared('x', -4.1, -5.075, 5.075, [WV(-3.6), WV(3.6), DR(ENTRADA[0])]);
  pared('x', 4.1, -5.075, 5.075, []);
  pared('z', -5, -4.175, 4.175, [WV(2.8)]);
  pared('z', 5, -4.175, 4.175, [WV(2.8)]);
  pared('z', 1, -4.1, 4.1, [DR(-1.9), DR(2.2)]);
  pared('x', .3, -5, 5, [DR(-2), DR(3)]);
  { const e = caja(.94, 2.05, .06, 0x3b2a1e, ENTRADA[0], 1.125, ENTRADA[1]); }
  for (const k in VENT) { const [ax, fx, c] = VENT[k]; const hz = ax === 'x';
    [[1.2, .06, c, 1.0], [1.2, .06, c, 2.0]].forEach(([w, h, cc, y]) => caja(hz ? w : .2, h, hz ? .2 : w, 0xffffff, hz ? cc : fx, y + .1, hz ? fx : cc));
    [-.6, .6].forEach(o => caja(hz ? .06 : .2, 1.1, hz ? .2 : .06, 0xffffff, hz ? c + o : fx, 1.55, hz ? fx : c + o)); }

  const puertas = {};
  for (const id in PUERTAS) { const [ax, fx, c] = PUERTAS[id], w = 1.0, hz = ax === 'x';
    const piv = new THREE.Group(); piv.position.set(hz ? c - w / 2 : fx, .1, hz ? fx : c - w / 2);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(hz ? w - .04 : .06, 2.05, hz ? .06 : w - .04), doorMat); leaf.position.set(hz ? w / 2 : 0, 1.025, hz ? 0 : w / 2); leaf.castShadow = true;
    leaf.userData = { tipo: 'puerta', id }; const knob = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 8), new THREE.MeshStandardMaterial({ color: 0xd4b24a })); knob.position.set(hz ? w - .12 : 0, 1.0, hz ? 0 : w - .12);
    piv.add(leaf, knob); house.add(piv); pick.push(leaf); puertas[id] = { piv, ang: 0, tgt: 0 }; }
  const ventanas = {}, vidrio = new THREE.MeshStandardMaterial({ color: 0x9fd4ff, transparent: true, opacity: .38, roughness: .1, metalness: .1, side: THREE.DoubleSide });
  for (const k in VENT) { const [ax, fx, c, sg] = VENT[k], hz = ax === 'x', w = 1.2;
    const piv = new THREE.Group(); piv.position.set(hz ? c - w / 2 : fx, 1.55, hz ? fx : c - w / 2);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(hz ? w - .05 : .03, 1.06, hz ? .03 : w - .05), vidrio); pane.position.set(hz ? w / 2 : 0, 0, hz ? 0 : w / 2);
    pane.userData = { tipo: 'ventana', room: k }; piv.add(pane); house.add(piv); pick.push(pane); ventanas[k] = { piv, ang: 0, tgt: 0, sg }; }

  const salas = {};
  for (const k in R) { const r = R[k];
    const piso = new THREE.Mesh(new THREE.BoxGeometry(r.w - .15, .06, r.d - .15), new THREE.MeshStandardMaterial({ color: 0x888888, roughness: .6 }));
    piso.position.set(r.cx, .07, r.cz); piso.receiveShadow = true; piso.userData = { tipo: 'room', room: k }; house.add(piso); pick.push(piso);
    const vol = new THREE.Mesh(new THREE.BoxGeometry(r.w - .3, 2.5, r.d - .3), new THREE.MeshBasicMaterial({ color: 0x888888, transparent: true, opacity: .08, depthWrite: false }));
    vol.position.set(r.cx, 1.35, r.cz); vol.userData = { tipo: 'room', room: k }; house.add(vol); pick.push(vol);
    const borde = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(r.w - .1, 2.6, r.d - .1)), new THREE.LineBasicMaterial({ color: 0xffd400 }));
    borde.position.set(r.cx, 1.4, r.cz); borde.visible = false; house.add(borde);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 112; const tex = new THREE.CanvasTexture(cv);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); spr.scale.set(2.9, 1.3, 1); spr.position.set(r.cx, 3.3, r.cz); spr.renderOrder = 10; house.add(spr);
    const luz = new THREE.PointLight(0xffd9a0, 0, 7, 1.6); luz.position.set(r.cx, 2.3, r.cz); house.add(luz);
    const [ax, az] = AC[k]; const unidad = caja(.22, .25, .9, 0xf4f4f4, ax, 2.2, az); const led = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0x555555 })); led.position.set(ax + (ax > 0 ? -.12 : .12), 2.2, az + .35); house.add(led);
    const pluma = new THREE.Mesh(new THREE.ConeGeometry(.55, 1.2, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6a3a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); pluma.position.set(ax + (ax > 0 ? -.45 : .45), 1.45, az); house.add(pluma);
    salas[k] = { piso, vol, borde, cv, tex, spr, luz, led, pluma, col: new THREE.Color(0x888888), tgt: new THREE.Color(0x888888), txt: '' }; }

  const sofa = [[.9, .45, 2.2, 0x6b7fa8, -1.4, .33, -1.9], [.25, .9, 2.2, 0x5d6f95, -.95, .55, -1.9], [.6, .35, 1.0, 0x8a6a4a, -3.0, .28, -1.9], [1.8, .01, 1.4, 0xb0a08a, -2.4, .105, -1.9]];
  sofa.forEach(a => caja(...a)); caja(.4, .5, 1.8, 0x3a3a3a, -4.7, .35, -1.9);
  const tvPant = caja(.06, .8, 1.4, 0x050505, -4.55, 1.0, -1.9, house, { emissive: 0x000000 });
  caja(.7, .9, 3.6, 0xc9ccd2, 4.6, .55, -1.8); caja(.8, 1.8, .8, 0xe8eaee, 4.5, 1.0, -3.65); caja(1.2, .06, 1.2, 0x9a7650, 2.6, .78, -1.2); [[2.1, -1.7], [3.1, -.7], [2.1, -.7], [3.1, -1.7]].forEach(([x, z]) => caja(.08, .68, .08, 0x6a4a2a, x, .44, z));
  const hornillas = [[-.15, -.2], [.15, -.2], [-.15, .2], [.15, .2]].map(([dx, dz]) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .03, 16), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0x000000 })); m.position.set(4.6 + dx, .93, -2.8 + dz); house.add(m); return m; });
  caja(1.6, .45, 2.0, 0xdde4f0, -2.4, .33, 3.0); caja(1.6, .08, .5, 0xffffff, -2.4, .6, 3.8); caja(1.6, .8, .08, 0x8a6a4a, -2.4, .6, 4.03); caja(.4, .4, .4, 0x8a6a4a, -1.2, .3, 3.8); caja(.6, 2.0, 1.4, 0x8a6a4a, -4.6, 1.1, 1.3);
  caja(1.7, .55, .8, 0xf5f7fa, 4.1, .38, 3.6); caja(.4, .4, .6, 0xf5f7fa, 4.6, .3, 1.2); caja(.6, .8, .4, 0xf5f7fa, 2.6, .5, 3.85);

  const sh = new THREE.Shape(); sh.moveTo(-5.5, 0); sh.lineTo(5.5, 0); sh.lineTo(0, 2.3); sh.lineTo(-5.5, 0);
  const techo = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 9.4, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xa5523a, roughness: .8 }));
  techo.position.set(0, 2.7, -4.7); techo.castShadow = true; techo.visible = false; house.add(techo);

  const personas = {};
  for (const n in COLP) { const g = new THREE.Group();
    const cuerpo = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .75, 6, 12), new THREE.MeshStandardMaterial({ color: COLP[n] })); cuerpo.position.y = .68; cuerpo.castShadow = true;
    const cabeza = new THREE.Mesh(new THREE.SphereGeometry(.17, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf2c9a5 })); cabeza.position.y = 1.4; cabeza.castShadow = true;
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48; const c2 = cv.getContext('2d'); c2.fillStyle = 'rgba(0,0,0,.6)'; c2.roundRect(0, 0, 128, 48, 12); c2.fill(); c2.fillStyle = '#fff'; c2.font = 'bold 28px sans-serif'; c2.textAlign = 'center'; c2.fillText(n, 64, 34);
    const et = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true })); et.scale.set(.9, .34, 1); et.position.y = 1.95; et.renderOrder = 11;
    g.add(cuerpo, cabeza, et); g.visible = false; g.position.set(AFUERA[0], 0.1, AFUERA[1]); house.add(g);
    personas[n] = { g, cola: [], destino: null, en: 'fuera', primera: true, ph: Math.random() * 6 }; }

  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null; const tip = $('d-tip');
  function golpe(ev) { const b = renderer.domElement.getBoundingClientRect(); ptr.set(((ev.clientX - b.left) / b.width) * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1); ray.setFromCamera(ptr, camera);
    const hits = ray.intersectObjects(pick, false).filter(h => h.object.visible);
    return hits.find(h => h.object.userData.tipo !== 'room') || hits[0]; }
  renderer.domElement.addEventListener('pointermove', ev => { const h = golpe(ev); const e = CS.estado();
    if (h && e) { const u = h.object.userData; renderer.domElement.style.cursor = 'pointer'; const bb = cont.getBoundingClientRect();
      tip.hidden = false; tip.style.left = (ev.clientX - bb.left) + 'px'; tip.style.top = (ev.clientY - bb.top) + 'px';
      tip.textContent = textoTip(u, e);
    } else { tip.hidden = true; renderer.domElement.style.cursor = 'grab'; } });
  renderer.domElement.addEventListener('pointerleave', () => tip.hidden = true);
  renderer.domElement.addEventListener('pointerdown', ev => down = [ev.clientX, ev.clientY]);
  renderer.domElement.addEventListener('pointerup', ev => { if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) return; down = null;
    const h = golpe(ev); const e = CS.estado(); if (!h || !e) return; const u = h.object.userData;
    if (u.tipo === 'ventana') CS.act('/api/ventana', { room: u.room, abierta: !e.hab[u.room].ventana });
    else if (u.tipo === 'puerta') CS.act('/api/puerta', { id: u.id, abierta: !e.puertas[u.id] });
    else CS.setSel(u.room); });

  I = { renderer, scene, camera, controls, sol, luna, solMesh, lunaMesh, hemi, sky: new THREE.Color(), puertas, ventanas, salas, personas, techo, tvPant, hornillas, camGoal: null, clock: new THREE.Clock() };
  new ResizeObserver(resize).observe(cont);
  conectarHUD();
}

function resize() { if (!I) return; const W = cont.clientWidth, H = cont.clientHeight; if (!W || !H) return; I.renderer.setSize(W, H); I.camera.aspect = W / H; I.camera.updateProjectionMatrix(); }

function etiqueta(k, h) { const s = I.salas[k], txt = `${h.nombre}|${fmt(h.T)}|${fmt(h.sp)}|${h.co2}|${h.P > 20 ? 1 : h.P < -20 ? -1 : 0}`; if (txt === s.txt) return; s.txt = txt;
  const c = s.cv.getContext('2d'); c.clearRect(0, 0, 256, 112); c.fillStyle = 'rgba(15,20,35,.72)'; c.roundRect(2, 2, 252, 108, 16); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = 'bold 20px sans-serif'; c.fillText(h.nombre, 128, 26);
  c.font = 'bold 44px sans-serif'; c.fillText(fmt(h.T) + '°', 128, 70); c.font = '15px sans-serif'; c.fillStyle = '#cbd3e6'; c.fillText(`a punto ${fmt(h.sp)}° · CO₂ ${h.co2}`, 128, 97); s.tex.needsUpdate = true; }

const salaDe = {}; function bfs(a, b) { if (a === b) return []; const adj = {}; for (const id in PUERTAS) { const [p, q] = id.split('-'); (adj[p] = adj[p] || []).push([q, id]); (adj[q] = adj[q] || []).push([p, id]); }
  const prev = { [a]: null }, cola = [a]; while (cola.length) { const x = cola.shift(); if (x === b) break; for (const [y, id] of adj[x] || []) if (!(y in prev)) { prev[y] = [x, id]; cola.push(y); } }
  const ruta = []; let x = b; while (prev[x]) { ruta.unshift([x, prev[x][1]]); x = prev[x][0]; } return ruta; }
function puntoPuerta(id) { const [ax, fx, c] = PUERTAS[id]; return ax === 'x' ? [c, fx] : [fx, c]; }

function aplicar() {
  const e = CS.estado(); if (!e || !I) return;
  const a = Math.PI * (e.h - 6) / 12, s = Math.sin(a), nub = e.nubes;
  I.sol.position.set(Math.cos(a) * 30, Math.max(s, -.2) * 30 + 2, -10); I.sol.intensity = 2.4 * clamp(s * 1.6, 0, 1) * (1 - .7 * nub);
  I.luna.position.set(-Math.cos(a) * 30, 20, 8); I.luna.intensity = s < .05 ? .35 : 0;
  I.solMesh.position.set(Math.cos(a) * 48, s * 48, -16); I.solMesh.visible = s > -.05; I.lunaMesh.position.set(-Math.cos(a) * 48, -s * 48, 16); I.lunaMesh.visible = s < .05;
  I.hemi.intensity = .38 + .6 * clamp(s + .2, 0, 1) * (1 - .4 * nub);
  const noche = new THREE.Color(0x0b1330), dia = new THREE.Color(0x9ec6ee), gris = new THREE.Color(0xa9b2bd), ocaso = new THREE.Color(0xf09a62);
  const f = clamp((s + .12) / .5, 0, 1); I.sky.copy(noche).lerp(dia.lerp(gris, nub * .55), f); if (Math.abs(s) < .22) I.sky.lerp(ocaso, .35 * (1 - Math.abs(s) / .22));
  I.scene.background.copy(I.sky); I.scene.fog.color.copy(I.sky);
  const nochePersona = s < .15;
  for (const k in R) { const h = e.hab[k], S = I.salas[k]; colorT(h.T, S.tgt); etiqueta(k, h);
    S.borde.visible = CS.sel() === k; I.ventanas[k].tgt = e.hab[k].ventana ? 1.25 * I.ventanas[k].sg : 0;
    S.luz.intensity = h.gente.length && nochePersona ? 6 : 0;
    const act = h.P > 20 ? 1 : h.P < -20 ? -1 : 0; S.led.material.color.set(act > 0 ? 0xff5030 : act < 0 ? 0x30a0ff : 0x40d070); S.pluma.material.color.set(act > 0 ? 0xff6a3a : 0x3aa0ff); S.pluma.userData.act = act; }
  for (const id in PUERTAS) I.puertas[id].tgt = e.puertas[id] ? Math.PI / 2 * .95 : 0;
  I.tvPant.material.emissive.set(e.aparatos.tv.on ? 0x4a78ff : 0x000000); I.tvPant.material.color.set(e.aparatos.tv.on ? 0x4a78ff : 0x050505);
  I.hornillas.forEach(m => m.material.emissive.set(e.aparatos.estufa.on ? 0xff3a10 : 0x000000));
  const reparto = {};
  for (const n in I.personas) { const P = I.personas[n], dest = e.personas[n]; if (P.destino === dest) continue; P.destino = dest;
    const idx = reparto[dest] = (reparto[dest] ?? -1) + 1; const spot = dest === 'fuera' ? AFUERA : SPOTS[dest][idx % 2];
    if (P.primera) { P.primera = false; P.en = dest; if (dest !== 'fuera') { P.g.position.set(spot[0], .1, spot[1]); P.g.visible = true; } continue; }
    const cola = []; let desde = P.en;
    if (dest === 'fuera') { bfs(desde, 'sala').forEach(([, id]) => cola.push(puntoPuerta(id))); cola.push(ENTRADA, AFUERA); }
    else { if (desde === 'fuera') { P.g.position.set(AFUERA[0], .1, AFUERA[1]); P.g.visible = true; cola.push(ENTRADA); desde = 'sala'; } bfs(desde, dest).forEach(([, id]) => cola.push(puntoPuerta(id))); cola.push(spot); }
    P.cola = cola; P.en = dest; }
  const H = e.hab[CS.sel()]; $('d-nombre').textContent = H.nombre; $('d-frase').textContent = frase(CS.sel(), H); $('d-T').textContent = fmt(H.T); $('d-sp').textContent = fmt(H.sp); $('d-co2').textContent = H.co2;
  const ch = $('d-chip'); ch.textContent = H.P > 20 ? `subiendo · ${Math.round(H.P)} W` : H.P < -20 ? `bajando · ${Math.round(-H.P)} W` : 'en reposo'; ch.className = 'chip ' + (H.P > 20 ? 'cal' : H.P < -20 ? 'fri' : 'rep');
  $('d-vent').textContent = H.ventana ? 'Ventana abierta' : 'Ventana cerrada'; $('d-vent').classList.toggle('on', H.ventana);
  const id = CS.sel() === 'cocina' ? 'estufa' : CS.sel() === 'sala' ? 'tv' : null, ap = $('d-ap'); ap.hidden = !id; if (id) { ap.dataset.id = id; ap.classList.toggle('on', e.aparatos[id].on); ap.textContent = (id === 'estufa' ? 'Cocina ' : 'TV ') + (e.aparatos[id].on ? 'encendida' : 'apagada'); }
  $('d-hora').textContent = e.hora; $('d-dia').textContent = e.dia; $('d-ext').textContent = fmt(e.t_ext); $('d-pot').textContent = e.p_total; $('d-astro').textContent = s > 0 ? (nub > .6 ? '☁' : '☀') : '☾';
  for (const [d, v] of [['d-vel', e.velocidad], ['vel', e.velocidad], ['d-off', e.t_ext_off], ['off', e.t_ext_off]]) if (document.activeElement !== $(d)) $(d).value = v;
  $('d-velOut').textContent = e.velocidad + ' min/s'; $('d-offOut').textContent = e.t_ext_off === 0 ? 'normal' : (e.t_ext_off > 0 ? '+' : '') + e.t_ext_off + ' °C';
}

function conectarHUD() {
  $('d-mas').onclick = () => { const e = CS.estado(); CS.act('/api/ajuste', { room: CS.sel(), temp: e.hab[CS.sel()].sp + .5 }); };
  $('d-menos').onclick = () => { const e = CS.estado(); CS.act('/api/ajuste', { room: CS.sel(), temp: e.hab[CS.sel()].sp - .5 }); };
  $('d-vent').onclick = () => { const e = CS.estado(); CS.act('/api/ventana', { room: CS.sel(), abierta: !e.hab[CS.sel()].ventana }); };
  $('d-ap').onclick = () => { const e = CS.estado(), id = $('d-ap').dataset.id; CS.act('/api/aparato', { id, on: !e.aparatos[id].on }); };
  $('d-techo').onclick = () => { I.techo.visible = !I.techo.visible; $('d-techo').textContent = I.techo.visible ? 'Quitar techo' : 'Ver techo'; $('d-techo').classList.toggle('on', I.techo.visible); };
  $('d-calor').onclick = () => { const on = !$('d-calor').classList.contains('on'); $('d-calor').classList.toggle('on', on); $('d-calor').textContent = on ? 'Calor visible' : 'Calor oculto'; for (const k in I.salas) I.salas[k].vol.visible = on; };
  $('d-vel').oninput = e => CS.act('/api/velocidad', { v: +e.target.value }); $('d-off').oninput = e => CS.act('/api/clima', { off: +e.target.value });
  const cams = { iso: [[8.5, 12.5, 11.5], [0, .5, 0]], top: [[0, 19, .01], [0, 0, 0]], int: [[-4.6, 1.7, -3.7], [1, 1, 2]] };
  document.querySelectorAll('.d-cam button').forEach(b => b.onclick = () => { const [p, t] = cams[b.dataset.cam]; I.camGoal = { p: new THREE.Vector3(...p), t: new THREE.Vector3(...t) }; });
}

function loop() {
  if (!visible || !I) return; requestAnimationFrame(loop);
  const dt = Math.min(I.clock.getDelta(), .1), k = Math.min(1, dt * 6), t = I.clock.elapsedTime;
  if (I.camGoal) { I.camera.position.lerp(I.camGoal.p, Math.min(1, dt * 3)); I.controls.target.lerp(I.camGoal.t, Math.min(1, dt * 3)); if (I.camera.position.distanceTo(I.camGoal.p) < .05) I.camGoal = null; }
  for (const id in I.puertas) { const d = I.puertas[id]; d.ang += (d.tgt - d.ang) * k; d.piv.rotation.y = d.ang; }
  for (const id in I.ventanas) { const d = I.ventanas[id]; d.ang += (d.tgt - d.ang) * k; d.piv.rotation.y = d.ang; }
  for (const id in I.salas) { const S = I.salas[id]; S.col.lerp(S.tgt, Math.min(1, dt * 2)); S.piso.material.color.copy(S.col); S.vol.material.color.copy(S.col);
    S.pluma.material.opacity = S.pluma.userData.act ? .16 + .08 * Math.sin(t * 5) : 0; }
  for (const n in I.personas) { const P = I.personas[n], g = P.g; if (!P.cola.length) { g.position.y = .1; continue; }
    const [tx, tz] = P.cola[0], dx = tx - g.position.x, dz = tz - g.position.z, d = Math.hypot(dx, dz), paso = 1.8 * dt;
    if (d < paso) { g.position.x = tx; g.position.z = tz; P.cola.shift(); if (!P.cola.length && P.destino === 'fuera') g.visible = false; }
    else { g.position.x += dx / d * paso; g.position.z += dz / d * paso; g.rotation.y = Math.atan2(dx, dz); g.position.y = .1 + Math.abs(Math.sin(t * 9 + P.ph)) * .06; } }
  I.controls.update(); I.renderer.render(I.scene, I.camera);
}

window.addEventListener('casa-tab', e => { visible = e.detail === '3d'; if (visible) { if (!I) iniciar(); resize(); aplicar(); I.clock.getDelta(); loop(); } });
window.addEventListener('casa-estado', () => { if (I && visible) aplicar(); });
if (!$('tab-3d').hidden) { visible = true; iniciar(); aplicar(); loop(); }
