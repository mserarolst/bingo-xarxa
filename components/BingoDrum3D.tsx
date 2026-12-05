'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TOTAL_BALLS, ballColor } from '@/lib/bingo';

type Props = {
  /** Boles extretes, en ordre. Quan n'arriba una de nova es fa l'animació. */
  drawn: number[];
  /** Quantes boles ja s'han "destapat" (la bola nova només compta quan apareix a pantalla). */
  onRevealedCountChange?: (count: number) => void;
  /** Es crida en el moment que la bola nova es mostra davant la càmera. */
  onReveal?: (n: number) => void;
  /** true mentre hi ha una animació en curs. */
  onBusyChange?: (busy: boolean) => void;
  /** Cada cop que augmenta, el bombo fa festa (línia/bingo). */
  party?: number;
  className?: string;
};

// ---------- Constants de l'escena ----------
const R = 2.2; // radi del bombo
const BALL_R = 0.26; // radi de les boles dins el bombo
const INNER = R - BALL_R - 0.04;
const GRAVITY = -14;
const BASE_SPIN = 0.6;
const STIR_SPIN = 2.6;

// Línia de temps de l'animació (segons)
const T_STIR = 1.6;
const T_EXIT = T_STIR + 0.5;
const T_REVEAL = T_EXIT + 0.9;
const T_HOLD = T_REVEAL + 2.2;
const T_END = T_HOLD + 0.9;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

function makeBallTexture(n: number, maxAniso: number, W = 512) {
  const H = W / 2;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = ballColor(n);
  ctx.fillRect(0, 0, W, H);
  // franja brillant suau a l'equador
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(0,0,0,0.18)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  grad.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  for (const cx of [W * 0.25, W * 0.75]) {
    ctx.beginPath();
    ctx.arc(cx, H / 2, H * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = H * 0.025;
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.stroke();
    ctx.fillStyle = '#141414';
    ctx.font = `900 ${n >= 10 ? H * 0.3 : H * 0.36}px Arial, Helvetica, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), cx, H / 2 + H * 0.02);
    if (n === 6 || n === 9) {
      ctx.fillRect(cx - H * 0.07, H / 2 + H * 0.17, H * 0.14, H * 0.025);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeRadialTexture(stops: [number, string][]) {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRaysTexture() {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const rays = 18;
  ctx.translate(s / 2, s / 2);
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const w = (Math.PI / rays) * 0.55;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, s / 2, a - w, a + w);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Retalla el marge blanc del logo i el centra en una placa blanca amb la proporció indicada. */
function makeLogoTexture(img: HTMLImageElement, aspect: number, maxAniso: number) {
  const src = document.createElement('canvas');
  src.width = img.naturalWidth;
  src.height = img.naturalHeight;
  const sctx = src.getContext('2d')!;
  sctx.drawImage(img, 0, 0);
  const { data, width, height } = sctx.getImageData(0, 0, src.width, src.height);
  let x0 = width, y0 = height, x1 = 0, y1 = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] > 40 && (data[i] < 200 || data[i + 1] < 200 || data[i + 2] < 200)) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 <= x0 || y1 <= y0) {
    x0 = 0; y0 = 0; x1 = width - 1; y1 = height - 1;
  }
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;

  const H = 1024;
  const W = Math.round(H * aspect);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  const pad = 0.08;
  const scale = Math.min((W * (1 - 2 * pad)) / cw, (H * (1 - 2 * pad)) / ch);
  const dw = cw * scale;
  const dh = ch * scale;
  ctx.drawImage(src, x0, y0, cw, ch, (W - dw) / 2, (H - dh) / 2, dw, dh);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

type Ball = {
  n: number;
  mesh: THREE.Mesh;
  pos: THREE.Vector3; // coordenades locals del bombo
  vel: THREE.Vector3;
  spin: THREE.Vector3; // velocitat angular
  inDrum: boolean;
};

export default function BingoDrum3D({ drawn, onRevealedCountChange, onReveal, onBusyChange, party = 0, className }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{ sync: (d: number[]) => void; party: () => void } | null>(null);
  const drawnRef = useRef(drawn);
  const cbRef = useRef({ onRevealedCountChange, onReveal, onBusyChange });
  useEffect(() => {
    drawnRef.current = drawn;
    cbRef.current = { onRevealedCountChange, onReveal, onBusyChange };
  });

  useEffect(() => {
    const container = containerRef.current!;

    // ---------- Renderer, càmera, escena ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 8, 6);
    scene.add(key);
    const blue = new THREE.PointLight(0x2f8fff, 60, 30);
    blue.position.set(-7, 2, 5);
    scene.add(blue);
    const green = new THREE.PointLight(0x8ee04a, 45, 30);
    green.position.set(7, -1, 5);
    scene.add(green);
    const revealLight = new THREE.PointLight(0xffd36b, 0, 14);
    scene.add(revealLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const disposables: { dispose: () => void }[] = [envTex, pmrem];

    // ---------- Estrelles de fons ----------
    const starTex = makeRadialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.3, 'rgba(255,255,255,0.6)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    const starGeo = new THREE.BufferGeometry();
    const starCount = 400;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 70;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 40;
      starPos[i * 3 + 2] = -10 - Math.random() * 25;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.35,
      map: starTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xbfd9ff,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);
    disposables.push(starTex, starGeo, starMat);

    // ---------- Bombo ----------
    const drumGroup = new THREE.Group();
    scene.add(drumGroup);

    const gold = new THREE.MeshStandardMaterial({ color: 0xd8b04a, metalness: 1, roughness: 0.22 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x23324a, metalness: 0.8, roughness: 0.35 });
    disposables.push(gold, darkMetal);

    const glassBack = new THREE.MeshPhysicalMaterial({
      color: 0xbfe3ff,
      roughness: 0.05,
      metalness: 0,
      transparent: true,
      opacity: 0.08,
      side: THREE.BackSide,
      depthWrite: false,
      envMapIntensity: 1.5,
    });
    const glassFront = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.02,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.14,
      side: THREE.FrontSide,
      depthWrite: false,
      envMapIntensity: 2.5,
    });
    const glassGeo = new THREE.SphereGeometry(R, 64, 48);
    const glassB = new THREE.Mesh(glassGeo, glassBack);
    const glassF = new THREE.Mesh(glassGeo, glassFront);
    glassB.renderOrder = 1;
    glassF.renderOrder = 3;
    drumGroup.add(glassB, glassF);
    disposables.push(glassGeo, glassBack, glassFront);

    // gàbia giratòria (meridians daurats al voltant de l'eix z)
    const cage = new THREE.Group();
    const meridianGeo = new THREE.TorusGeometry(R + 0.02, 0.025, 8, 96);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(meridianGeo, gold);
      m.rotation.order = 'ZYX';
      m.rotation.z = (i / 6) * Math.PI;
      m.rotation.y = Math.PI / 2;
      cage.add(m);
    }
    const equatorGeo = new THREE.TorusGeometry(R + 0.03, 0.055, 12, 128);
    const equator = new THREE.Mesh(equatorGeo, gold);
    cage.add(equator);
    drumGroup.add(cage);
    disposables.push(meridianGeo, equatorGeo);

    // eix
    const axleGeo = new THREE.CylinderGeometry(0.09, 0.09, 2 * R + 0.8, 20);
    const axle = new THREE.Mesh(axleGeo, gold);
    axle.rotation.x = Math.PI / 2;
    drumGroup.add(axle);
    const capGeo = new THREE.SphereGeometry(0.17, 24, 16);
    for (const z of [R + 0.4, -R - 0.4]) {
      const cap = new THREE.Mesh(capGeo, gold);
      cap.position.z = z;
      drumGroup.add(cap);
    }
    disposables.push(axleGeo, capGeo);

    // forquilla de suport i peana
    const forkGeo = new THREE.TorusGeometry(R + 0.4, 0.09, 14, 80, Math.PI);
    const fork = new THREE.Mesh(forkGeo, darkMetal);
    fork.rotation.order = 'YXZ';
    fork.rotation.y = Math.PI / 2;
    fork.rotation.z = Math.PI;
    drumGroup.add(fork);
    const postGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.6, 20);
    const post = new THREE.Mesh(postGeo, darkMetal);
    post.position.y = -(R + 0.4) - 0.28;
    drumGroup.add(post);
    // base amb la placa del logo de FEDAC
    const BASE_W = 3.4;
    const BASE_H = 1.15;
    const BASE_D = 2.0;
    const BASE_TOP = -(R + 0.4) - 0.55;
    const baseGeo = new RoundedBoxGeometry(BASE_W, BASE_H, BASE_D, 4, 0.12);
    const base = new THREE.Mesh(baseGeo, darkMetal);
    base.position.y = BASE_TOP - BASE_H / 2;
    drumGroup.add(base);
    const baseTrimGeo = new RoundedBoxGeometry(BASE_W + 0.1, 0.08, BASE_D + 0.1, 2, 0.04);
    const baseTrim = new THREE.Mesh(baseTrimGeo, gold);
    baseTrim.position.y = BASE_TOP;
    drumGroup.add(baseTrim);
    const baseFootGeo = new RoundedBoxGeometry(BASE_W + 0.1, 0.08, BASE_D + 0.1, 2, 0.04);
    const baseFoot = new THREE.Mesh(baseFootGeo, gold);
    baseFoot.position.y = BASE_TOP - BASE_H;
    drumGroup.add(baseFoot);

    const PLATE_W = 2.8;
    const PLATE_H = 0.96;
    const frameGeo = new RoundedBoxGeometry(PLATE_W + 0.1, PLATE_H + 0.08, 0.04, 2, 0.02);
    const frame = new THREE.Mesh(frameGeo, gold);
    frame.position.set(0, base.position.y, BASE_D / 2 + 0.01);
    drumGroup.add(frame);
    const plateGeo = new THREE.PlaneGeometry(PLATE_W, PLATE_H);
    const plateMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(0, base.position.y, BASE_D / 2 + 0.035);
    drumGroup.add(plate);
    disposables.push(forkGeo, postGeo, baseGeo, baseTrimGeo, baseFootGeo, frameGeo, plateGeo, plateMat);
    const FLOOR_Y = BASE_TOP - BASE_H - 0.04;

    let disposed = false;
    const logoImg = new Image();
    logoImg.onload = () => {
      if (disposed) return;
      const tex = makeLogoTexture(logoImg, PLATE_W / PLATE_H, maxAniso);
      disposables.push(tex);
      plateMat.map = tex;
      plateMat.needsUpdate = true;
    };
    logoImg.src = '/fedac_xarxa-color.jpg';

    // boca de sortida
    const mouthGeo = new THREE.CylinderGeometry(0.42, 0.36, 0.35, 32, 1, true);
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0xd8b04a, metalness: 1, roughness: 0.22, side: THREE.DoubleSide });
    const mouth = new THREE.Mesh(mouthGeo, mouthMat);
    mouth.position.y = R + 0.05;
    drumGroup.add(mouth);
    const mouthRimGeo = new THREE.TorusGeometry(0.43, 0.05, 12, 48);
    const mouthRim = new THREE.Mesh(mouthRimGeo, gold);
    mouthRim.rotation.x = Math.PI / 2;
    mouthRim.position.y = R + 0.22;
    drumGroup.add(mouthRim);
    disposables.push(mouthGeo, mouthMat, mouthRimGeo);

    // ombra falsa
    const shadowTex = makeRadialTexture([
      [0, 'rgba(0,0,0,0.65)'],
      [0.6, 'rgba(0,0,0,0.25)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    const shadowGeo = new THREE.PlaneGeometry(7, 3.2);
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = FLOOR_Y + 0.01;
    drumGroup.add(shadow);
    disposables.push(shadowTex, shadowGeo, shadowMat);

    // ---------- Boles ----------
    const ballGeo = new THREE.SphereGeometry(1, 48, 32);
    disposables.push(ballGeo);
    const textures: THREE.Texture[] = [];
    const hiRes = new Map<number, THREE.Texture>();
    const hiResTexture = (n: number) => {
      let t = hiRes.get(n);
      if (!t) {
        t = makeBallTexture(n, maxAniso, 2048);
        hiRes.set(n, t);
        disposables.push(t);
      }
      return t;
    };
    const balls: Ball[] = [];
    for (let n = 1; n <= TOTAL_BALLS; n++) {
      const tex = makeBallTexture(n, maxAniso);
      textures[n] = tex;
      const mat = new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.25,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        envMapIntensity: 0.8,
      });
      const mesh = new THREE.Mesh(ballGeo, mat);
      mesh.scale.setScalar(BALL_R);
      mesh.renderOrder = 2;
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      drumGroup.add(mesh);
      balls[n] = { n, mesh, pos: new THREE.Vector3(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), inDrum: true };
      disposables.push(tex, mat);
    }

    const randomInside = (out: THREE.Vector3) => {
      do {
        out.set((Math.random() * 2 - 1) * INNER, -Math.random() * INNER, (Math.random() * 2 - 1) * INNER);
      } while (out.length() > INNER - 0.05);
      return out;
    };
    for (let n = 1; n <= TOTAL_BALLS; n++) randomInside(balls[n].pos);

    // ---------- Bola destacada (l'última que ha sortit) ----------
    const heroMat = new THREE.MeshPhysicalMaterial({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9 });
    const hero = new THREE.Mesh(ballGeo, heroMat);
    hero.visible = false;
    scene.add(hero);
    disposables.push(heroMat);
    const glowTex = makeRadialTexture([
      [0, 'rgba(255,255,255,0.9)'],
      [0.25, 'rgba(255,230,160,0.45)'],
      [1, 'rgba(255,200,80,0)'],
    ]);
    const heroGlowMat = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
    const heroGlow = new THREE.Sprite(heroGlowMat);
    scene.add(heroGlow);
    disposables.push(glowTex, heroGlowMat);
    let heroNumber: number | null = null;
    let heroScaleMul = 1; // per fer-la desaparèixer

    // ---------- Efectes de revelació ----------
    const raysTex = makeRaysTexture();
    const raysGeo = new THREE.PlaneGeometry(9, 9);
    const raysMat = new THREE.MeshBasicMaterial({
      map: raysTex,
      color: 0xffd36b,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const rays = new THREE.Mesh(raysGeo, raysMat);
    const rays2 = new THREE.Mesh(raysGeo, raysMat.clone());
    (rays2.material as THREE.MeshBasicMaterial).color.set(0x7fc8ff);
    rays2.scale.setScalar(0.75);
    scene.add(rays, rays2);
    const revealGlowMat = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 });
    const revealGlow = new THREE.Sprite(revealGlowMat);
    scene.add(revealGlow);
    disposables.push(raysTex, raysGeo, raysMat, rays2.material as THREE.Material, revealGlowMat);

    // confeti
    const CONFETTI = 260;
    const confGeo = new THREE.PlaneGeometry(0.16, 0.08);
    const confMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 1 });
    const confetti = new THREE.InstancedMesh(confGeo, confMat, CONFETTI);
    confetti.frustumCulled = false;
    confetti.visible = false;
    const confPal = ['#ffd166', '#ef476f', '#06d6a0', '#118ab2', '#ffffff', '#70ae2e', '#0070bc', '#ff9f1c'].map((c) => new THREE.Color(c));
    for (let i = 0; i < CONFETTI; i++) confetti.setColorAt(i, confPal[i % confPal.length]);
    scene.add(confetti);
    disposables.push(confGeo, confMat, confetti);
    const confPos = Array.from({ length: CONFETTI }, () => new THREE.Vector3());
    const confVel = Array.from({ length: CONFETTI }, () => new THREE.Vector3());
    const confRot = Array.from({ length: CONFETTI }, () => new THREE.Euler());
    const confRotV = Array.from({ length: CONFETTI }, () => new THREE.Vector3());
    let confAge = -1;
    const dummy = new THREE.Object3D();

    const burstConfetti = (origin: THREE.Vector3) => {
      for (let i = 0; i < CONFETTI; i++) {
        confPos[i].copy(origin);
        const dir = new THREE.Vector3().randomDirection();
        dir.y = Math.abs(dir.y) * 0.9 + 0.3;
        confVel[i].copy(dir.normalize().multiplyScalar(4 + Math.random() * 7));
        confRot[i].set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        confRotV[i].set((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
      }
      confAge = 0;
      confetti.visible = true;
      confMat.opacity = 1;
    };

    // ---------- Layout responsive ----------
    const showPos = new THREE.Vector3();
    const revealPos = new THREE.Vector3();
    let showScale = 1.2;
    let revealScale = 1.45;
    const lookTarget = new THREE.Vector3();

    const layout = (w: number, h: number) => {
      const aspect = w / Math.max(1, h);
      camera.aspect = aspect;
      let needW: number, needH: number;
      if (aspect >= 1.15) {
        drumGroup.position.set(-2.8, 0.2, 0);
        showPos.set(3.1, 0.6, 0);
        revealPos.set(0, 0.6, 3.4);
        showScale = 1.3;
        revealScale = 1.3;
        lookTarget.set(0, -0.6, 0);
        needW = 13;
        needH = 8.8;
      } else {
        drumGroup.position.set(0, -1.6, 0);
        showPos.set(0, 2.9, 0);
        revealPos.set(0, 0.9, 3.4);
        showScale = 1.1;
        revealScale = 1.2;
        lookTarget.set(0, -0.6, 0);
        needW = 6.8;
        needH = 12.2;
      }
      const dist = Math.max(needH / (2 * tanHalf), needW / (2 * tanHalf * aspect));
      camera.position.set(0, lookTarget.y + 1.6, dist);
      camera.lookAt(lookTarget);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const resize = () => layout(container.clientWidth, container.clientHeight);
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // ---------- Estat i sincronització ----------
    let processed: number[] | null = null;
    const queue: number[] = [];
    let revealedCount = 0;
    let busy = false;
    type Anim = {
      n: number;
      ball: Ball;
      t: number;
      p0: THREE.Vector3;
      exitWorld: THREE.Vector3;
      ctrl: THREE.Vector3;
      q0: THREE.Quaternion;
      revealed: boolean;
      extracted: boolean;
    };
    let anim: Anim | null = null;

    const setBusy = (b: boolean) => {
      if (b !== busy) {
        busy = b;
        cbRef.current.onBusyChange?.(b);
      }
    };
    const setRevealed = (c: number) => {
      revealedCount = c;
      cbRef.current.onRevealedCountChange?.(c);
    };

    const showHero = (n: number | null) => {
      heroNumber = n;
      heroScaleMul = 1;
      if (n == null) {
        hero.visible = false;
        heroGlow.visible = false;
        return;
      }
      heroMat.map = hiResTexture(n);
      heroMat.needsUpdate = true;
      hero.visible = true;
      heroGlow.visible = true;
    };

    const returnBallToDrum = (b: Ball) => {
      drumGroup.attach(b.mesh);
      b.mesh.scale.setScalar(BALL_R);
      randomInside(b.pos);
      b.pos.y = Math.abs(b.pos.y) * 0.3; // que caigui des de dalt
      b.vel.set(0, 0, 0);
      b.inDrum = true;
      b.mesh.visible = true;
    };

    const hardSync = (d: number[]) => {
      if (anim) {
        if (anim.extracted) drumGroup.attach(anim.ball.mesh);
        anim.ball.mesh.scale.setScalar(BALL_R);
        (anim.ball.mesh.material as THREE.MeshPhysicalMaterial).map = textures[anim.n];
        anim = null;
      }
      queue.length = 0;
      rays.visible = rays2.visible = revealGlow.visible = false;
      revealLight.intensity = 0;
      const set = new Set(d);
      for (let n = 1; n <= TOTAL_BALLS; n++) {
        const b = balls[n];
        if (set.has(n)) {
          if (b.mesh.parent !== drumGroup) drumGroup.attach(b.mesh);
          b.inDrum = false;
          b.mesh.visible = false;
        } else if (!b.inDrum || !b.mesh.visible) {
          returnBallToDrum(b);
        }
      }
      processed = d.slice();
      showHero(d.length ? d[d.length - 1] : null);
      setRevealed(d.length);
      setBusy(false);
    };

    const sync = (d: number[]) => {
      if (processed === null) return hardSync(d);
      const prev = processed;
      if (d.length === prev.length && d.every((v, i) => v === prev[i])) return;
      const isExtension = d.length > prev.length && prev.every((v, i) => d[i] === v);
      if (isExtension && d.length - prev.length <= 3) {
        queue.push(...d.slice(prev.length));
        processed = d.slice();
        setBusy(true);
      } else {
        hardSync(d);
      }
    };
    let partyUntil = -1;
    const party = () => {
      partyUntil = time + 5;
      burstConfetti(new THREE.Vector3(0, R + 0.5, 0).add(drumGroup.position));
    };
    apiRef.current = { sync, party };

    const startAnim = (n: number) => {
      const ball = balls[n];
      if (!ball.mesh.visible || !ball.inDrum) {
        // no hauria de passar, però per si de cas: posa-la al bombo
        returnBallToDrum(ball);
      }
      anim = {
        n,
        ball,
        t: 0,
        p0: new THREE.Vector3(),
        exitWorld: new THREE.Vector3(),
        ctrl: new THREE.Vector3(),
        q0: new THREE.Quaternion(),
        revealed: false,
        extracted: false,
      };
      setBusy(true);
    };

    // ---------- Física del bombo ----------
    const tmpN = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    const tmpW = new THREE.Vector3();
    const tmpD = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpAxis = new THREE.Vector3();
    let drumSpin = BASE_SPIN;

    const physicsStep = (dt: number, stirring: boolean) => {
      const active: Ball[] = [];
      for (let n = 1; n <= TOTAL_BALLS; n++) if (balls[n].inDrum) active.push(balls[n]);
      for (const b of active) {
        b.vel.y += GRAVITY * dt;
        if (stirring) {
          // bufades d'aire des de baix
          if (b.pos.y < -R * 0.35) b.vel.y += (18 + Math.random() * 40) * dt;
          b.vel.x += (Math.random() - 0.5) * 30 * dt;
          b.vel.z += (Math.random() - 0.5) * 30 * dt;
        }
        b.vel.multiplyScalar(0.999);
        b.pos.addScaledVector(b.vel, dt);
        const len = b.pos.length();
        if (len > INNER) {
          tmpN.copy(b.pos).divideScalar(len);
          b.pos.copy(tmpN).multiplyScalar(INNER);
          const vn = b.vel.dot(tmpN);
          if (vn > 0) b.vel.addScaledVector(tmpN, -(1 + 0.5) * vn);
          // fricció amb la paret que gira (eix z)
          tmpW.set(-drumSpin * b.pos.y, drumSpin * b.pos.x, 0);
          tmpW.addScaledVector(tmpN, -tmpW.dot(tmpN));
          tmpV.copy(b.vel).addScaledVector(tmpN, -b.vel.dot(tmpN));
          tmpV.sub(tmpW);
          b.vel.addScaledVector(tmpV, -0.06);
          // rodolar
          tmpV.copy(b.vel).sub(tmpW);
          b.spin.crossVectors(tmpN, tmpV).multiplyScalar(-1 / BALL_R);
        }
      }
      // col·lisions entre boles
      const minD = BALL_R * 2;
      for (let i = 0; i < active.length; i++) {
        const a = active[i];
        for (let j = i + 1; j < active.length; j++) {
          const b = active[j];
          tmpD.subVectors(b.pos, a.pos);
          const d2 = tmpD.lengthSq();
          if (d2 < minD * minD && d2 > 1e-8) {
            const d = Math.sqrt(d2);
            tmpD.divideScalar(d);
            const push = (minD - d) / 2;
            a.pos.addScaledVector(tmpD, -push);
            b.pos.addScaledVector(tmpD, push);
            const rel = tmpV.subVectors(b.vel, a.vel).dot(tmpD);
            if (rel < 0) {
              const imp = -(1 + 0.85) * rel * 0.5;
              a.vel.addScaledVector(tmpD, -imp);
              b.vel.addScaledVector(tmpD, imp);
            }
          }
        }
      }
    };

    const updateBallMeshes = (dt: number) => {
      for (let n = 1; n <= TOTAL_BALLS; n++) {
        const b = balls[n];
        if (!b.inDrum) continue;
        b.mesh.position.copy(b.pos);
        const w = b.spin.length();
        if (w > 1e-4) {
          tmpAxis.copy(b.spin).divideScalar(w);
          tmpQ.setFromAxisAngle(tmpAxis, w * dt);
          b.mesh.quaternion.premultiply(tmpQ);
          b.spin.multiplyScalar(0.98);
        }
      }
    };

    // ---------- Bucle d'animació ----------
    const timer = new THREE.Timer();
    let time = 0;
    let raf = 0;
    const faceObj = new THREE.Object3D();
    const faceQ = new THREE.Quaternion();
    const spinQ = new THREE.Quaternion();
    const spinE = new THREE.Euler();
    const camDir = new THREE.Vector3();

    const faceCamera = (pos: THREE.Vector3, out: THREE.Quaternion) => {
      faceObj.position.copy(pos);
      faceObj.lookAt(camera.position);
      out.copy(faceObj.quaternion);
      return out;
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      timer.update();
      const dt = Math.min(timer.getDelta(), 1 / 30);
      time += dt;

      if (!anim && queue.length) startAnim(queue.shift()!);

      // velocitat del bombo
      let targetSpin = BASE_SPIN;
      let stirring = false;
      if (anim && anim.t < T_EXIT) {
        targetSpin = STIR_SPIN;
        stirring = true;
      }
      if (time < partyUntil) {
        targetSpin = STIR_SPIN * 1.4;
        stirring = true;
      }
      drumSpin += (targetSpin - drumSpin) * Math.min(1, dt * 2.5);
      cage.rotation.z += drumSpin * dt;
      axle.rotation.y += drumSpin * dt;

      const sub = 3;
      for (let s = 0; s < sub; s++) physicsStep(dt / sub, stirring);
      updateBallMeshes(dt);

      // --- animació de la bola nova ---
      if (anim) {
        const a = anim;
        a.t += dt;
        const m = a.ball.mesh;

        if (a.t >= T_STIR && !a.extracted) {
          a.extracted = true;
          a.ball.inDrum = false;
          scene.attach(m);
          a.p0.copy(m.position);
          a.exitWorld.set(0, R + 0.35, 0).add(drumGroup.position);
          a.ctrl.copy(a.exitWorld).lerp(revealPos, 0.5).add(new THREE.Vector3(0, 1.0, -0.5));
          a.q0.copy(m.quaternion);
          (m.material as THREE.MeshPhysicalMaterial).map = hiResTexture(a.n);
        }

        if (a.extracted) {
          if (a.t < T_EXIT) {
            // puja cap a la boca del bombo
            const k = easeInOut(clamp01((a.t - T_STIR) / (T_EXIT - T_STIR)));
            m.position.lerpVectors(a.p0, a.exitWorld, k);
            m.scale.setScalar(BALL_R * (1 + 0.3 * k));
            m.rotateX(dt * 8);
          } else if (a.t < T_REVEAL) {
            // vola en corba cap a la càmera
            const k = easeInOut(clamp01((a.t - T_EXIT) / (T_REVEAL - T_EXIT)));
            const u = 1 - k;
            m.position.set(
              u * u * a.exitWorld.x + 2 * u * k * a.ctrl.x + k * k * revealPos.x,
              u * u * a.exitWorld.y + 2 * u * k * a.ctrl.y + k * k * revealPos.y,
              u * u * a.exitWorld.z + 2 * u * k * a.ctrl.z + k * k * revealPos.z
            );
            m.scale.setScalar(THREE.MathUtils.lerp(BALL_R * 1.3, revealScale, easeOut(k)));
            spinE.set(time * 9, time * 13, time * 3);
            spinQ.setFromEuler(spinE);
            faceCamera(m.position, faceQ);
            m.quaternion.slerpQuaternions(spinQ, faceQ, Math.pow(k, 3));
          } else if (a.t < T_HOLD) {
            if (!a.revealed) {
              a.revealed = true;
              burstConfetti(revealPos);
              setRevealed(revealedCount + 1);
              cbRef.current.onReveal?.(a.n);
            }
            const k = clamp01((a.t - T_REVEAL) / 0.6);
            m.position.copy(revealPos);
            m.position.y += Math.sin((a.t - T_REVEAL) * 3) * 0.06;
            m.scale.setScalar(revealScale * (0.9 + 0.1 * easeOutBack(k)) * (1 + 0.04 * Math.sin((a.t - T_REVEAL) * 6)));
            faceCamera(m.position, m.quaternion);
            m.rotateY(Math.sin((a.t - T_REVEAL) * 2.2) * 0.22 * k);
          } else {
            // es col·loca al lloc de "bola actual"
            const k = easeInOut(clamp01((a.t - T_HOLD) / (T_END - T_HOLD)));
            m.position.lerpVectors(revealPos, showPos, k);
            m.position.y += Math.sin(k * Math.PI) * 0.8;
            m.scale.setScalar(THREE.MathUtils.lerp(revealScale, showScale, k));
            faceCamera(m.position, m.quaternion);
            m.rotateY((1 - k) * Math.sin((a.t - T_REVEAL) * 2.2) * 0.22);
          }

          // l'anterior bola destacada marxa
          if (heroNumber != null && heroNumber !== a.n && a.t > T_EXIT) {
            heroScaleMul = Math.max(0, heroScaleMul - dt * 2.5);
          }

          // efectes al voltant de la revelació
          const fxIn = clamp01((a.t - (T_REVEAL - 0.3)) / 0.4);
          const fxOut = 1 - clamp01((a.t - T_HOLD) / 0.6);
          const fx = Math.min(fxIn, fxOut);
          rays.visible = rays2.visible = revealGlow.visible = fx > 0;
          if (fx > 0) {
            camDir.subVectors(camera.position, revealPos).normalize();
            rays.position.copy(revealPos).addScaledVector(camDir, -1.2);
            rays2.position.copy(rays.position).addScaledVector(camDir, 0.01);
            rays.lookAt(camera.position);
            rays2.lookAt(camera.position);
            rays.rotateZ(time * 0.5);
            rays2.rotateZ(-time * 0.8);
            const pulse = 1 + 0.06 * Math.sin(time * 5);
            rays.scale.setScalar((0.6 + 0.4 * easeOutBack(fxIn)) * pulse);
            raysMat.opacity = 0.75 * fx;
            (rays2.material as THREE.MeshBasicMaterial).opacity = 0.55 * fx;
            revealGlow.position.copy(revealPos).addScaledVector(camDir, -0.6);
            revealGlow.scale.setScalar(6 * pulse);
            revealGlowMat.opacity = 0.8 * fx;
            revealLight.position.copy(revealPos).addScaledVector(camDir, 2.5);
            revealLight.intensity = 12 * fx;
          } else {
            revealLight.intensity = 0;
          }

          if (a.t >= T_END) {
            m.visible = false;
            drumGroup.attach(m);
            m.scale.setScalar(BALL_R);
            (m.material as THREE.MeshPhysicalMaterial).map = textures[a.n];
            showHero(a.n);
            anim = null;
            if (!queue.length) setBusy(false);
          }
        }
      }

      // bola destacada en repòs
      if (hero.visible) {
        const s = showScale * heroScaleMul;
        hero.visible = s > 0.001;
        hero.position.copy(showPos);
        hero.position.y += Math.sin(time * 1.6) * 0.08 - (1 - heroScaleMul) * 1.5;
        hero.scale.setScalar(s);
        faceCamera(hero.position, hero.quaternion);
        hero.rotateY(Math.sin(time * 0.9) * 0.3);
        hero.rotateX(Math.sin(time * 0.7) * 0.08);
        heroGlow.visible = hero.visible;
        camDir.subVectors(camera.position, hero.position).normalize();
        heroGlow.position.copy(hero.position).addScaledVector(camDir, -0.8);
        heroGlow.scale.setScalar(s * 3.6 * (1 + 0.05 * Math.sin(time * 2)));
      }

      // confeti
      if (confAge >= 0) {
        confAge += dt;
        for (let i = 0; i < CONFETTI; i++) {
          confVel[i].y += -7 * dt;
          confVel[i].multiplyScalar(0.985);
          confPos[i].addScaledVector(confVel[i], dt);
          confRot[i].x += confRotV[i].x * dt;
          confRot[i].y += confRotV[i].y * dt;
          confRot[i].z += confRotV[i].z * dt;
          dummy.position.copy(confPos[i]);
          dummy.rotation.copy(confRot[i]);
          dummy.updateMatrix();
          confetti.setMatrixAt(i, dummy.matrix);
        }
        confetti.instanceMatrix.needsUpdate = true;
        confMat.opacity = 1 - clamp01((confAge - 2) / 1.2);
        if (confAge > 3.3) {
          confAge = -1;
          confetti.visible = false;
        }
      }

      stars.rotation.z = time * 0.01;
      starMat.opacity = 0.75 + 0.25 * Math.sin(time * 1.3);

      renderer.render(scene, camera);
    };

    sync(drawnRef.current);
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      timer.dispose();
      ro.disconnect();
      apiRef.current = null;
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  useEffect(() => {
    apiRef.current?.sync(drawn);
  }, [drawn]);

  useEffect(() => {
    if (party > 0) apiRef.current?.party();
  }, [party]);

  return <div ref={containerRef} className={className} />;
}
