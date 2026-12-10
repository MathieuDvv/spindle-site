import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildJewel } from './jewel.js';

// The jewel case opens the page. The first swipe left or right brings in a ring of the app's
// screens around it, in the manner of Tempofolio's carousel: the one in front sharp and lit,
// the rest going back into the fog, the page taking on the colour of the screen in front.

const SLIDES = [
  { kind: 'case', title: 'Spindle', text: 'A music player for iPhone. Tap the case to open it.' },
  { src: 'shots/player.jpg', title: 'Every song sets the room', text: 'The player takes on the colours of the artwork.' },
  { src: 'shots/lyrics.jpg', title: 'Sing along', text: 'Time-synced lyrics scroll under glass controls.' },
  { src: 'shots/album.jpg', title: 'Albums worth opening', text: 'The full story, a clean track list, one tap to play.' },
  { src: 'shots/artist.jpg', title: 'Artists get the full stage', text: 'Edge-to-edge photos, each name set in its own type.' },
  { src: 'shots/home.jpg', title: 'Your music, up front', text: 'Speed dial, mixes and your library, in Liquid Glass.' },
  { src: 'shots/backdrop.jpg', title: 'Painted past the cover', text: 'A model on your iPhone extends each cover into a full-screen backdrop.' },
  { src: 'shots/duo.jpg', title: 'At home on iPhone Duo', text: 'Folded or open, the layout follows the screen.', wide: true }
];

const BASE_BG = '#0a0b14';
const FOV = 30;
const DISTANCE = 40; // camera to the front item
const canvas = document.getElementById('scene');
const hint = document.getElementById('hint');
const caption = document.getElementById('caption');
const counter = document.getElementById('counter');
const nav = document.getElementById('nav');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mod = (n, m) => ((n % m) + m) % m;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pad = (n) => String(n).padStart(2, '0');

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

const bg = new THREE.Color(BASE_BG);
const bgTarget = new THREE.Color(BASE_BG);
const scene = new THREE.Scene();
scene.background = bg;
scene.fog = new THREE.Fog(bg, 50, 120);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 1.15;

const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(-6, 10, 12);
scene.add(key);
const rim = new THREE.DirectionalLight(0x9db4ff, 1.6);
rim.position.set(10, -4, -8);
scene.add(rim);
scene.add(new THREE.AmbientLight(0xffffff, 0.15));

const ring = new THREE.Group();
scene.add(ring);

// MARK: Items

const roundedRect = (w, h, r) => {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return s;
};

const bezel = new THREE.MeshPhysicalMaterial({
  color: 0x14151c, metalness: 0.6, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.4
});
const loader = new THREE.TextureLoader();

// A phone: a dark frame with the screenshot on its face, its corners rounded like the screen's.
const buildPhone = (slide) => {
  const h = 10;
  const w = slide.wide ? h * (1400 / 985) : h * (690 / 1500);
  const radius = Math.min(w, h) * (slide.wide ? 0.06 : 0.12);
  const border = 0.28;
  const group = new THREE.Group();
  const frame = new THREE.Mesh(
    new THREE.ExtrudeGeometry(roundedRect(w + border * 2, h + border * 2, radius + border), {
      depth: 0.36, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 3, curveSegments: 16
    }),
    bezel
  );
  frame.position.z = -0.36;
  group.add(frame);
  const screenGeometry = new THREE.ShapeGeometry(roundedRect(w, h, radius), 16);
  const uv = screenGeometry.attributes.uv, pos = screenGeometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  const screen = new THREE.Mesh(screenGeometry, new THREE.MeshBasicMaterial({ color: 0x050508, toneMapped: false }));
  screen.position.z = 0.1;
  group.add(screen);
  loader.load(slide.src, (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    screen.material.map = texture;
    screen.material.color.set(0xffffff);
    screen.material.needsUpdate = true;
    slide.tint = tintOf(texture.image);
    if (selected() === item(slide)) bgTarget.copy(slide.tint);
  });
  return { group, width: w + border * 2, height: h + border * 2 };
};

// The page's colour behind a screen: its average colour, deepened and pulled toward the night blue.
const tintOf = (image) => {
  const c = document.createElement('canvas');
  c.width = c.height = 24;
  const g = c.getContext('2d');
  g.drawImage(image, 0, 0, 24, 24);
  const data = g.getImageData(0, 0, 24, 24).data;
  let r = 0, gr = 0, b = 0;
  for (let i = 0; i < data.length; i += 4) { r += data[i]; gr += data[i + 1]; b += data[i + 2]; }
  const n = data.length / 4;
  const colour = new THREE.Color().setRGB(r / n / 255, gr / n / 255, b / n / 255, THREE.SRGBColorSpace);
  const hsl = {};
  colour.getHSL(hsl);
  colour.setHSL(hsl.h, clamp(hsl.s * 1.3, 0, 0.75), clamp(hsl.l * 0.5, 0.05, 0.16));
  return colour.lerp(new THREE.Color(BASE_BG), 0.35);
};

const jewel = buildJewel();
const items = SLIDES.map((slide, i) => {
  const holder = new THREE.Group(); // on the ring
  const float = new THREE.Group(); // bob, pointer tilt, and growing in
  const spinner = new THREE.Group(); // the case's own turn
  holder.add(float);
  float.add(spinner);
  let size;
  if (slide.kind === 'case') {
    spinner.add(jewel.group);
    spinner.rotation.set(-0.12, 0.42, 0.02);
    // Turning, the case is as wide as its diagonal.
    size = { width: Math.hypot(jewel.size.width, jewel.size.depth) * 1.05, height: jewel.size.height * 1.1 };
  } else {
    const phone = buildPhone(slide);
    spinner.add(phone.group);
    size = { width: phone.width, height: phone.height };
  }
  holder.userData.index = i;
  ring.add(holder);
  return { slide, holder, float, spinner, size, scale: 1, shown: i === 0 ? 1 : 0, spin: 0.42, tilt: -0.12 };
});
const item = (slide) => items.find((it) => it.slide === slide);

// MARK: Layout

const state = { index: 0, current: 0, revealed: false, drag: null, wheelLock: 0, open: false, openAmount: 0, pointer: new THREE.Vector2() };
const layout = { width: 1, height: 1, radius: 30, step: (Math.PI * 2) / SLIDES.length, lift: 0 };
const selected = () => items[mod(state.index, items.length)];

function computeLayout() {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  renderer.setSize(width, height, false);
  layout.width = width;
  layout.height = height;
  const aspect = width / height;
  const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const viewH = 2 * DISTANCE * tan, viewW = viewH * aspect;
  const narrow = aspect < 0.8;
  // Each item fits a box above the caption: most of the height, and the width a narrow screen allows.
  const boxH = viewH * (narrow ? 0.5 : 0.56);
  const boxW = viewW * (narrow ? 0.82 : 0.62);
  items.forEach((it) => {
    it.scale = Math.min(boxH / it.size.height, boxW / it.size.width);
  });
  // Neighbours' edges peek in from the sides, as in Tempofolio.
  const typical = items[1].size.width * items[1].scale;
  const s = Math.sin(layout.step), c = Math.cos(layout.step);
  const target = viewW / 2 + typical * 0.05;
  layout.radius = clamp(target / (s - (target * (1 - c)) / DISTANCE), typical * 1.8, 120);
  items.forEach((it, i) => {
    const angle = i * layout.step;
    it.holder.position.set(Math.sin(angle) * layout.radius, 0, Math.cos(angle) * layout.radius);
    it.holder.rotation.y = angle;
  });
  camera.aspect = aspect;
  camera.position.set(0, DISTANCE * 0.16, layout.radius + DISTANCE);
  camera.lookAt(0, 0, layout.radius);
  // The front item sits above the caption.
  layout.lift = height * (narrow ? 0.11 : 0.08);
  camera.setViewOffset(width, height, 0, layout.lift, width, height);
  camera.updateProjectionMatrix();
  scene.fog.near = DISTANCE + 4;
  scene.fog.far = DISTANCE + layout.radius * 1.6;
}

// MARK: Captions

let captionTimer;
function applySlide(direction = 0) {
  const it = selected();
  const number = mod(state.index, items.length);
  bgTarget.set(BASE_BG);
  if (it.slide.tint) bgTarget.copy(it.slide.tint);
  counter.textContent = `${pad(number + 1)} / ${pad(items.length)}`;
  canvas.setAttribute('aria-label', it.slide.kind === 'case'
    ? 'A clear CD case with a disc inside. Tap to open the lid, swipe to see the app.'
    : `Screenshot: ${it.slide.title}. ${it.slide.text}`);
  const next = document.createElement('div');
  next.className = 'slide-text';
  next.dataset.dir = direction >= 0 ? 'next' : 'prev';
  next.innerHTML = '<h2></h2><p></p>';
  next.querySelector('h2').textContent = it.slide.title;
  next.querySelector('p').textContent = it.slide.text;
  caption.querySelectorAll('.slide-text').forEach((old) => {
    old.classList.add('leaving');
    old.dataset.dir = next.dataset.dir;
    setTimeout(() => old.remove(), 600);
  });
  clearTimeout(captionTimer);
  caption.append(next);
}

function reveal() {
  if (state.revealed) return;
  state.revealed = true;
  document.body.classList.add('touring');
  hint.classList.add('gone');
}

function go(delta) {
  if (!delta) return;
  reveal();
  state.index += delta;
  applySlide(Math.sign(delta));
}

function goTo(i) {
  let delta = mod(i - mod(state.index, items.length), items.length);
  if (delta > items.length / 2) delta -= items.length;
  go(delta);
}

// MARK: Input

const raycaster = new THREE.Raycaster();
function pick(event) {
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(items.filter((it) => it.shown > 0.5).map((it) => it.holder), true)[0];
  let o = hit?.object;
  while (o && o.userData.index === undefined) o = o.parent;
  return o ? items[o.userData.index] : null;
}

canvas.addEventListener('pointerdown', (e) => {
  state.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, offset: 0, moved: false, vertical: false, tilt: items[0].tilt };
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  state.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  const d = state.drag;
  if (!d || e.pointerId !== d.id) return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y;
  if (!d.moved && !d.vertical) {
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) d.moved = true;
    else if (Math.abs(dy) > 8) d.vertical = true;
  }
  if (d.moved) {
    // The ring follows the finger; the case shows the way out with the rest of the ring.
    if (!state.revealed && Math.abs(dx) > 24) reveal();
    d.offset = dx / Math.max(320, innerWidth * 0.45);
  } else if (d.vertical && selected() === items[0]) {
    items[0].tilt = clamp(d.tilt + dy * 0.005, -0.9, 0.6);
  }
});
const endDrag = (e) => {
  const d = state.drag;
  if (!d || e.pointerId !== d.id) return;
  state.drag = null;
  if (d.moved) {
    const delta = -Math.round(d.offset * 1.4) || -Math.sign(d.offset);
    go(delta);
    return;
  }
  if (e.type !== 'pointerup' || d.vertical) return;
  const hit = pick(e);
  if (!hit) return;
  if (hit === selected()) {
    if (hit === items[0]) { state.open = !state.open; hint.classList.add('gone'); }
  } else goTo(items.indexOf(hit));
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5 || Math.abs(e.deltaX) < 24) return;
  const now = performance.now();
  if (now < state.wheelLock) return;
  state.wheelLock = now + 650;
  go(e.deltaX > 0 ? 1 : -1);
}, { passive: true });

addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') go(1);
  else if (e.key === 'ArrowLeft') go(-1);
  else if ((e.key === ' ' || e.key === 'Enter') && selected() === items[0] && e.target === document.body) {
    e.preventDefault();
    state.open = !state.open;
    hint.classList.add('gone');
  }
});
nav.addEventListener('click', (e) => {
  const button = e.target.closest('[data-step]');
  if (button) go(Number(button.dataset.step));
});

// MARK: Loop

const clock = new THREE.Clock();
function render() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  if (canvas.clientWidth !== layout.width || canvas.clientHeight !== layout.height) computeLayout();
  const ease = reduceMotion ? 1 : 1 - Math.pow(0.0018, dt);

  const target = state.index - (state.drag?.moved ? state.drag.offset * 1.4 : 0);
  state.current += (target - state.current) * ease;
  ring.rotation.y = -state.current * layout.step;

  bg.lerp(bgTarget, reduceMotion ? 1 : 1 - Math.pow(0.05, dt));
  scene.fog.color.copy(bg);
  document.documentElement.style.setProperty('--bg', `#${bg.getHexString()}`);

  const front = selected();
  items.forEach((it, i) => {
    // The screens grow in on the first swipe, one after another out from the case.
    const order = Math.min(i, items.length - i);
    const want = state.revealed || i === 0 ? 1 : 0;
    if (want && it.shown < 1) it.delay = (it.delay ?? order * 0.07) - dt;
    if (!want || (it.delay ?? 0) <= 0) it.shown += (want - it.shown) * (reduceMotion ? 1 : 1 - Math.pow(0.004, dt));
    it.holder.visible = it.shown > 0.01;
    const grow = it.shown * (2 - it.shown);
    it.float.scale.setScalar(it.scale * Math.max(grow, 0.001));

    const isFront = it === front;
    const bob = reduceMotion ? 0 : Math.sin(t * 1.1 + i) * 0.12;
    it.float.position.y = bob;
    const tiltY = isFront ? state.pointer.x * 0.18 : 0;
    const tiltX = isFront ? state.pointer.y * 0.08 : 0;
    const idle = reduceMotion || it.slide.kind === 'case' ? 0 : Math.sin(t * 0.45 + i * 1.7) * 0.12;
    it.float.rotation.y += (idle + tiltY - it.float.rotation.y) * ease * 0.6;
    it.float.rotation.x += (tiltX - it.float.rotation.x) * ease * 0.6;
  });

  // The case turns slowly, faster while it's away from the front, and opens on a tap.
  const caseItem = items[0];
  if (!reduceMotion) caseItem.spin += dt * (front === caseItem ? 0.12 : 0.35);
  if (front !== caseItem || state.drag?.vertical !== true) caseItem.tilt += (-0.12 - caseItem.tilt) * (1 - Math.pow(0.2, dt));
  caseItem.spinner.rotation.set(caseItem.tilt, caseItem.spin, 0.02);
  if (front !== caseItem) state.open = false;
  state.openAmount += ((state.open ? 1 : 0) - state.openAmount) * (reduceMotion ? 1 : 1 - Math.exp(-dt * 5));
  jewel.lidPivot.rotation.y = -state.openAmount * THREE.MathUtils.degToRad(118);
  jewel.disc.rotation.z -= dt * (0.15 + state.openAmount * 1.4) * (reduceMotion ? 0 : 1);

  renderer.render(scene, camera);
}

computeLayout();
applySlide(0);
renderer.setAnimationLoop(render);
