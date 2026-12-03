import * as THREE from 'three';
import { createBrasaElf } from './brasaElf';

const canvas = document.querySelector('canvas')!;
const fallback = document.querySelector('#fallback') as HTMLElement;
try {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4dc, 0x325453, 2.5));
  const key = new THREE.DirectionalLight(0xffe3b6, 3);
  key.position.set(2, 4, 5); scene.add(key);
  const fill = new THREE.DirectionalLight(0x8ddace, 1.7);
  fill.position.set(-3, 2, 2); scene.add(fill);
  const elf = createBrasaElf(); scene.add(elf.root);
  const camera = new THREE.PerspectiveCamera(33, 1, .1, 30);
  function resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    camera.aspect = w / h;
    const height = elf.size.y * 1.12;
    const width = elf.size.x * 1.10 / camera.aspect;
    camera.position.set(0, .05, Math.max(height, width) / (2 * Math.tan(33 * Math.PI / 360)));
    camera.lookAt(0, .02, 0); camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  addEventListener('resize', resize); resize();
  let state = { speaking: false, listening: false, thinking: false, beat: 0, active: true };
  let frame = 0, previous = 0, elapsed = 0;
  (window as any).brasaPose = (value: typeof state) => { state = { ...state, ...value }; };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function render(now: number) {
    requestAnimationFrame(render);
    if (document.hidden || !state.active) { previous = now; return; }
    if (now - previous < 33) return;
    elapsed += Math.min((now - previous) / 1000, .05); previous = now;
    const mouthOpen = state.speaking ? .35 + .5 * Math.abs(Math.sin(elapsed * 15 + state.beat)) : 0;
    elf.update({ time: reduced.matches ? 0 : elapsed, mouthOpen, listening: state.listening,
      thinking: state.thinking, nod: state.speaking ? Math.sin(elapsed * 3) : 0, greeting: 0 });
    renderer.render(scene, camera);
    canvas.dataset.ready = 'true'; canvas.dataset.frame = String(++frame);
    canvas.dataset.mouth = String(mouthOpen);
    fallback.hidden = true;
  }
  requestAnimationFrame(render);
} catch { fallback.textContent = 'Brasa'; }
