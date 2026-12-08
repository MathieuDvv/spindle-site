import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// A standard jewel case, in centimetres: 14.2 × 12.5 × 1.04, the disc 12 across.
const W = 14.2, H = 12.5;
const BASE_T = 0.14, TRAY_T = 0.5, LID_T = 0.16, CASE_T = 1.04;

const canvas = document.getElementById('scene');
const hint = document.getElementById('hint');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<p class="fallback">Spindle</p>');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0b14);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 1.15;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);

// A soft glow far behind the case: seen through the plastic, it's what makes it read as clear.
function glowTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  stops.forEach(([at, color]) => grad.addColorStop(at, color));
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const backGlow = new THREE.Mesh(
  new THREE.PlaneGeometry(160, 160),
  new THREE.MeshBasicMaterial({
    // Opaque on purpose: glass in three.js only refracts opaque objects. It fades into the page colour.
    map: glowTexture([[0, '#4a5499'], [0.28, '#232552'], [0.55, '#0a0b14'], [1, '#0a0b14']]),
    toneMapped: false,
  }),
);
backGlow.position.z = -30;
scene.add(backGlow);

const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(-6, 10, 12);
scene.add(key);
const rim = new THREE.DirectionalLight(0x9db4ff, 1.6);
rim.position.set(10, -4, -8);
scene.add(rim);
scene.add(new THREE.AmbientLight(0xffffff, 0.15));

// MARK: Materials

const clear = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, metalness: 0, roughness: 0.04,
  transmission: 1, thickness: 0.3, ior: 1.49,
  attenuationColor: new THREE.Color(0xdfe8ff), attenuationDistance: 6,
  specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.03,
  envMapIntensity: 1.2,
});
const frosted = clear.clone();
frosted.roughness = 0.32;
frosted.color = new THREE.Color(0xe6ebff);
frosted.thickness = 0.5;

const silver = new THREE.MeshPhysicalMaterial({
  color: 0xf4f5fa, metalness: 1, roughness: 0.08,
  iridescence: 1, iridescenceIOR: 2.2, iridescenceThicknessRange: [100, 1200],
  clearcoat: 1, clearcoatRoughness: 0.05,
});
const discEdge = new THREE.MeshStandardMaterial({ color: 0xb9bcc6, metalness: 0.9, roughness: 0.3 });

// MARK: Case

const jewel = new THREE.Group();

// Back plate, then the tray that holds the disc.
const base = new THREE.Mesh(new RoundedBoxGeometry(W, H, BASE_T, 2, 0.05), clear);
base.position.z = BASE_T / 2;
jewel.add(base);

const trayW = W - 0.9, trayH = H - 0.2;
const tray = new THREE.Mesh(new RoundedBoxGeometry(trayW, trayH, TRAY_T, 2, 0.08), frosted);
tray.position.set(0.45, 0, BASE_T + TRAY_T / 2);
jewel.add(tray);

const discCentre = new THREE.Vector3(0.45, 0, BASE_T + TRAY_T + 0.02);

// The rosette hub the disc snaps onto.
const hub = new THREE.Group();
hub.position.copy(discCentre);
const hubCore = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.34, 32), frosted);
hubCore.rotation.x = Math.PI / 2;
hubCore.position.z = 0.17;
hub.add(hubCore);
for (let i = 0; i < 12; i++) {
  const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.3), frosted);
  const a = (i / 12) * Math.PI * 2;
  tooth.position.set(Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.15);
  tooth.rotation.z = a + Math.PI / 2;
  hub.add(tooth);
}
jewel.add(hub);

// Hinge: a spine of ribs down the left edge.
const spine = new THREE.Group();
for (let i = 0; i < 2; i++) {
  const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 2.2, 24), clear);
  knuckle.position.set(-W / 2 + 0.05, (i ? 1 : -1) * (H / 2 - 1.3), CASE_T - 0.2);
  spine.add(knuckle);
}
for (let i = 0; i < 18; i++) {
  const rib = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, CASE_T - 0.3), frosted);
  rib.position.set(-W / 2 + 0.3, -H / 2 + 2.9 + i * ((H - 5.8) / 17), (CASE_T - 0.3) / 2 + BASE_T);
  spine.add(rib);
}
jewel.add(spine);

// MARK: Lid, hinged on the left edge

const lidPivot = new THREE.Group();
lidPivot.position.set(-W / 2, 0, CASE_T);
jewel.add(lidPivot);

const lid = new THREE.Group();
lid.position.set(W / 2, 0, 0);
lidPivot.add(lid);

const face = new THREE.Mesh(new RoundedBoxGeometry(W, H, LID_T, 2, 0.06), clear);
face.position.z = -LID_T / 2;
lid.add(face);

// Lid walls on the three open sides, folding down over the tray.
const wallDepth = CASE_T - BASE_T - 0.06;
const wall = (w, h, x, y) => {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, wallDepth, 2, 0.04), clear);
  m.position.set(x, y, -wallDepth / 2 - 0.02);
  lid.add(m);
};
wall(W - 1.0, 0.16, 0.5, H / 2 - 0.08);
wall(W - 1.0, 0.16, 0.5, -H / 2 + 0.08);
wall(0.16, H, W / 2 - 0.08, 0);

// The booklet tabs on the lid's inner face.
for (const y of [H / 2 - 1.6, -H / 2 + 1.6]) {
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.8, 0.1), clear);
  tab.position.set(W / 2 - 0.55, y, -LID_T - 0.05);
  lid.add(tab);
}

// MARK: Disc

function labelTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const mid = size / 2;
  const r = (cm) => (cm / 6) * mid;   // the disc is 6 cm in radius

  g.clearRect(0, 0, size, size);
  // Printed band near the hub, and a hairline at the outer edge of the data area.
  g.strokeStyle = 'rgba(20,22,34,0.85)';
  g.lineWidth = r(0.08);
  for (const radius of [2.35, 5.85]) { g.beginPath(); g.arc(mid, mid, r(radius), 0, Math.PI * 2); g.stroke(); }

  // The name, set around the disc.
  const word = 'SPINDLE  ·  SPINDLE  ·  SPINDLE  ·  ';
  g.fillStyle = 'rgba(16,18,28,0.88)';
  g.font = `600 ${r(0.42)}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const step = (Math.PI * 2) / word.length;
  for (let i = 0; i < word.length; i++) {
    const a = -Math.PI / 2 + i * step;
    g.save();
    g.translate(mid + Math.cos(a) * r(5.3), mid + Math.sin(a) * r(5.3));
    g.rotate(a + Math.PI / 2);
    g.fillText(word[i], 0, 0);
    g.restore();
  }

  // A red mark at the centre ring, the app's own accent.
  g.fillStyle = '#ff3355';
  g.beginPath();
  g.arc(mid, mid, r(2.2), 0, Math.PI * 2);
  g.arc(mid, mid, r(1.75), 0, Math.PI * 2, true);
  g.fill();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

const disc = new THREE.Group();
disc.position.copy(discCentre).add(new THREE.Vector3(0, 0, 0.32));
jewel.add(disc);

const ring = (outer, inner, depth) => {
  const s = new THREE.Shape().absarc(0, 0, outer, 0, Math.PI * 2);
  s.holes.push(new THREE.Path().absarc(0, 0, inner, 0, Math.PI * 2, true));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 128 });
};

// Metal data area, then the clear plastic stacking ring inside it.
const data = new THREE.Mesh(ring(6, 2.25, 0.12), [silver, discEdge]);
disc.add(data);
const inner = new THREE.Mesh(ring(2.25, 0.75, 0.12), [clear, clear]);
disc.add(inner);

const label = new THREE.Mesh(
  new THREE.CircleGeometry(6, 128),
  new THREE.MeshPhysicalMaterial({ map: labelTexture(), transparent: true, roughness: 0.5, metalness: 0, depthWrite: false }),
);
label.position.z = 0.125;
disc.add(label);

// Diffraction: two rainbow fans across the data area that stay put while the disc turns, as the real
// ones do (they follow the light, not the grooves).
function rainbowTexture() {
  const size = 1024, mid = size / 2;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const fan = g.createConicGradient(-Math.PI / 3, mid, mid);
  const hues = ['#ff2a6d', '#ffb800', '#3dff8b', '#00c8ff', '#7a5cff', '#ff2a6d'];
  const band = (from, to) => hues.forEach((h, i) => fan.addColorStop(from + (to - from) * (i / (hues.length - 1)), h));
  fan.addColorStop(0, 'rgba(0,0,0,0)');
  band(0.04, 0.16);
  fan.addColorStop(0.2, 'rgba(0,0,0,0)');
  fan.addColorStop(0.54, 'rgba(0,0,0,0)');
  band(0.54, 0.66);
  fan.addColorStop(0.7, 'rgba(0,0,0,0)');
  fan.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fan;
  g.beginPath();
  g.arc(mid, mid, (5.95 / 6) * mid, 0, Math.PI * 2);
  g.arc(mid, mid, (2.3 / 6) * mid, 0, Math.PI * 2, true);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const rainbow = new THREE.Mesh(
  new THREE.CircleGeometry(6, 128),
  new THREE.MeshBasicMaterial({ map: rainbowTexture(), transparent: true, opacity: 0.32,
                                blending: THREE.AdditiveBlending, depthWrite: false }),
);
rainbow.position.copy(discCentre).add(new THREE.Vector3(0, 0, 0.47));

// Centre the whole case on its own middle, tilted the way you'd hold one.
jewel.position.set(0, 0, -CASE_T / 2);
const holder = new THREE.Group();
holder.add(jewel);
jewel.add(rainbow);
holder.rotation.set(-0.12, 0.42, 0.02);
scene.add(holder);

// MARK: Camera and controls

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.enableZoom = false;
controls.rotateSpeed = 0.7;
controls.autoRotate = !reduceMotion;
controls.autoRotateSpeed = 0.6;

function frame() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Keep the case's diagonal inside the view in both orientations, with room for the links below.
  const fit = 14 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.position.set(0, 0, camera.aspect < 1 ? fit / camera.aspect * 0.7 : fit);
  camera.updateProjectionMatrix();
  controls.update();
}
addEventListener('resize', frame);
frame();

// MARK: Opening the lid

let open = false;
let openAmount = 0;
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; hint.classList.add('gone'); });
canvas.addEventListener('pointerup', (e) => {
  if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6) open = !open;
  downAt = null;
});
addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { open = !open; hint.classList.add('gone'); } });

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  openAmount += ((open ? 1 : 0) - openAmount) * (reduceMotion ? 1 : 1 - Math.exp(-dt * 5));
  lidPivot.rotation.y = -openAmount * THREE.MathUtils.degToRad(118);

  // The disc turns slowly once it's uncovered, like it's being played.
  disc.rotation.z -= dt * (0.15 + openAmount * 1.4) * (reduceMotion ? 0 : 1);
  if (!reduceMotion) holder.position.y = Math.sin(t * 0.8) * 0.15;

  controls.update();
  renderer.render(scene, camera);
});
