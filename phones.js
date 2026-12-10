import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Procedural phones to carry the screenshots: the iPhone Air (to its real proportions, in
// centimetres: 15.62 × 7.47 × 0.564) and the iPhone Duo, which folds like a book.

const loader = new THREE.TextureLoader();

// A rectangle with each corner rounded on its own: [top-left, top-right, bottom-right, bottom-left].
export function roundedRect(w, h, radii) {
  const [tl, tr, br, bl] = typeof radii === 'number' ? [radii, radii, radii, radii] : radii;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + bl, -h / 2);
  s.lineTo(w / 2 - br, -h / 2);
  if (br) s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + br);
  s.lineTo(w / 2, h / 2 - tr);
  if (tr) s.quadraticCurveTo(w / 2, h / 2, w / 2 - tr, h / 2);
  s.lineTo(-w / 2 + tl, h / 2);
  if (tl) s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - tl);
  s.lineTo(-w / 2, -h / 2 + bl);
  if (bl) s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + bl, -h / 2);
  return s;
}

// A flat shape whose texture spans `span` (x0, x1, width), so a screen can be cut in two at the hinge.
function screenGeometry(shape, span) {
  const g = new THREE.ShapeGeometry(shape, 24);
  const { uv, position } = g.attributes;
  const box = new THREE.Box3().setFromBufferAttribute(position);
  for (let i = 0; i < uv.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    uv.setXY(i, (x - span[0]) / span[1], (y - box.min.y) / (box.max.y - box.min.y));
  }
  return g;
}

// Unlit, so the screenshot shows its own colours; dark until it loads.
function screenMaterial(src, onLoad) {
  const material = new THREE.MeshBasicMaterial({ color: 0x050508, toneMapped: false });
  loader.load(src, (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    material.map = texture;
    material.color.set(0xffffff);
    material.needsUpdate = true;
    onLoad?.(texture);
  });
  return material;
}

const glassBlack = new THREE.MeshPhysicalMaterial({ color: 0x030304, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 });
const lensGlass = new THREE.MeshPhysicalMaterial({ color: 0x07080c, roughness: 0.05, metalness: 0.2, clearcoat: 1, iridescence: 0.6, iridescenceIOR: 1.8 });

// The Air's four finishes: polished titanium frame, frosted glass back.
export const FINISHES = {
  black: { frame: 0x3a3b40, back: 0x1f2024 },
  white: { frame: 0xe8e5df, back: 0xf3f1ec },
  gold: { frame: 0xe6cfa6, back: 0xefe0c3 },
  blue: { frame: 0xb9cde3, back: 0xd3e2f1 }
};

const metal = (color) => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.1, envMapIntensity: 1.5 });
const frosted = (color) => new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 1.2 });

function slab(w, h, depth, radius, material) {
  const bevel = Math.min(0.12, depth * 0.3);
  const g = new THREE.ExtrudeGeometry(roundedRect(w - bevel * 2, h - bevel * 2, Math.max(0.01, radius - bevel)), {
    depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 24
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return new THREE.Mesh(g, material);
}

function lens(radius, ringMaterial) {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.12, 48), ringMaterial);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.78, 48), lensGlass);
  glass.position.z = -0.061;
  glass.rotation.y = Math.PI;
  group.add(glass);
  return group;
}

// MARK: iPhone Air

export function buildAir({ src, finish = 'black', onTexture }) {
  const W = 7.47, H = 15.62, T = 0.564, R = 1.25;
  const f = FINISHES[finish];
  const frameMat = metal(f.frame), backMat = frosted(f.back);
  const group = new THREE.Group();

  group.add(slab(W, H, T, R, frameMat));

  // Front: black glass, the screen inset in it, the Dynamic Island over the screen.
  const front = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(W - 0.08, H - 0.08, R - 0.04), 24), glassBlack);
  front.position.z = T / 2 + 0.004;
  group.add(front);
  const sh = H - 0.38, sw = sh * (1260 / 2736);
  const screen = new THREE.Mesh(screenGeometry(roundedRect(sw, sh, 1.05), [-sw / 2, sw]), screenMaterial(src, onTexture));
  screen.position.z = T / 2 + 0.014;
  group.add(screen);
  const island = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(2.1, 0.6, 0.3), 16), glassBlack);
  island.position.set(0, sh / 2 - 0.5, T / 2 + 0.024);
  group.add(island);

  // Back: frosted glass, and the plateau across the top with the camera.
  const back = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(W - 0.1, H - 0.1, R - 0.05), 24), backMat);
  back.rotation.y = Math.PI;
  back.position.z = -T / 2 - 0.004;
  group.add(back);
  const plateauH = 2.05;
  const plateau = new THREE.Mesh(new RoundedBoxGeometry(W - 0.42, plateauH, 0.36, 4, 0.16), frosted(f.frame));
  plateau.position.set(0, H / 2 - 0.36 - plateauH / 2, -T / 2 - 0.1);
  group.add(plateau);
  // Seen from the back the camera is on the left, which is +x here.
  const camera = lens(0.66, frameMat);
  camera.position.set(W / 2 - 1.45, plateau.position.y, -T / 2 - 0.3);
  group.add(camera);
  const flash = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshPhysicalMaterial({ color: 0xfff3d6, roughness: 0.3, transmission: 0.2 }));
  flash.rotation.y = Math.PI;
  flash.position.set(-W / 2 + 1.5, plateau.position.y, -T / 2 - 0.285);
  group.add(flash);
  const mic = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), glassBlack);
  mic.rotation.y = Math.PI;
  mic.position.set(-W / 2 + 2.3, plateau.position.y, -T / 2 - 0.285);
  group.add(mic);

  // Buttons: Action and volume on the left, side button and Camera Control on the right.
  for (const [side, y, len] of [[-1, 4.3, 0.55], [-1, 3.0, 0.95], [-1, 1.75, 0.95], [1, 2.6, 1.6], [1, -1.6, 0.95]]) {
    const button = new THREE.Mesh(new RoundedBoxGeometry(0.1, len, 0.3, 2, 0.045), frameMat);
    button.position.set(side * (W / 2 + 0.03), y, 0);
    group.add(button);
  }

  return { group, size: { width: W + 0.1, height: H }, screen };
}

// MARK: iPhone Duo

// Opens like a book: the inner screen runs across both halves, the outer one is on the cover.
export function buildDuo({ inner, outer, onTexture }) {
  const H = 14, half = 9.95, T = 0.46, R = 1.15;
  const frameMat = metal(0x2c2d31), backMat = frosted(0x1d1e22);
  const group = new THREE.Group(); // centred on the open phone; slides as it folds to stay centred
  const innerMat = screenMaterial(inner, onTexture);
  const sh = H - 0.3, sw = sh * (2853 / 2007);
  const span = [-sw / 2, sw];

  const makeHalf = (sign) => {
    // Each half: frame in z ∈ [-T, 0], its piece of the inner screen on z = 0, rounded on its outer corners.
    const h = new THREE.Group();
    const radii = sign < 0 ? [R, 0.02, 0.02, R] : [0.02, R, R, 0.02];
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRect(half, H, radii), {
      depth: T - 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3, curveSegments: 24
    }), frameMat);
    body.position.set(sign * half / 2, 0, -T + 0.04);
    h.add(body);
    const face = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(half - 0.04, H - 0.06, radii.map((r) => Math.max(0.01, r - 0.03))), 24), glassBlack);
    face.position.set(sign * half / 2, 0, 0.004);
    h.add(face);
    const pw = sw / 2;
    const sRadii = sign < 0 ? [R - 0.1, 0.01, 0.01, R - 0.1] : [0.01, R - 0.1, R - 0.1, 0.01];
    const piece = new THREE.Mesh(screenGeometry(roundedRect(pw, sh, sRadii), span), innerMat);
    piece.geometry.translate(sign * pw / 2, 0, 0);
    // Re-map after the move so the two halves meet in the middle of the picture.
    const { uv, position } = piece.geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (position.getX(i) - span[0]) / span[1]);
    piece.position.z = 0.014;
    h.add(piece);
    return h;
  };

  const left = makeHalf(-1);
  group.add(left);
  // The back of the left half carries the cameras.
  const back = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(half - 0.1, H - 0.1, [R, 0.02, 0.02, R]), 24), backMat);
  back.rotation.y = Math.PI;
  back.position.set(-half / 2, 0, -T - 0.004);
  left.add(back);
  const bump = new THREE.Mesh(new RoundedBoxGeometry(2.6, 4.2, 0.28, 4, 0.5), frosted(0x2c2d31));
  bump.position.set(-half + 1.75, H / 2 - 2.55, -T - 0.12);
  left.add(bump);
  for (const y of [H / 2 - 1.5, H / 2 - 3.2]) {
    const l = lens(0.62, frameMat);
    l.position.set(-half + 1.75, y, -T - 0.3);
    left.add(l);
  }

  // The right half turns about the hinge, at x = 0 on the screen's surface, over onto the left one.
  const hinge = new THREE.Group();
  group.add(hinge);
  const right = makeHalf(1);
  hinge.add(right);
  const ow = half - 0.5, oh = ow * (1400 / 962);
  const cover = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(half - 0.06, H - 0.06, [0.02, R, R, 0.02]), 24), glassBlack);
  cover.rotation.y = Math.PI;
  cover.position.set(half / 2, 0, -T - 0.004);
  right.add(cover);
  const outerScreen = new THREE.Mesh(screenGeometry(roundedRect(ow, oh, 0.95), [-ow / 2, ow]), screenMaterial(outer));
  outerScreen.rotation.y = Math.PI;
  outerScreen.position.set(half / 2, 0, -T - 0.014);
  right.add(outerScreen);

  // 0: open flat, 1: closed. The phone slides so it stays centred as it narrows.
  const setFold = (amount) => {
    hinge.rotation.y = -amount * Math.PI;
    hinge.position.z = 0.03 * amount; // the screens never touch when shut
    const narrow = (1 - Math.cos(amount * Math.PI)) / 2;
    group.position.x = (half / 2) * narrow;
    group.position.z = -T * narrow * 0.5;
  };
  setFold(0);
  return { group, size: { width: half * 2, height: H }, setFold };
}
