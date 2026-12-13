// Le micro-ondes : chargement du modèle, matériaux, et pièces mobiles.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  FINISHES, SegmentDisplay, createButtonLabel, createDoorScreen, createPanelPrint, createSpunMetal, toTexture,
} from './textures.js';

export const TIMER_MAX = 300; // secondes
export const POWERS = [300, 500, 700, 900];

const DOOR_OPEN = THREE.MathUtils.degToRad(97);
const PLATE_CENTER = new THREE.Vector3(-40.6, 40, 25);

// Façade : le panneau va de x = 136 à 227 et de y = 0 à 250, face avant à z = 182,6.
const PANEL = { x: 136, width: 91, height: 250, z: 182.6 };
const KNOB_X = PANEL.x + PANEL.width / 2;
const TIMER_Y = 137;
const POWER_Y = 73;
const START_Y = 25;

const dialAngle = (t) => -THREE.MathUtils.degToRad(-135 + t * 270);

// Déplie la tôle : U suit la profondeur, V fait le tour côté gauche → dessus → côté droit.
// Ainsi les veines du bois passent d'une face à l'autre sans rupture.
function unwrapCasing(mesh) {
  const geometry = mesh.geometry.toNonIndexed();
  const position = geometry.attributes.position;
  const uv = new Float32Array(position.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const normal = new THREE.Vector3();
  const LEFT = -228;
  const TOP = 252;
  const WIDTH = 460;

  for (let i = 0; i < position.count; i += 3) {
    const corners = [a, b, c];
    corners.forEach((corner, k) => corner.fromBufferAttribute(position, i + k).applyMatrix4(mesh.matrixWorld));
    normal.subVectors(b, a).cross(c.clone().sub(a)).normalize();
    const [nx, ny, nz] = normal.toArray().map(Math.abs);
    const onLeft = (a.x + b.x + c.x) / 3 < 0;

    corners.forEach((corner, k) => {
      let u = (corner.z + 190) / 512;
      let v;
      if (nz > nx && nz > ny) {
        u = (corner.x + 256) / 512;
        v = corner.y;
      } else if (nx > ny) {
        v = onLeft ? corner.y : TOP + WIDTH + (TOP - corner.y);
      } else {
        v = TOP + (corner.x - LEFT);
      }
      uv[(i + k) * 2] = u;
      uv[(i + k) * 2 + 1] = (v + 20) / 1024;
    });
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  mesh.geometry = geometry;
}

// Projection à plat, en coordonnées du monde, pour la façade de la porte.
function unwrapFront(mesh) {
  const { position } = mesh.geometry.attributes;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = (position.getX(i) + 256) / 512;
    uv[i * 2 + 1] = position.getZ(i) / 512;
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function createKnob(spunMetal) {
  const knob = new THREE.Group();

  const body = new THREE.CylinderGeometry(19, 20.5, 15, 144, 1);
  const { position } = body.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const radius = Math.hypot(x, z);
    if (radius < 1) continue;
    const grip = 1 + Math.cos(Math.atan2(z, x) * 24) * 0.022;
    position.setX(i, x * grip);
    position.setZ(i, z * grip);
  }
  body.rotateX(Math.PI / 2);
  body.computeVertexNormals();
  const shell = new THREE.Mesh(body, new THREE.MeshPhysicalMaterial({ roughness: 0.34, clearcoat: 0.5 }));
  shell.position.z = 7.5;

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(13.6, 14.4, 1.6, 64).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: spunMetal, metalness: 1, roughness: 0.3 }),
  );
  cap.position.z = 15.4;

  const pointer = new THREE.Mesh(
    new RoundedBoxGeometry(2.6, 10, 1.4, 2, 0.6),
    new THREE.MeshStandardMaterial({ color: '#231915', roughness: 0.5 }),
  );
  pointer.position.set(0, 7.2, 16.2);

  knob.add(shell, cap, pointer);
  knob.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  knob.userData.shell = shell;
  return knob;
}

function createStartButton() {
  const button = new THREE.Mesh(
    new RoundedBoxGeometry(54, 17, 9, 4, 3.2),
    new THREE.MeshPhysicalMaterial({ color: '#ef5a24', roughness: 0.32, clearcoat: 0.5 }),
  );
  button.castShadow = button.receiveShadow = true;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 13.5),
    new THREE.MeshStandardMaterial({ map: createButtonLabel(), transparent: true, roughness: 0.5 }),
  );
  label.position.z = 4.6;
  button.add(label);
  // Voyant intégré : la touche s'allume dans la pénombre.
  button.material.emissive.set('#ef4a14');
  label.material.emissive.set('#ffe9c4');
  label.material.emissiveMap = label.material.map;
  button.userData.setGlow = (glow) => {
    button.material.emissiveIntensity = glow * 0.55;
    label.material.emissiveIntensity = glow;
  };
  return button;
}

export async function loadMicrowave(onProgress) {
  const gltf = await new GLTFLoader().loadAsync('./microwave-model/scene.gltf', onProgress);
  const model = gltf.scene;
  model.updateMatrixWorld(true);

  // Les matériaux du modèle portent chacun un nom unique : on s'en sert pour retrouver les pièces.
  const parts = {};
  model.traverse((child) => {
    if (!child.isMesh) return;
    const id = child.material.name.replace('Material_', '');
    (parts[id] ??= []).push(child);
    child.castShadow = child.receiveShadow = true;
  });
  const assign = (id, material) => parts[id].forEach((mesh) => { mesh.material = material; });
  const standard = (options) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...options });

  // 576 : contour « cartoon » figé porte entrouverte. 184 : boutons d'origine, refaits plus bas.
  [...parts[576], ...parts[184]].forEach((mesh) => mesh.removeFromParent());

  /* ---------- Matériaux ---------- */
  const casing = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, clearcoatRoughness: 0.18 });
  const front = standard({});
  const trim = standard({ roughness: 0.48 });
  const handle = new THREE.MeshStandardMaterial({ roughness: 0.26, metalness: 0.82, color: '#dcd9d2' });
  const cavity = standard({ color: '#b9ad9b', roughness: 0.5 });
  const rubber = standard({ color: '#1b1817', roughness: 0.8 });
  const steel = standard({ color: '#a9adad', roughness: 0.32, metalness: 1 });

  assign(182, casing);
  assign(187, front);
  ['198', '199', '204'].forEach((id) => assign(id, trim));
  assign(193, handle);
  assign(194, cavity);
  ['188', '203', '197', '191', '183', '181'].forEach((id) => assign(id, rubber));
  ['105', '185', '186'].forEach((id) => assign(id, steel));
  assign(195, standard({ color: '#cbb894', roughness: 0.6 }));
  assign(201, standard({ color: '#c98a4a', roughness: 0.6 }));
  assign(205, standard({ color: '#efe4cf', roughness: 0.5 }));

  const bulb = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  assign(190, bulb);

  // Noir + mélange additif : la vitre n'ajoute que ses reflets, elle ne voile jamais l'intérieur.
  const glass = new THREE.MeshStandardMaterial({
    color: '#000000', roughness: 0.04, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  assign(192, glass);
  assign(196, glass);
  assign(202, new THREE.MeshPhysicalMaterial({
    color: '#d9efe7', roughness: 0.08, transparent: true, opacity: 0.42, clearcoat: 1, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true,
  }));
  ['192', '196', '190', '202'].forEach((id) => parts[id].forEach((mesh) => { mesh.castShadow = false; }));

  parts[182].forEach(unwrapCasing);
  parts[187].forEach(unwrapFront);

  /* ---------- Finitions ---------- */
  const painted = {};
  const getPaint = (name) => {
    if (!painted[name]) {
      const { map, relief } = FINISHES[name].paint();
      painted[name] = {
        canvas: map,
        map: toTexture(map),
        bump: relief && toTexture(relief, { color: false }),
      };
    }
    return painted[name];
  };

  const spunMetal = createSpunMetal();
  const timerKnob = createKnob(spunMetal);
  const powerKnob = createKnob(spunMetal);
  timerKnob.position.set(KNOB_X, TIMER_Y, PANEL.z);
  powerKnob.position.set(KNOB_X, POWER_Y, PANEL.z);

  function setFinish(name) {
    const finish = FINISHES[name];
    const { map, bump } = getPaint(name);
    Object.assign(casing, finish.casing, { map, bumpMap: bump });
    casing.needsUpdate = true;
    front.color.set(finish.front.color);
    front.roughness = finish.front.roughness;
    front.metalness = finish.front.metalness;
    front.map = name === 'inox' ? map : null;
    front.needsUpdate = true;
    trim.color.set(finish.trim);
    timerKnob.userData.shell.material.color.set(finish.knob);
    powerKnob.userData.shell.material.color.set(finish.knob);
  }

  /* ---------- Façade ---------- */
  const root = new THREE.Group();
  root.add(model, timerKnob, powerKnob);

  const print = new THREE.Mesh(
    new THREE.PlaneGeometry(PANEL.width, PANEL.height),
    new THREE.MeshStandardMaterial({
      transparent: true,
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      map: createPanelPrint(PANEL.width, PANEL.height, {
        centerX: PANEL.width / 2,
        brandY: 226,
        dials: [
          {
            y: TIMER_Y, caption: 'MINUTES', ticks: 10,
            marks: [0, 1, 2, 3, 4, 5].map((m) => [m / 5, String(m)]),
          },
          {
            y: POWER_Y, caption: 'WATTS', ticks: 3,
            marks: POWERS.map((w, i) => [i / (POWERS.length - 1), String(w)]),
          },
        ],
      }),
    }),
  );
  // Même encre en émissif : les inscriptions s'éclairent quand la pièce s'assombrit.
  print.material.emissive.set('#ffd9a0');
  print.material.emissiveMap = print.material.map;
  print.position.set(KNOB_X, PANEL.height / 2, PANEL.z + 0.4);
  print.receiveShadow = true;
  root.add(print);

  const startButton = createStartButton();
  startButton.position.set(KNOB_X, START_Y, PANEL.z + 3);
  root.add(startButton);

  const display = new SegmentDisplay();
  const screen = parts[200][0];
  {
    // Les UV d'origine pointent sur une bande de texture disparue : on les recalcule.
    const { position } = screen.geometry.attributes;
    const box = new THREE.Box3().setFromBufferAttribute(position);
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) {
      uv[i * 2] = (position.getX(i) - box.min.x) / (box.max.x - box.min.x);
      uv[i * 2 + 1] = (position.getZ(i) - box.min.z) / (box.max.z - box.min.z);
    }
    screen.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    screen.material = new THREE.MeshBasicMaterial({ map: display.texture });
    screen.material.color.setScalar(1.25);
    screen.castShadow = false;
  }

  /* ---------- Porte ---------- */
  const door = parts[187][0].parent.parent.parent;
  const doorHome = new THREE.Vector3().setFromMatrixPosition(door.matrix);
  const upright = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const swing = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  door.matrixAutoUpdate = true;
  door.position.copy(doorHome);

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(262, 170),
    new THREE.MeshStandardMaterial({
      map: createDoorScreen(44, 17), transparent: true, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.7,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(159, -8, 0);
  mesh.renderOrder = 1;
  door.add(mesh);
  parts[192][0].renderOrder = 2;

  /* ---------- Plateau ---------- */
  const spinners = [
    { object: parts[202][0].parent, speed: 1 },
    { object: parts[201][0].parent.parent, speed: 0.5 },
    { object: parts[205][0].parent.parent, speed: 0.5 },
  ].map(({ object, speed }) => {
    object.matrix.decompose(object.position, object.quaternion, object.scale);
    object.matrixAutoUpdate = true;
    return { object, speed, home: object.quaternion.clone() };
  });
  const dish = new THREE.Group();
  dish.position.copy(PLATE_CENTER);
  root.add(dish);

  /* ---------- Lumière intérieure ---------- */
  const lamp = new THREE.PointLight('#ff9d45', 0, 0, 1.6);
  lamp.position.set(-40, 204, 88);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.camera.near = 5;
  lamp.shadow.camera.far = 1600;
  lamp.shadow.radius = 4;
  lamp.shadow.bias = -0.002;
  lamp.shadow.normalBias = 1;
  // Rebond des parois : adoucit les ombres du plat. Portée courte pour ne pas déborder dehors.
  const bounce = new THREE.PointLight('#ffb56b', 0, 190, 1.2);
  bounce.position.set(-40, 118, 128);
  root.add(lamp, bounce);

  /* ---------- Animation ---------- */
  const state = {
    door: 0, doorTarget: 0, plate: 0, timer: 0, power: 1, press: 0,
  };
  let onDoorShut = () => {};

  const colors = { warm: new THREE.Color('#ff9d45'), arc: new THREE.Color('#9fd0ff') };

  function update(dt, { timer, powerIndex, plateSpeed, light, arcing, backlight }) {
    const ease = (rate) => 1 - Math.exp(-dt * rate);

    const wasOpen = state.door > 0.015;
    const closing = state.doorTarget === 0;
    state.door += (state.doorTarget - state.door) * ease(closing ? 9 : 5);
    if (closing && state.door < 0.015) {
      state.door = 0;
      if (wasOpen) onDoorShut();
    }
    swing.setFromAxisAngle(UP, -state.door);
    door.quaternion.multiplyQuaternions(swing, upright);

    state.timer += (timer / TIMER_MAX - state.timer) * ease(14);
    state.power += (powerIndex / (POWERS.length - 1) - state.power) * ease(14);
    timerKnob.rotation.z = dialAngle(state.timer);
    powerKnob.rotation.z = dialAngle(state.power);

    state.press *= Math.exp(-dt * 9);
    startButton.position.z = PANEL.z + 3 - state.press * 3.4;

    state.plate += plateSpeed * dt;
    dish.rotation.y = state.plate;
    for (const { object, speed, home } of spinners) {
      object.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), state.plate * speed).multiply(home);
    }

    print.material.emissiveIntensity = backlight * 0.75;
    startButton.userData.setGlow(backlight);
    lamp.intensity = light;
    lamp.color.copy(arcing ? colors.arc : colors.warm);
    bounce.intensity = light * 0.022;
    bounce.color.copy(lamp.color);
    // Lampe éteinte : inutile de recalculer ses six ombres à chaque image.
    lamp.shadow.autoUpdate = light > 1;
    const glow = Math.min(light / 9000, 1);
    bulb.color.setRGB(0.25 + glow * 4, 0.23 + glow * 2.6, 0.2 + glow * 1.1);
  }

  const tag = (object, action) => object.traverse((o) => { o.userData.action = action; });
  tag(door, 'door');
  tag(timerKnob, 'timer');
  tag(powerKnob, 'power');
  tag(startButton, 'start');

  return {
    root,
    dish,
    display,
    // Pièces testées au clic ; la carrosserie y figure pour masquer les boutons vus de dos.
    targets: [door, timerKnob, powerKnob, startButton, ...parts[182], ...parts[199]],
    setFinish,
    getSwatch: (name) => getPaint(name).canvas,
    update,
    press() { state.press = 1; },
    setDoor(open) { state.doorTarget = open ? DOOR_OPEN : 0; },
    isDoorShut: () => state.door === 0,
    set onDoorShut(callback) { onDoorShut = callback; },
  };
}
