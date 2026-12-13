// Le décor : rendu, caméra, éclairage, socle tournant et ambiance jour / cuisson.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createFloorFade, createTerrazzo } from './textures.js';

const DAY = new THREE.Color('#d5fed4');
const NIGHT = new THREE.Color('#07251c');

const FEET_Y = -17; // dessous des pieds du micro-ondes
const PODIUM_RADIUS = 372;
const PODIUM_HEIGHT = 34;

const lerp = THREE.MathUtils.lerp;

// Petit studio photo virtuel, utilisé uniquement pour les reflets.
function createEnvironment(renderer) {
  const room = new THREE.Scene();
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(20, 12, 20),
    new THREE.MeshBasicMaterial({ color: '#b4bfb5', side: THREE.BackSide }),
  );
  room.add(walls);

  const softbox = (width, height, position, intensity, color = '#ffffff') => {
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
    );
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  };
  softbox(9, 5, [-3, 5.8, 2], 7);
  softbox(3, 8, [-9.5, 1, 4], 5);
  softbox(2, 8, [9.5, 1, 2], 4, '#fff0dc');
  softbox(15, 4.5, [1, 1.6, 9.6], 1.9); // réflecteur de face : sans lui, l'inox paraît noir
  softbox(20, 20, [0, -5.9, 0], 0.5, '#e9dcc0');

  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  return texture;
}

function createPodium() {
  const terrazzo = createTerrazzo();
  const material = new THREE.MeshPhysicalMaterial({
    map: terrazzo, roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.25,
  });

  const bevel = 7;
  const profile = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 6; i++) {
    const angle = (i / 6) * (Math.PI / 2);
    profile.push(new THREE.Vector2(
      PODIUM_RADIUS - bevel + Math.sin(angle) * bevel,
      -bevel + Math.cos(angle) * bevel,
    ));
  }
  profile.push(new THREE.Vector2(PODIUM_RADIUS, -PODIUM_HEIGHT));
  // LatheGeometry attend un profil de bas en haut pour des normales sortantes.
  const geometry = new THREE.LatheGeometry(profile.reverse(), 128);

  // UV : à plat sur le dessus, enroulés sur la tranche.
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y > -bevel - 0.01) {
      uv.setXY(i, position.getX(i) / 760, position.getZ(i) / 760);
    } else {
      const radius = PODIUM_RADIUS + (-bevel - y);
      const scale = radius / PODIUM_RADIUS;
      uv.setXY(i, (position.getX(i) * scale) / 760, (position.getZ(i) * scale) / 760);
    }
  }

  const podium = new THREE.Mesh(geometry, material);
  podium.position.y = FEET_Y;
  podium.castShadow = podium.receiveShadow = true;
  return podium;
}

// getInsets() renvoie la place prise par l'interface en haut et en bas, en pixels.
export function createStudio(canvas, getInsets) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = DAY.clone();
  scene.environment = createEnvironment(renderer);

  const camera = new THREE.PerspectiveCamera(28, 1, 10, 8000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.target.set(-16, 92, 0);

  /* Lumières */
  const key = new THREE.DirectionalLight('#fff4e2', 2.6);
  key.position.set(-420, 820, 620);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.normalBias = 3;
  key.shadow.bias = -0.0008;
  Object.assign(key.shadow.camera, { left: -620, right: 620, top: 620, bottom: -620, near: 100, far: 2400 });

  const moon = new THREE.DirectionalLight('#7fd8c4', 0);
  moon.position.set(500, 420, -700);
  scene.add(key, moon);

  /* Sol fondu dans le décor */
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(1900, 96),
    new THREE.MeshStandardMaterial({
      color: DAY, roughness: 0.95, transparent: true, alphaMap: createFloorFade(),
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FEET_Y - PODIUM_HEIGHT;
  floor.receiveShadow = true;
  scene.add(floor);

  /* Tout ce qui tourne avec le socle */
  const turntable = new THREE.Group();
  turntable.add(createPodium());
  scene.add(turntable);

  /* Post-traitement : le halo n'apparaît vraiment que dans la pénombre */
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0, 0.6, 1);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // Distance nécessaire pour que le socle tienne dans l'espace libre, même en portrait.
  function fitDistance(freeRatio) {
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const forHeight = 300 / (Math.tan(halfFov) * freeRatio);
    const forWidth = 335 / (Math.tan(halfFov) * camera.aspect);
    return Math.max(forHeight, forWidth);
  }

  let fitted = 0;
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas.parentElement;
    if (!width || !height) return;
    const { top, bottom } = getInsets();
    camera.aspect = width / height;
    // Décale l'image pour centrer le sujet entre le titre et le clavier.
    camera.setViewOffset(width, height, 0, (bottom - top) / 2, width, height);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);

    const distance = fitDistance(Math.max(0.35, (height - top - bottom) / height));
    const offset = camera.position.clone().sub(controls.target);
    if (!fitted) offset.set(0.36, 0.28, 1).setLength(distance);
    else offset.multiplyScalar(distance / fitted); // garde le zoom choisi
    camera.position.copy(controls.target).add(offset);
    controls.minDistance = distance * 0.4;
    controls.maxDistance = distance * 1.7;
    fitted = distance;
  }
  window.addEventListener('resize', resize);
  resize();

  // 0 = studio éclairé, 1 = pénombre de cuisson.
  function setMood(mood) {
    scene.background.lerpColors(DAY, NIGHT, mood);
    floor.material.color.lerpColors(DAY, NIGHT, mood * 0.55);
    scene.environmentIntensity = lerp(0.62, 0.05, mood);
    key.intensity = lerp(2.6, 0.04, mood);
    moon.intensity = lerp(0, 0.5, mood);
    bloom.strength = lerp(0.04, 0.5, mood);
  }
  setMood(0);

  // Sur une machine modeste, on baisse la résolution plutôt que la fluidité.
  const pace = { frames: 0, since: 0 };
  function adaptResolution() {
    const now = performance.now();
    if (++pace.frames < 60) return;
    const average = (now - pace.since) / pace.frames;
    const ratio = renderer.getPixelRatio();
    // Au-delà de 200 ms, l'onglet était sans doute en arrière-plan : mesure ignorée.
    if (pace.since && average > 26 && average < 200 && ratio > 0.7) {
      renderer.setPixelRatio(ratio * 0.8);
      resize();
    }
    pace.frames = 0;
    pace.since = now;
  }

  function render() {
    controls.update();
    composer.render();
    adaptResolution();
  }

  async function prepare() {
    // Les shaders dépendent de la cible de rendu : sans cette ligne, ils seraient
    // compilés pour l'écran, puis une seconde fois pour le post-traitement.
    renderer.setRenderTarget(composer.renderTarget1);
    const compiled = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await compiled;
    render();
  }

  return { renderer, scene, camera, controls, turntable, setMood, prepare, render };
}
