// Les plats. Chacun expose { group, setHeat(heat), update(dt), reset(), steamY }.
// heat : 0 = froid, 1 = cuit à point, au-delà de 1,7 = carbonisé.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCheese, createRandom, createStripes } from './textures.js';

const BURNT = new THREE.Color('#1d120c');
const { clamp, smoothstep, lerp } = THREE.MathUtils;

const PLATE_SURFACE = -5; // fond du plateau, par rapport à son bord

// Interpole froid → cuit → brûlé.
function cookColor(target, raw, cooked, heat) {
  target.lerpColors(raw, cooked, clamp(heat, 0, 1));
  return target.lerp(BURNT, smoothstep(heat, 1.35, 2.3) * 0.92);
}

function enableShadows(group) {
  group.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
}

/* ---------- Pizza ---------- */

function createPizza() {
  const random = createRandom(5);
  const group = new THREE.Group();
  const RADIUS = 92;
  const MISSING = Math.PI / 4; // quelqu'un s'est déjà servi
  const ARC = Math.PI * 2 - MISSING;

  const dough = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const cheese = new THREE.MeshPhysicalMaterial({
    map: createCheese(), roughness: 0.5, clearcoat: 0, clearcoatRoughness: 0.3,
  });
  const salami = new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 0.3 });
  const basil = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide });
  const olive = new THREE.MeshStandardMaterial({ color: '#2a2430', roughness: 0.35 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS - 5, 6, 96, 1, false, 0, ARC), dough);
  base.position.y = 3;

  // CylinderGeometry part de +Z, TorusGeometry de +X : on recale la croûte.
  const crustGeometry = new THREE.TorusGeometry(RADIUS - 2, 8, 14, 120, ARC);
  {
    const { position } = crustGeometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const bump = 1 + Math.sin(i * 0.37) * 0.006 + Math.sin(Math.atan2(position.getY(i), position.getX(i)) * 17) * 0.012;
      position.setXYZ(i, position.getX(i) * bump, position.getY(i) * bump, position.getZ(i) * (0.95 + bump * 0.05));
    }
    crustGeometry.rotateX(-Math.PI / 2).rotateY(-Math.PI / 2 + ARC);
    crustGeometry.computeVertexNormals();
  }
  const crust = new THREE.Mesh(crustGeometry, dough);
  crust.position.y = 8;
  crust.scale.y = 0.85;

  const topGeometry = new THREE.CylinderGeometry(RADIUS - 6, RADIUS - 6, 3, 96, 1, false, 0, ARC);
  const top = new THREE.Mesh(topGeometry, cheese);
  top.position.y = 7.5;
  group.add(base, crust, top);

  // Place un ingrédient en évitant la part manquante. angle mesuré depuis +Z, comme le cylindre.
  const place = (object, radius, t, y) => {
    const angle = 0.22 + t * (ARC - 0.44);
    object.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
    group.add(object);
  };

  const slice = new THREE.CylinderGeometry(13.5, 14, 2.6, 32);
  [[62, 0.04], [60, 0.24], [64, 0.43], [60, 0.62], [63, 0.8], [61, 0.97], [27, 0.12], [30, 0.5], [26, 0.86]]
    .forEach(([radius, t]) => {
      const disc = new THREE.Mesh(slice, salami);
      disc.rotation.set((random() - 0.5) * 0.14, random() * 6, (random() - 0.5) * 0.14);
      place(disc, radius, t, 10);
    });

  const leaf = new THREE.SphereGeometry(9, 16, 8).scale(1, 0.12, 0.55);
  [[43, 0.15], [45, 0.36], [12, 0.6], [46, 0.72], [74, 0.53]].forEach(([radius, t]) => {
    const mesh = new THREE.Mesh(leaf, basil);
    mesh.rotation.set(0.15, random() * 6, 0.12);
    place(mesh, radius, t, 11.5);
  });

  const ring = new THREE.TorusGeometry(4, 1.9, 8, 20).rotateX(Math.PI / 2);
  [[76, 0.13], [44, 0.02], [75, 0.34], [42, 0.55], [76, 0.71], [40, 0.95], [74, 0.89]].forEach(([radius, t]) => {
    place(new THREE.Mesh(ring, olive), radius, t, 10.5);
  });

  // Bulles de fromage, visibles seulement quand ça chauffe.
  const bubbles = Array.from({ length: 22 }, () => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), cheese);
    place(mesh, 12 + random() * 66, random(), 8.6);
    mesh.userData = { phase: random() * 6, size: 2 + random() * 3.4, speed: 3 + random() * 4 };
    return mesh;
  });

  enableShadows(group);

  const raw = {
    dough: new THREE.Color('#f1dcae'), cheese: new THREE.Color('#fff6e0'),
    salami: new THREE.Color('#c9503a'), basil: new THREE.Color('#3f9a3a'),
  };
  const cooked = {
    dough: new THREE.Color('#cf8a3c'), cheese: new THREE.Color('#ffc35a'),
    salami: new THREE.Color('#9c2415'), basil: new THREE.Color('#2f6b2a'),
  };
  let heat = 0;
  let time = 0;
  let boiling = 0;

  return {
    group,
    steamY: 20,
    setHeat(value) {
      heat = value;
      cookColor(dough.color, raw.dough, cooked.dough, heat);
      cookColor(cheese.color, raw.cheese, cooked.cheese, heat);
      cookColor(salami.color, raw.salami, cooked.salami, heat);
      cookColor(basil.color, raw.basil, cooked.basil, heat);
      cheese.clearcoat = clamp(heat, 0, 1) * (1 - smoothstep(heat, 1.4, 2)) * 0.8;
    },
    update(dt, cooking) {
      time += dt;
      const target = cooking ? smoothstep(heat, 0.25, 0.8) : 0;
      boiling += (target - boiling) * (1 - Math.exp(-dt * 2));
      for (const { scale, userData: { phase, size, speed } } of bubbles) {
        const pulse = Math.max(0, Math.sin(time * speed + phase));
        scale.setScalar(Math.max(0.001, size * boiling * pulse));
      }
    },
    reset() { boiling = 0; },
  };
}

/* ---------- Pop-corn ---------- */

function createPopcorn({ onPop }) {
  const random = createRandom(88);
  const group = new THREE.Group();
  const COUNT = 130;
  const IN_BUCKET = 84;
  const RIM_Y = 80;

  const paper = new THREE.MeshStandardMaterial({ map: createStripes(), roughness: 0.7, side: THREE.DoubleSide });
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(52, 40, RIM_Y, 64, 1, true), paper);
  bucket.position.y = RIM_Y / 2;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(52, 1.6, 8, 64).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#fff4e0', roughness: 0.6 }),
  );
  rim.position.y = RIM_Y;
  const bed = new THREE.Mesh(
    new THREE.CircleGeometry(48, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#a8651c', roughness: 0.7 }),
  );
  bed.position.y = RIM_Y - 18;
  group.add(bucket, rim, bed);

  const kernels = new THREE.InstancedMesh(
    new THREE.SphereGeometry(4.2, 10, 8).scale(1, 0.75, 0.8),
    new THREE.MeshPhysicalMaterial({ color: '#e39a26', roughness: 0.3, clearcoat: 0.6 }),
    COUNT,
  );

  // Un pop-corn : quelques boules fusionnées de façon irrégulière.
  const puff = mergeGeometries(
    [[0, 0, 0, 5.6], [5, 2, 1, 4.6], [-4.4, 2.6, 2, 4.8], [1, 4.6, -4, 4.4], [0.6, -2, 5, 4.2], [-2, -3.6, -3.4, 3.8]]
      .map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 2).translate(x, y, z)),
  );
  const popped = new THREE.InstancedMesh(puff, new THREE.MeshStandardMaterial({ roughness: 0.9 }), COUNT);
  popped.frustumCulled = kernels.frustumCulled = false;
  group.add(kernels, popped);
  enableShadows(group);

  const tints = [new THREE.Color('#fffaf0'), new THREE.Color('#fff0cb'), new THREE.Color('#ffe3a0')];
  const items = Array.from({ length: COUNT }, (_, i) => {
    const angle = i * 2.39996;
    const bedRadius = 44 * Math.sqrt((i + 0.5) / COUNT);
    const start = new THREE.Vector3(Math.cos(angle) * bedRadius, RIM_Y - 15 + random() * 2, Math.sin(angle) * bedRadius);

    const end = new THREE.Vector3();
    if (i < IN_BUCKET) {
      // Dôme au-dessus du seau, rempli de bas en haut.
      const layer = i / IN_BUCKET;
      const r = 41 * Math.sqrt(random()) * (1 - layer * 0.58);
      end.set(Math.cos(angle) * r, RIM_Y - 8 + layer * 34 * (1 - (r / 60) ** 2), Math.sin(angle) * r);
    } else {
      // Le trop-plein tombe sur le plateau.
      const r = 62 + random() * 38;
      end.set(Math.cos(angle) * r, 6, Math.sin(angle) * r);
    }
    return {
      start, end,
      threshold: 0.28 + ((i + random() * 14) / COUNT) * 0.66,
      flight: 0.42 + random() * 0.25,
      apex: 24 + random() * 34,
      spin: new THREE.Euler(random() * 6, random() * 6, random() * 6),
      size: 0.85 + random() * 0.5,
      tint: tints[Math.floor(random() * tints.length)],
      age: -1, // -1 : grain intact
    };
  });

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let heat = 0;

  function writeItem(i) {
    const item = items[i];
    const isPopped = item.age >= 0;
    dummy.rotation.copy(item.spin);

    dummy.position.copy(item.start);
    dummy.scale.setScalar(isPopped ? 0 : 1);
    dummy.updateMatrix();
    kernels.setMatrixAt(i, dummy.matrix);

    const t = isPopped ? Math.min(item.age / item.flight, 1) : 0;
    dummy.position.lerpVectors(item.start, item.end, t);
    dummy.position.y += 4 * item.apex * t * (1 - t);
    dummy.rotation.x += (1 - t) * 9;
    dummy.scale.setScalar(isPopped ? item.size * Math.min(1, 0.4 + item.age * 9) : 0);
    dummy.updateMatrix();
    popped.setMatrixAt(i, dummy.matrix);
    kernels.instanceMatrix.needsUpdate = popped.instanceMatrix.needsUpdate = true;
  }

  function writeColors() {
    const burn = smoothstep(heat, 1.3, 2.2);
    items.forEach((item, i) => popped.setColorAt(i, tint.copy(item.tint).lerp(BURNT, burn * 0.92)));
    popped.instanceColor.needsUpdate = true;
  }

  return {
    group,
    steamY: 110,
    setHeat(value) {
      heat = value;
      if (heat > 1.25 || heat === 0) writeColors();
    },
    update(dt, cooking) {
      items.forEach((item, i) => {
        if (item.age < 0) {
          if (!cooking || heat < item.threshold) return;
          item.age = 0;
          onPop();
        } else if (item.age <= item.flight) {
          item.age += dt;
        } else {
          return;
        }
        writeItem(i);
      });
    },
    reset() {
      items.forEach((item, i) => {
        item.age = -1;
        writeItem(i);
      });
      writeColors();
    },
  };
}

/* ---------- La fourchette (mauvaise idée) ---------- */

function createFork() {
  const group = new THREE.Group();

  const profile = [[0, 0], [27, 0], [31, 4], [32, 70], [34, 72], [32, 74], [29.5, 71], [28.5, 8], [0, 6]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const enamel = new THREE.MeshPhysicalMaterial({
    color: '#f7ecd4', roughness: 0.2, clearcoat: 1, side: THREE.DoubleSide,
  });
  const mug = new THREE.Mesh(new THREE.LatheGeometry(profile, 64), enamel);
  const ear = new THREE.Mesh(new THREE.TorusGeometry(17, 4.2, 12, 32, Math.PI), enamel);
  ear.rotation.z = -Math.PI / 2;
  ear.position.set(31, 38, 0);
  const edge = new THREE.Mesh(
    new THREE.TorusGeometry(32.3, 2, 8, 64).rotateX(Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: '#ef5a24', roughness: 0.25, clearcoat: 1 }),
  );
  edge.position.y = 73;
  const coffee = new THREE.Mesh(
    new THREE.CircleGeometry(29, 48).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: '#2b150a', roughness: 0.08, clearcoat: 1 }),
  );
  coffee.position.y = 58;

  // Silhouette : manche, épaule, quatre dents.
  const shape = new THREE.Shape();
  shape.moveTo(-4, 0);
  shape.lineTo(-2.4, 70);
  shape.quadraticCurveTo(-3, 84, -10, 92);
  shape.lineTo(-11, 132);
  for (let tine = 0; tine < 4; tine++) {
    const x = -11 + tine * 6.1;
    shape.lineTo(x, 130);
    shape.quadraticCurveTo(x + 1.8, 136, x + 3.6, 130);
    if (tine < 3) {
      shape.lineTo(x + 3.6, 104);
      shape.quadraticCurveTo(x + 4.9, 100, x + 6.1, 104);
    }
  }
  shape.lineTo(10, 92);
  shape.quadraticCurveTo(3, 84, 2.4, 70);
  shape.lineTo(4, 0);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 1.8, bevelEnabled: true, bevelSize: 0.7, bevelThickness: 0.7, bevelSegments: 2, curveSegments: 10, steps: 1,
  });
  const fork = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: '#dfe3e6', roughness: 0.16, metalness: 1,
  }));
  fork.position.set(-14, 14, 0);
  fork.rotation.set(0.12, 0.3, 0.2);
  // Réduit pour que les dents restent visibles à travers la vitre.
  const set = new THREE.Group();
  set.scale.setScalar(0.74);
  set.add(mug, ear, edge, coffee, fork);
  group.add(set);
  enableShadows(group);

  const tips = [0, 1, 2, 3].map((tine) => {
    const tip = new THREE.Object3D();
    tip.position.set(-9.2 + tine * 6.1, 134, 1);
    fork.add(tip);
    return tip;
  });

  return { group, steamY: 80, tips, setHeat() {}, update() {}, reset() {} };
}

export function createFoods(options) {
  const foods = { pizza: createPizza(), popcorn: createPopcorn(options), fourchette: createFork() };
  for (const food of Object.values(foods)) {
    food.group.position.y = PLATE_SURFACE;
    food.group.visible = false;
    food.reset();
    food.setHeat(0);
  }
  return foods;
}

// Petit rebond quand un plat est posé.
export function dropIn(group, t) {
  const e = clamp(t, 0, 1);
  const bounce = 1 - Math.cos(e * Math.PI * 2.5) * (1 - e) ** 2;
  group.scale.set(lerp(1.1, 1, bounce), Math.max(0.001, bounce), lerp(1.1, 1, bounce));
}
