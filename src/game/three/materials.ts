import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    window.innerWidth < 1024
  );
}

export function createOptimizedRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean
): THREE.WebGLRenderer {
  const isMobile = isMobileViewport();
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isMobile,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(
    isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75)
  );
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  container.innerHTML = '';
  container.appendChild(renderer.domElement);
  return renderer;
}

export function applyStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene
): THREE.Texture {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();
  return envTex;
}

export function afterDraw(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  registerHandle: (id: number) => void
): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.fenceSync !== 'function') {
    registerHandle(window.setTimeout(cb, 80));
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
    if (state === gl.UNSIGNALED) {
      registerHandle(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      registerHandle(window.setTimeout(cb, 80));
    }
  };
  registerHandle(window.setTimeout(poll, 5));
}

export function createGroundTexture(
  baseColor: string,
  grainColor: string,
  gridLineColor: string,
  anisotropy: number,
  repeat = 24
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle surface grain
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = grainColor;
    ctx.globalAlpha = 0.08 + Math.random() * 0.1;
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 1 + Math.random() * 3;
    ctx.fillRect(x, y, s, s);
  }
  ctx.globalAlpha = 1;

  // Subtle tactical grid markings
  ctx.strokeStyle = gridLineColor;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.16;
  ctx.strokeRect(1, 1, 254, 254);
  ctx.globalAlpha = 0.08;
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createCorrugatedTexture(
  baseHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  for (let x = 0; x < 128; x += 8) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, 0, 3, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(x + 3, 0, 2, 128);
  }
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 122, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createHazardStripeTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#111827';
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i + 144, 128);
    ctx.lineTo(i + 128, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.75)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.35)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createVillageSoilTexture(
  anisotropy: number,
  repeat = 28
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#537b36';
  ctx.fillRect(0, 0, 256, 256);

  // Tropical grass & warm Indonesian laterite earth mottling
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#658c3f' : i % 3 === 1 ? '#456a2c' : '#73613e';
    ctx.globalAlpha = 0.16 + (i % 5) * 0.04;
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const r = 4 + (i % 7) * 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createAsphaltRoadTexture(
  anisotropy: number,
  repeatX = 1,
  repeatY = 14
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#333842';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle asphalt aggregate & tire wear
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#272b33' : '#474e5c';
    ctx.globalAlpha = 0.14;
    ctx.fillRect((i * 59) % 256, (i * 113) % 256, 2, 2);
  }
  ctx.globalAlpha = 0.9;

  // White edge lines
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(10, 0, 6, 256);
  ctx.fillRect(240, 0, 6, 256);

  // Dashed yellow Indonesian center divider
  ctx.fillStyle = '#facc15';
  ctx.fillRect(124, 18, 8, 86);
  ctx.fillRect(124, 146, 8, 86);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createDirtRoadTexture(
  anisotropy: number,
  repeatX = 1,
  repeatY = 12
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#926c44';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle compacted tire ruts
  ctx.fillStyle = '#785432';
  ctx.globalAlpha = 0.35;
  ctx.fillRect(46, 0, 34, 256);
  ctx.fillRect(176, 0, 34, 256);

  // Pebbles & tropical earth speckles
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#a88156' : '#5e4226';
    ctx.globalAlpha = 0.18;
    ctx.fillRect((i * 67) % 256, (i * 101) % 256, 3, 3);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createGentengRoofTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#a84323';
  ctx.fillRect(0, 0, 256, 256);

  const rowH = 24;
  const colW = 32;
  for (let r = 0; r < 12; r++) {
    const y = r * rowH;
    ctx.fillStyle = r % 2 === 0 ? '#b94d29' : '#96391d';
    ctx.fillRect(0, y, 256, rowH - 2);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y + rowH - 3, 256, 3);
    for (let c = 0; c < 8; c++) {
      const x = c * colW + (r % 2) * (colW / 2);
      ctx.fillStyle = 'rgba(255,210,170,0.12)';
      ctx.fillRect(x, y + 2, 4, rowH - 5);
      ctx.fillStyle = 'rgba(30,10,5,0.2)';
      ctx.fillRect(x + colW - 3, y, 3, rowH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createRicePaddyTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Irrigated dark mud & water reflection base
  ctx.fillStyle = '#2d4c2b';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle sky water glint bands
  ctx.fillStyle = '#4e7b57';
  ctx.globalAlpha = 0.3;
  for (let y = 0; y < 256; y += 16) {
    ctx.fillRect(0, y, 256, 6);
  }
  ctx.globalAlpha = 1;

  // Lush Indonesian green rice sprout rows
  for (let y = 4; y < 256; y += 14) {
    for (let x = 4; x < 256; x += 14) {
      ctx.fillStyle = (x + y) % 28 === 0 ? '#65a30d' : '#4d7c0f';
      ctx.fillRect(x, y, 7, 7);
      ctx.fillStyle = '#84cc16';
      ctx.fillRect(x + 2, y + 1, 3, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createRiverWaterTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1d788c';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#0e7490';
    ctx.globalAlpha = 0.22;
    const x = (i * 47) % 240;
    const y = (i * 83) % 240;
    ctx.fillRect(x, y, 14 + (i % 12), 42 + (i % 30));
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 16);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createBambooWoodTexture(
  baseHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  for (let y = 0; y < 128; y += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, y + 14, 128, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, y, 128, 2);
  }
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = 'rgba(40,20,5,0.12)';
    ctx.fillRect((i * 37) % 128, (i * 53) % 128, 12, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createUrbanPavementTexture(
  anisotropy: number,
  repeat = 26
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#525866';
  ctx.fillRect(0, 0, 256, 256);

  // Paving block & concrete grid
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = ((x + y) / 32) % 2 === 0 ? '#5b6270' : '#4a505c';
      ctx.fillRect(x + 2, y + 2, 28, 28);
    }
  }
  // Subtle grime & aggregate speckles
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3a404a' : '#707888';
    ctx.globalAlpha = 0.14;
    ctx.fillRect((i * 71) % 256, (i * 119) % 256, 2, 2);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createOfficeGlassFacadeTexture(
  frameHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = frameHex;
  ctx.fillRect(0, 0, 256, 256);

  const cols = 4;
  const rows = 6;
  const cellW = 256 / cols;
  const cellH = 256 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const gx = c * cellW + 6;
      const gy = r * cellH + 5;
      const gw = cellW - 12;
      const gh = cellH - 10;

      const grad = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
      grad.addColorStop(0, '#7dd3fc');
      grad.addColorStop(0.45, '#0284c7');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(gx, gy, gw, gh);

      // Warm lit office rooms scattered inside
      if ((r * 3 + c * 5) % 4 === 0) {
        ctx.fillStyle = 'rgba(254, 240, 138, 0.36)';
        ctx.fillRect(gx + 3, gy + 3, gw - 6, gh - 6);
      }

      // Mullion divider
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(gx + 2, gy + 2, 3, gh - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createRukoFacadeTexture(
  wallHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 256);

  // Upper floor (2nd & 3rd story Indonesian Ruko windows)
  for (let row = 0; row < 2; row++) {
    const y = 16 + row * 72;
    for (let col = 0; col < 3; col++) {
      const x = 18 + col * 78;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x, y, 56, 48);
      ctx.fillStyle = '#38bdf8';
      ctx.globalAlpha = 0.55;
      ctx.fillRect(x + 4, y + 4, 22, 40);
      ctx.fillRect(x + 30, y + 4, 22, 40);
      ctx.globalAlpha = 1;
    }
    // Concrete ledge
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, y + 54, 256, 6);
  }

  // Ground floor roll-up shop shutters (Pintu Rolling Door Ruko)
  for (let col = 0; col < 3; col++) {
    const x = 14 + col * 80;
    ctx.fillStyle = '#475569';
    ctx.fillRect(x, 166, 66, 86);
    for (let sy = 172; sy < 250; sy += 8) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x + 2, sy, 62, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createParkingLotTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d333d';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle asphalt wear
  for (let i = 0; i < 450; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#242933' : '#3d4452';
    ctx.globalAlpha = 0.16;
    ctx.fillRect((i * 61) % 256, (i * 97) % 256, 2, 2);
  }
  ctx.globalAlpha = 0.92;

  // White parking bay lines (top & bottom rows with center driving aisle)
  ctx.fillStyle = '#f8fafc';
  for (let x = 0; x <= 256; x += 64) {
    ctx.fillRect(x - 3, 6, 6, 78);
    ctx.fillRect(x - 3, 172, 6, 78);
  }
  // Yellow wheel-stop curb bars
  ctx.fillStyle = '#facc15';
  for (let x = 14; x < 256; x += 64) {
    ctx.fillRect(x, 16, 36, 5);
    ctx.fillRect(x, 235, 36, 5);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createIndonesianBillboardTexture(
  headline: string,
  subline: string,
  bgHex: string,
  accentHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 256);

  // Top & bottom Indonesian accent bands
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 26);
  ctx.fillRect(0, 230, 512, 26);

  // Subtle decorative stripe
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(16, 40, 480, 176);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(headline, 256, 108, 460);

  ctx.fillStyle = accentHex === '#facc15' ? '#fef08a' : '#e2e8f0';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(subline, 256, 162, 450);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createMountainTerrainTexture(
  anisotropy: number,
  repeat = 28
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3b572f';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 650; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    const w = 3 + (i % 6);
    ctx.fillStyle = i % 3 === 0 ? '#2e4724' : i % 3 === 1 ? '#4a6b39' : '#4b473d';
    ctx.globalAlpha = i % 5 === 0 ? 0.25 : 0.18;
    ctx.fillRect(x, y, w, w);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createMountainRoadTexture(
  anisotropy: number,
  repeatY = 8
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#374151';
  ctx.fillRect(0, 0, 256, 256);

  // Gravel shoulder edges
  ctx.fillStyle = '#57534e';
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);

  // Subtle asphalt grain
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1f2937' : '#4b5563';
    ctx.globalAlpha = 0.22;
    ctx.fillRect((i * 43) % 220 + 18, (i * 79) % 256, 2, 2);
  }
  ctx.globalAlpha = 0.92;

  // Crisp mountain edge lines (white) + yellow center dashed line
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(20, 0, 4, 256);
  ctx.fillRect(232, 0, 4, 256);

  ctx.fillStyle = '#facc15';
  for (let y = 10; y < 256; y += 52) {
    ctx.fillRect(124, y, 8, 28);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createRockyTrailTexture(
  anisotropy: number,
  repeatY = 6
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6b553b';
  ctx.fillRect(0, 0, 256, 256);

  // Muddy tire ruts
  ctx.fillStyle = '#52402b';
  ctx.fillRect(46, 0, 38, 256);
  ctx.fillRect(172, 0, 38, 256);

  // Mountain gravel & river pebbles
  for (let i = 0; i < 420; i++) {
    const x = (i * 61) % 256;
    const y = (i * 89) % 256;
    const r = 2 + (i % 5);
    ctx.fillStyle = i % 3 === 0 ? '#9ca3af' : i % 3 === 1 ? '#78716c' : '#57534e';
    ctx.globalAlpha = 0.48;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createTeaPlantationTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3f6212';
  ctx.fillRect(0, 0, 256, 256);

  // Contoured terrace rows of lush tea & mountain greens
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = '#15803d';
    ctx.fillRect(0, y + 4, 256, 18);
    ctx.fillStyle = '#4d7c0f';
    ctx.fillRect(0, y + 22, 256, 6);
    ctx.fillStyle = '#57442d';
    ctx.fillRect(0, y + 28, 256, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createVolumetricMistTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 256);
  const drawLobe = (cx: number, cy: number, r: number, alpha: number) => {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    grad.addColorStop(0, `rgba(235, 246, 255, ${alpha})`);
    grad.addColorStop(0.55, `rgba(220, 236, 248, ${alpha * 0.45})`);
    grad.addColorStop(1, 'rgba(220, 236, 248, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  };
  drawLobe(128, 128, 118, 0.42);
  drawLobe(88, 116, 72, 0.25);
  drawLobe(164, 138, 76, 0.24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPortConcreteTexture(
  anisotropy: number,
  repeat = 26
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#474f5c';
  ctx.fillRect(0, 0, 256, 256);

  // Heavy-duty harbor concrete slab joints
  ctx.strokeStyle = '#2d333d';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  // Subtle slab tint variation, damp patches & truck tire wear
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      ctx.fillStyle = ((x + y) / 64) % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(15,23,42,0.08)';
      ctx.fillRect(x + 2, y + 2, 60, 60);
    }
  }
  for (let i = 0; i < 480; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#333a45' : '#646e7e';
    ctx.globalAlpha = 0.16;
    ctx.fillRect((i * 53) % 256, (i * 89) % 256, 2, 2);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createPortRoughnessMap(
  anisotropy: number,
  repeat = 26
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Base damp harbor concrete (~0.62 roughness)
  ctx.fillStyle = '#9e9e9e';
  ctx.fillRect(0, 0, 256, 256);

  // Glossy damp puddle patches (dark = low roughness = crisp light reflections)
  for (let i = 0; i < 14; i++) {
    const cx = (i * 79 + 34) % 256;
    const cy = (i * 113 + 42) % 256;
    const r = 22 + (i % 4) * 11;
    const g = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
    g.addColorStop(0, '#2a2a2a');
    g.addColorStop(0.65, '#4c4c4c');
    g.addColorStop(1, 'rgba(158,158,158,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createPortLoadingZoneTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3b4351';
  ctx.fillRect(0, 0, 512, 512);

  // Concrete slab lines
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Yellow safety perimeter border
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 476, 476);

  // Painted cargo loading bays (4 corner bays leaving center battle crossroad clear)
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 5;
  ctx.strokeRect(44, 44, 150, 120);
  ctx.strokeRect(318, 44, 150, 120);
  ctx.strokeRect(44, 348, 150, 120);
  ctx.strokeRect(318, 348, 150, 120);

  // Stencil labels
  ctx.fillStyle = 'rgba(250, 204, 21, 0.72)';
  ctx.font = '900 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AREA BONGKAR MUAT', 256, 256);
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('ZONA 01', 119, 104);
  ctx.fillText('ZONA 02', 393, 104);
  ctx.fillText('ZONA 03', 119, 408);
  ctx.fillText('ZONA 04', 393, 408);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createShippingContainerTexture(
  baseHex: string,
  lineLabel: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 128);

  // Corrugated steel vertical ribs
  for (let x = 10; x < 246; x += 10) {
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.fillRect(x, 8, 4, 112);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(x + 4, 8, 2, 112);
  }

  // Heavy top & bottom steel rail beams
  ctx.fillStyle = 'rgba(15,23,42,0.52)';
  ctx.fillRect(0, 0, 256, 10);
  ctx.fillRect(0, 118, 256, 10);
  ctx.fillRect(0, 0, 10, 128);
  ctx.fillRect(246, 0, 10, 128);

  // White shipping line stencil plaque
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fillRect(36, 40, 184, 42);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 20px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lineLabel, 128, 61, 172);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createWarehouseCladdingTexture(
  wallHex: string,
  trimHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 256);

  // Vertical ribbed metal warehouse sheets
  for (let x = 0; x < 256; x += 12) {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, 0, 4, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 4, 0, 2, 256);
  }

  // Lower concrete dado & safety stripe
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 180, 256, 76);
  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 170, 256, 12);

  // Roll-up cargo loading dock bay shutters
  for (const bx of [24, 146]) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bx, 104, 86, 152);
    ctx.fillStyle = '#475569';
    for (let sy = 112; sy < 250; sy += 12) {
      ctx.fillRect(bx + 4, sy, 78, 7);
    }
    // Warm amber dock lamp glow above shutter
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(bx + 28, 92, 30, 7);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createHarborWaterTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c233c';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 85; i++) {
    ctx.fillStyle = i % 5 === 0 ? '#d97706' : i % 2 === 0 ? '#1e4e79' : '#081b2e';
    ctx.globalAlpha = i % 5 === 0 ? 0.16 : 0.28;
    const x = (i * 53) % 240;
    const y = (i * 71) % 240;
    ctx.fillRect(x, y, 22 + (i % 16), 8 + (i % 10));
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 18);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createIndustrialLightPoolTexture(
  rgb = '251, 191, 36'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, `rgba(${rgb}, 0.42)`);
  grad.addColorStop(0.45, `rgba(${rgb}, 0.18)`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPanturaHighwayTexture(
  anisotropy: number,
  repeatX = 1,
  repeatY = 18
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d323b';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#232830' : '#404754';
    ctx.globalAlpha = 0.22;
    ctx.fillRect((i * 73) % 256, (i * 113) % 256, 2, 2);
  }
  ctx.globalAlpha = 1;

  // Paved shoulders & white edge lines
  ctx.fillStyle = '#3f4754';
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(14, 0, 6, 256);
  ctx.fillRect(236, 0, 6, 256);

  // Double yellow Pantura center divider line
  ctx.fillStyle = '#facc15';
  ctx.fillRect(122, 0, 5, 256);
  ctx.fillRect(129, 0, 5, 256);

  // Dashed lane lines
  ctx.fillStyle = '#e2e8f0';
  for (let y = 10; y < 256; y += 52) {
    ctx.fillRect(67, y, 4, 26);
    ctx.fillRect(185, y, 4, 26);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createTruckRestAreaTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#38404d';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2c333d' : '#4a5364';
    ctx.globalAlpha = 0.16;
    ctx.fillRect((i * 67) % 512, (i * 103) % 512, 3, 3);
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 484, 484);

  ctx.fillStyle = '#f8fafc';
  for (let x = 24; x <= 488; x += 92) {
    ctx.fillRect(x - 3, 18, 6, 136);
    ctx.fillRect(x - 3, 358, 6, 136);
  }

  ctx.fillStyle = 'rgba(250, 204, 21, 0.72)';
  ctx.font = '900 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AREA PARKIR TRUK PANTURA', 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createIndonesianRoadSignTexture(
  line1: string,
  line2: string,
  bgHex = '#047857',
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(line1, 256, 70, 462);

  ctx.fillStyle = bgHex === '#eab308' ? '#111827' : '#fef08a';
  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(line2, 256, 128, 462);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createIndustrialFactoryTexture(
  wallHex: string,
  stripeHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 10) {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, 0, 3, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 3, 0, 2, 256);
  }

  for (let x = 18; x < 240; x += 48) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x, 28, 36, 36);
    ctx.fillStyle = '#7dd3fc';
    ctx.globalAlpha = 0.65;
    ctx.fillRect(x + 3, 31, 30, 30);
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 128, 256, 16);
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 188, 256, 68);

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(88, 152, 80, 104);
  ctx.fillStyle = '#64748b';
  for (let y = 160; y < 252; y += 10) {
    ctx.fillRect(92, y, 72, 6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}
