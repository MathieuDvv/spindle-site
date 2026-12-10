import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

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

// Jewel case geometry and materials from Tempofolio's buildSpindle model.
const canvasTexture = (width, height, draw) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

const W = 14.2, H = 12.5, BASE_T = 0.14, TRAY_T = 0.5, LID_T = 0.16, CASE_T = 1.04;
const clear = new THREE.MeshPhysicalMaterial({
  color: 0xf2f6ff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22,
  clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8, depthWrite: false, side: THREE.DoubleSide
});
const frosted = new THREE.MeshPhysicalMaterial({
  color: 0xe4ebff, roughness: 0.4, transparent: true, opacity: 0.42, clearcoat: 0.6, envMapIntensity: 1.4, depthWrite: false
});
const silver = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, metalness: 1, roughness: 0.06,
  iridescence: 1, iridescenceIOR: 2.3, iridescenceThicknessRange: [250, 900],
  clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.2
});

const jewel = new THREE.Group();
const base = new THREE.Mesh(new RoundedBoxGeometry(W, H, BASE_T, 2, 0.05), clear);
base.position.z = BASE_T / 2;
jewel.add(base);
const tray = new THREE.Mesh(new RoundedBoxGeometry(W - 0.9, H - 0.2, TRAY_T, 2, 0.08), frosted);
tray.position.set(0.45, 0, BASE_T + TRAY_T / 2);
jewel.add(tray);
for (let i = 0; i < 18; i++) {
  const rib = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, CASE_T - 0.3), frosted);
  rib.position.set(-W / 2 + 0.3, -H / 2 + 2.9 + i * ((H - 5.8) / 17), (CASE_T - 0.3) / 2 + BASE_T);
  jewel.add(rib);
}

// The opaque disc faces carry the artwork so it renders before the clear case.
const discRadius = 6;
const discShape = new THREE.Shape().absarc(0, 0, discRadius, 0, Math.PI * 2);
discShape.holes.push(new THREE.Path().absarc(0, 0, 0.75, 0, Math.PI * 2, true));
const discGeometry = new THREE.ExtrudeGeometry(discShape, { depth: 0.12, bevelEnabled: false, curveSegments: 96 });
const { position, uv } = discGeometry.attributes;
const caps = discGeometry.groups[0];
for (let i = caps.start; i < caps.start + caps.count; i++) {
  // Reverse the rear UVs so the lettering reads correctly through the back.
  const x = position.getZ(i) === 0 ? -position.getX(i) : position.getX(i);
  uv.setXY(i, 0.5 + x / (2 * discRadius), 0.5 + position.getY(i) / (2 * discRadius));
}

const discArtwork = new THREE.MeshPhysicalMaterial({
  metalness: 0.55,
  roughness: 0.18,
  clearcoat: 1,
  clearcoatRoughness: 0.05,
  map: canvasTexture(1024, 1024, (g, size) => {
    const mid = size / 2;
    const r = (cm) => (cm / discRadius) * mid;
    // Silver with the rainbow sheen of the data side.
    const sheen = g.createConicGradient(0, mid, mid);
    ["#e9ecf2", "#f6d9ff", "#c9f0ff", "#e9ecf2", "#fff3c4", "#d6ffe9", "#e9ecf2", "#ffd6e6", "#d0dcff", "#e9ecf2"].forEach((colour, i, all) =>
      sheen.addColorStop(i / (all.length - 1), colour)
    );
    g.fillStyle = sheen;
    g.fillRect(0, 0, size, size);
    const rings = g.createRadialGradient(mid, mid, r(1.6), mid, mid, mid);
    rings.addColorStop(0, "rgba(255,255,255,0.5)");
    rings.addColorStop(0.18, "rgba(160,166,180,0.35)");
    rings.addColorStop(0.2, "rgba(255,255,255,0)");
    rings.addColorStop(1, "rgba(120,126,140,0.25)");
    g.fillStyle = rings;
    g.fillRect(0, 0, size, size);
    g.strokeStyle = "rgba(20,22,34,0.8)";
    g.lineWidth = r(0.08);
    for (const radius of [2.35, 5.85]) {
      g.beginPath();
      g.arc(mid, mid, r(radius), 0, Math.PI * 2);
      g.stroke();
    }
    const word = "SPINDLE  ·  SPINDLE  ·  SPINDLE  ·  ";
    g.fillStyle = "rgba(16,18,28,0.85)";
    g.font = `600 ${r(0.42)}px "Instrument Sans", -apple-system, Arial, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const step = (Math.PI * 2) / word.length;
    for (let i = 0; i < word.length; i++) {
      const a = -Math.PI / 2 + i * step;
      g.save();
      g.translate(mid + Math.cos(a) * r(5.3), mid + Math.sin(a) * r(5.3));
      g.rotate(a + Math.PI / 2);
      g.fillText(word[i], 0, 0);
      g.restore();
    }
    g.fillStyle = "#ff3355";
    g.beginPath();
    g.arc(mid, mid, r(2.2), 0, Math.PI * 2);
    g.arc(mid, mid, r(1.75), 0, Math.PI * 2, true);
    g.fill();
  })
});

const disc = new THREE.Mesh(discGeometry, [discArtwork, silver]);
const discZ = BASE_T + TRAY_T + 0.04;
disc.position.set(0.45, 0, discZ);
jewel.add(disc);
const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.7, 0.42, 32), frosted);
hub.rotation.x = Math.PI / 2;
hub.position.set(0.45, 0, discZ + 0.1);
jewel.add(hub);

// The lid, hinged on the left edge.
const lidPivot = new THREE.Group();
lidPivot.position.set(-W / 2, 0, CASE_T);
jewel.add(lidPivot);
const lid = new THREE.Group();
lid.position.set(W / 2, 0, 0);
lidPivot.add(lid);
const face = new THREE.Mesh(new RoundedBoxGeometry(W, H, LID_T, 2, 0.06), clear);
face.position.z = -LID_T / 2;
lid.add(face);
const wallDepth = CASE_T - BASE_T - 0.06;
for (const [w, h, x, y] of [[W - 1, 0.16, 0.5, H / 2 - 0.08], [W - 1, 0.16, 0.5, -H / 2 + 0.08], [0.16, H, W / 2 - 0.08, 0]]) {
  const wall = new THREE.Mesh(new RoundedBoxGeometry(w, h, wallDepth, 2, 0.04), clear);
  wall.position.set(x, y, -wallDepth / 2 - 0.02);
  lid.add(wall);
}
// Glints along the edges make the clear plastic read on any background.
const edges = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, LID_T)),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })
);
edges.position.z = -LID_T / 2;
lid.add(edges);
const baseEdges = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, CASE_T)),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })
);
baseEdges.position.z = CASE_T / 2;
jewel.add(baseEdges);

// Centre the whole case on its own middle, tilted the way you'd hold one.
jewel.position.set(0, 0, -CASE_T / 2);
const holder = new THREE.Group();
holder.add(jewel);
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
