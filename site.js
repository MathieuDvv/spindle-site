import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildJewel } from './jewel.js';
import { buildAir, buildDuo } from './phones.js';

// A ring of objects in the manner of Tempofolio's carousel: the jewel case, then the app on
// iPhone Air and iPhone Duo models. The one in front is sharp and lit and plays its move, the
// rest turn slowly in the fog, and the page takes on the colour of the one in front.
// `move` is how each phone shows off when it comes to the front.

const SLIDES = [
  { kind: 'case', color: '#ff3355', ink: '#fff5f6', title: 'Spindle', text: 'A music player for iPhone.' },
  { src: 'shots/player.jpg', finish: 'black', move: 'showcase', color: '#ff6a1a', ink: '#fff8f0', title: 'Every song sets the room', text: 'The player takes on the colours of the artwork.' },
  { src: 'shots/lyrics.jpg', finish: 'white', move: 'rock', color: '#7b2ff7', ink: '#f6f0ff', title: 'Sing along', text: 'Time-synced lyrics scroll under glass controls.' },
  { src: 'shots/album.jpg', finish: 'gold', move: 'flip', color: '#ffbd08', ink: '#1a1405', title: 'Albums worth opening', text: 'The full story, a clean track list, one tap to play.' },
  { src: 'shots/artist.jpg', finish: 'blue', move: 'showcase', color: '#1f4bff', ink: '#f0f3ff', title: 'Artists get the full stage', text: 'Edge-to-edge photos, each name set in its own type.' },
  { src: 'shots/home.jpg', finish: 'black', move: 'lean', color: '#ff55c9', ink: '#2a0820', title: 'Your music, up front', text: 'Speed dial, mixes and your library, in Liquid Glass.' },
  { src: 'shots/backdrop.jpg', finish: 'blue', move: 'rock', color: '#22b8ff', ink: '#03141f', title: 'Painted past the cover', text: 'A model on your iPhone extends each cover into a full-screen backdrop.' },
  { kind: 'duo', inner: 'shots/duo.jpg', outer: 'shots/duo-folded.jpg', color: '#14c27a', ink: '#03190f', title: 'At home on iPhone Duo', text: 'Folded or open, the layout follows the screen.' }
];

const FOV = 30;
const DISTANCE = 40; // camera to the front item
const AUTO_SPIN = 0.45; // rad/s, for the items at the sides and behind
const TURN = Math.PI * 2;
const canvas = document.getElementById('scene');
const caption = document.getElementById('caption');
const counter = document.getElementById('counter');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mod = (n, m) => ((n % m) + m) % m;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pad = (n) => String(n).padStart(2, '0');
const smooth = (x) => x * x * (3 - 2 * x);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<p class="fallback">Spindle</p>');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const bg = new THREE.Color(SLIDES[0].color);
const bgTarget = bg.clone();
const scene = new THREE.Scene();
// The page's colour is painted by CSS behind a clear canvas, so tone mapping can't dull it.
renderer.setClearColor(0x000000, 0);
scene.fog = new THREE.Fog(bg, 50, 120);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 1.15;

// Nothing comes closer than ~35 units, so a far near plane keeps depth precise for the thin layers of glass.
const camera = new THREE.PerspectiveCamera(FOV, 1, 8, 400);
const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(-6, 10, 12);
scene.add(key);
const rim = new THREE.DirectionalLight(0xffffff, 1.4);
rim.position.set(10, -4, -8);
scene.add(rim);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 0.45));

const ring = new THREE.Group();
scene.add(ring);

// MARK: Items

const jewel = buildJewel();
const items = SLIDES.map((slide, i) => {
  const holder = new THREE.Group(); // on the ring
  const float = new THREE.Group(); // bob and pointer tilt
  const spinner = new THREE.Group(); // turns and moves
  holder.add(float);
  float.add(spinner);
  let size, model = {};
  if (slide.kind === 'case') {
    spinner.add(jewel.group);
    // Turning, the case is as wide as its diagonal.
    size = { width: Math.hypot(jewel.size.width, jewel.size.depth) * 1.05, height: jewel.size.height * 1.1 };
  } else if (slide.kind === 'duo') {
    model = buildDuo(slide);
    spinner.add(model.group);
    size = model.size;
  } else {
    model = buildAir(slide);
    spinner.add(model.group);
    size = model.size;
  }
  holder.userData.index = i;
  ring.add(holder);
  return {
    slide, holder, float, spinner, size, model, scale: 1,
    spin: { angle: i === 0 ? 0.42 : i * 1.3, velocity: AUTO_SPIN, tilt: 0 },
    since: 0, // seconds at the front
    fold: 0
  };
});

// MARK: Layout

const state = { index: 0, current: 0, drag: null, wheelLock: 0, open: false, openAmount: 0, pointer: new THREE.Vector2() };
const layout = { width: 1, height: 1, radius: 30, step: TURN / SLIDES.length };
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
  const boxH = viewH * (narrow ? 0.52 : 0.58);
  const boxW = viewW * (narrow ? 0.8 : 0.56);
  items.forEach((it) => { it.scale = Math.min(boxH / it.size.height, boxW / it.size.width); });
  // Neighbours' edges peek in from the sides, as in Tempofolio.
  const typical = items[1].size.width * items[1].scale;
  const s = Math.sin(layout.step), c = Math.cos(layout.step);
  const target = viewW / 2 + typical * 0.1;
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
  camera.setViewOffset(width, height, 0, height * (narrow ? 0.1 : 0.08), width, height);
  camera.updateProjectionMatrix();
  scene.fog.near = DISTANCE + 4;
  scene.fog.far = DISTANCE + layout.radius * 1.7;
}

// MARK: Captions

function applySlide(direction = 0) {
  const it = selected();
  const number = mod(state.index, items.length);
  bgTarget.set(it.slide.color);
  document.documentElement.style.setProperty('--ink', it.slide.ink);
  counter.textContent = `${pad(number + 1)} / ${pad(items.length)}`;
  canvas.setAttribute('aria-label', it.slide.kind === 'case'
    ? 'A clear CD case with a disc inside. Tap to open the lid.'
    : `${it.slide.kind === 'duo' ? 'iPhone Duo' : 'iPhone Air'} showing Spindle: ${it.slide.title}. ${it.slide.text}`);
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
  caption.append(next);
}

function go(delta) {
  if (!delta) return;
  state.index += delta;
  selected().since = 0;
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
  const hit = raycaster.intersectObjects(items.map((it) => it.holder), true)[0];
  let o = hit?.object;
  while (o && o.userData.index === undefined) o = o.parent;
  return o ? items[o.userData.index] : null;
}

canvas.addEventListener('pointerdown', (e) => {
  state.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, offset: 0, moved: false, vertical: false };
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
  if (d.moved) d.offset = dx / Math.max(320, innerWidth * 0.45);
});
const endDrag = (e) => {
  const d = state.drag;
  if (!d || e.pointerId !== d.id) return;
  state.drag = null;
  if (d.moved) {
    go(-Math.round(d.offset * 1.4) || -Math.sign(d.offset));
    return;
  }
  if (e.type !== 'pointerup' || d.vertical) return;
  const hit = pick(e);
  if (!hit) return;
  if (hit !== selected()) goTo(items.indexOf(hit));
  else if (hit === items[0]) state.open = !state.open;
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
  }
});
document.querySelector('[data-prev]').addEventListener('click', () => go(-1));
document.querySelector('[data-next]').addEventListener('click', () => go(1));

// MARK: Moves

// The phone in front faces the viewer, then every few seconds shows itself off.
// Returns the turn (y), tilt (x) and roll (z) to add to its resting pose.
const PERIOD = 6.5;
function move(it, t) {
  const kind = it.slide.move;
  // A flourish plays in the first 2.2 s of every cycle but the first. Full turns add up rather
  // than spring back, so the phone never unwinds: `turns` counts them, `p` is the one under way.
  const cycles = Math.floor(t / PERIOD);
  const p = cycles >= 1 ? smooth(Math.min((t % PERIOD) / 2.2, 1)) : 0;
  const turns = Math.max(0, cycles - 1) + p;
  const idle = Math.sin(t * 0.9);
  switch (kind) {
    case 'showcase': // a full turn, to show the back and its camera
      return { y: turns * TURN + idle * 0.22, x: Math.sin(p * Math.PI) * -0.18, z: 0 };
    case 'flip': // over the top and round to the front
      return { y: idle * 0.2, x: turns * TURN, z: 0 };
    case 'rock': // a slow sway, then a half turn to the back and back again
      return { y: Math.sin(p * Math.PI) * Math.PI + idle * 0.3, x: Math.sin(t * 0.7) * 0.1, z: 0 };
    case 'lean': // leans in, as if picked up, then a turn the other way
      return { y: turns * -TURN + idle * 0.15, x: -0.12 + Math.sin(t * 1.3) * 0.05, z: Math.sin(t * 0.8) * 0.1 };
    default:
      return { y: idle * 0.2, x: 0, z: 0 };
  }
}

// The Duo in front opens and closes; elsewhere it stays shut and turns.
function duoFold(it, front, dt) {
  let target = 1;
  if (front) {
    const c = (it.since % 9) / 9; // open 0–0.45, closing, shut 0.6–0.85, opening
    target = c < 0.45 ? 0 : c < 0.6 ? smooth((c - 0.45) / 0.15) : c < 0.85 ? 1 : 1 - smooth((c - 0.85) / 0.15);
    if (it.since < 0.8) target = 0;
  }
  it.fold += (target - it.fold) * (reduceMotion ? 1 : 1 - Math.pow(front ? 0.02 : 0.2, dt));
  it.model.setFold(it.fold);
}

// MARK: Loop

const clock = new THREE.Clock();
function render() {
  // Easing steps are capped so a stall doesn't jump; the moves' timers keep real time.
  const raw = Math.min(clock.getDelta(), 0.5);
  const dt = Math.min(raw, 0.05);
  const t = clock.elapsedTime;
  if (canvas.clientWidth !== layout.width || canvas.clientHeight !== layout.height) computeLayout();
  const ease = reduceMotion ? 1 : 1 - Math.pow(0.0018, dt);

  const target = state.index - (state.drag?.moved ? state.drag.offset * 1.4 : 0);
  state.current += (target - state.current) * ease;
  ring.rotation.y = -state.current * layout.step;

  bg.lerp(bgTarget, reduceMotion ? 1 : 1 - Math.pow(0.02, dt));
  scene.fog.color.copy(bg);
  document.documentElement.style.setProperty('--bg', `#${bg.getHexString()}`);

  const front = selected();
  items.forEach((it, i) => {
    const isFront = it === front;
    it.float.scale.setScalar(it.scale);
    it.float.position.y = reduceMotion ? 0 : Math.sin(t * 1.1 + i) * 0.15;
    const tiltY = isFront ? state.pointer.x * 0.2 : 0;
    const tiltX = isFront ? state.pointer.y * 0.1 : 0;
    it.float.rotation.y += (tiltY - it.float.rotation.y) * ease * 0.6;
    it.float.rotation.x += (tiltX - it.float.rotation.x) * ease * 0.6;

    const spin = it.spin;
    if (isFront) it.since += raw;
    if (it.slide.kind === 'case') {
      // The case turns slowly in front, faster elsewhere, and opens on a tap.
      if (!reduceMotion) spin.angle += dt * (isFront ? 0.12 : AUTO_SPIN);
      it.spinner.rotation.set(-0.12, spin.angle, 0.02);
      return;
    }
    if (it.slide.kind === 'duo') duoFold(it, isFront, dt);
    if (isFront && !reduceMotion) {
      // Settle to face the viewer, then play its move on top.
      spin.velocity *= Math.pow(0.1, dt);
      if (Math.abs(spin.velocity) < 0.6) {
        const home = Math.round(spin.angle / TURN) * TURN;
        spin.angle += (home - spin.angle) * (1 - Math.pow(0.04, dt));
      }
      spin.angle += spin.velocity * dt;
      const m = it.slide.kind === 'duo'
        ? { y: Math.sin(t * 0.8) * 0.25, x: -0.08 + Math.sin(t * 0.6) * 0.06, z: 0 }
        : move(it, it.since);
      spin.move = spin.move || { y: 0, x: 0, z: 0 };
      for (const k of ['y', 'x', 'z']) spin.move[k] += (m[k] - spin.move[k]) * (1 - Math.pow(0.0005, dt));
    } else {
      // Away from the front: a steady turn, like Tempofolio's objects, and no pose.
      const cruise = reduceMotion ? 0 : AUTO_SPIN;
      spin.velocity += (cruise - spin.velocity) * (1 - Math.pow(0.35, dt));
      spin.angle += spin.velocity * dt;
      spin.move = spin.move || { y: 0, x: 0, z: 0 };
      // Whole turns from its moves go into its spin, so leaving the front doesn't unwind them.
      const wrapY = Math.atan2(Math.sin(spin.move.y), Math.cos(spin.move.y));
      spin.angle += spin.move.y - wrapY;
      spin.move.y = wrapY;
      spin.move.x = Math.atan2(Math.sin(spin.move.x), Math.cos(spin.move.x));
      for (const k of ['y', 'x', 'z']) spin.move[k] += (0 - spin.move[k]) * (1 - Math.pow(0.05, dt));
      it.since = 0;
    }
    it.spinner.rotation.set(spin.move.x, spin.angle + spin.move.y, spin.move.z);
  });

  if (front !== items[0]) state.open = false;
  state.openAmount += ((state.open ? 1 : 0) - state.openAmount) * (reduceMotion ? 1 : 1 - Math.exp(-dt * 5));
  jewel.lidPivot.rotation.y = -state.openAmount * THREE.MathUtils.degToRad(118);
  jewel.disc.rotation.z -= dt * (0.15 + state.openAmount * 1.4) * (reduceMotion ? 0 : 1);

  renderer.render(scene, camera);
}

computeLayout();
applySlide(0);
renderer.setAnimationLoop(render);
