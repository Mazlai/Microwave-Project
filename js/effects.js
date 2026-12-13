// Vapeur, fumée et arcs électriques.
import * as THREE from 'three';
import { createPuff } from './textures.js';

export function createSteam(parent) {
  const texture = createPuff();
  const puffs = Array.from({ length: 52 }, () => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture, transparent: true, depthWrite: false, opacity: 0,
    }));
    sprite.visible = false;
    sprite.renderOrder = 5;
    parent.add(sprite);
    return { sprite, age: 0, life: 0, drift: new THREE.Vector3(), size: 1 };
  });
  const light = new THREE.Color('#ffffff');
  const smoke = new THREE.Color('#3a332e');
  let pending = 0;

  return {
    // rate : bouffées par seconde ; burnt : 0 = vapeur blanche, 1 = fumée noire ; escape : porte ouverte.
    update(dt, { rate, origin, burnt, escape }) {
      pending += rate * dt;
      for (const puff of puffs) {
        if (puff.age >= puff.life) {
          puff.sprite.visible = false;
          if (pending < 1) continue;
          pending -= 1;
          puff.age = 0;
          puff.life = 2.4 + Math.random() * 1.6;
          puff.size = 44 + Math.random() * 36;
          puff.sprite.position.set(
            origin.x + (Math.random() - 0.5) * 90, origin.y, origin.z + (Math.random() - 0.5) * 70,
          );
          // Porte ouverte, la vapeur sort par l'avant puis monte ; fermée, elle stagne.
          puff.drift.set((Math.random() - 0.5) * 22, escape ? 46 + Math.random() * 14 : 34, escape ? 78 + Math.random() * 40 : 0);
          puff.sprite.material.color.lerpColors(light, smoke, burnt);
          puff.sprite.material.rotation = Math.random() * 6;
          puff.sprite.visible = true;
          puff.peak = escape ? 0.6 + burnt * 0.35 : 0.28 + burnt * 0.3;
        }
        puff.age += dt;
        const t = Math.min(puff.age / puff.life, 1);
        const { position, scale, material } = puff.sprite;
        position.addScaledVector(puff.drift, dt);
        // Une fois dehors, la vapeur perd son élan et s'élève.
        if (position.z > 190) {
          puff.drift.z *= Math.exp(-dt * 2.8);
          puff.drift.y += 90 * dt;
        }
        if (!escape) position.y = Math.min(position.y, 205);
        scale.setScalar(puff.size * (0.5 + t * 2.4));
        material.opacity = Math.sin(Math.PI * t) * puff.peak;
        material.rotation += dt * 0.25;
      }
      pending = Math.min(pending, 2);
    },
  };
}

// Arcs : des tubes brisés, redessinés plusieurs dizaines de fois par seconde.
export function createArcs(parent) {
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color('#a9d4ff').multiplyScalar(7) });
  const arcs = Array.from({ length: 4 }, () => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  });

  const EMBERS = 70;
  const embers = {
    position: new Float32Array(EMBERS * 3),
    velocity: Array.from({ length: EMBERS }, () => new THREE.Vector3()),
    life: new Float32Array(EMBERS),
  };
  const emberGeometry = new THREE.BufferGeometry();
  emberGeometry.setAttribute('position', new THREE.BufferAttribute(embers.position, 3));
  const points = new THREE.Points(emberGeometry, new THREE.PointsMaterial({
    color: new THREE.Color('#ffb45c').multiplyScalar(4), size: 3.4, sizeAttenuation: true,
  }));
  points.frustumCulled = false;
  parent.add(points);

  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  let timer = 0;

  function strike(mesh, tip) {
    tip.getWorldPosition(start);
    parent.worldToLocal(start);
    // Vers une paroi de la cavité le plus souvent, parfois vers le plafond.
    if (Math.random() < 0.25) end.set(start.x + (Math.random() - 0.5) * 150, 226, start.z + (Math.random() - 0.5) * 90);
    else end.set(Math.random() < 0.6 ? -196 : 106, 50 + Math.random() * 120, start.z + (Math.random() - 0.3) * 90);

    const points3 = [];
    const steps = 11;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const jitter = Math.sin(Math.PI * t) * 26;
      points3.push(new THREE.Vector3().lerpVectors(start, end, t).add(new THREE.Vector3(
        (Math.random() - 0.5) * jitter, (Math.random() - 0.5) * jitter, (Math.random() - 0.5) * jitter,
      )));
    }
    const path = new THREE.CurvePath();
    for (let i = 0; i < steps; i++) path.add(new THREE.LineCurve3(points3[i], points3[i + 1]));
    mesh.geometry.dispose();
    mesh.geometry = new THREE.TubeGeometry(path, steps * 2, 1 + Math.random() * 1.1, 5);
    mesh.visible = true;
  }

  return {
    update(dt, active, tips) {
      timer -= dt;
      if (!active) arcs.forEach((mesh) => { mesh.visible = false; });
      else if (timer <= 0) {
        timer = 0.035 + Math.random() * 0.05;
        arcs.forEach((mesh) => {
          if (Math.random() < 0.62) strike(mesh, tips[Math.floor(Math.random() * tips.length)]);
          else mesh.visible = false;
        });
      }

      for (let i = 0; i < EMBERS; i++) {
        embers.life[i] -= dt;
        const k = i * 3;
        if (embers.life[i] <= 0) {
          embers.position[k + 1] = -9999;
          if (!active || Math.random() > dt * 9) continue;
          tips[i % tips.length].getWorldPosition(start);
          parent.worldToLocal(start);
          start.toArray(embers.position, k);
          embers.velocity[i].set((Math.random() - 0.5) * 260, 60 + Math.random() * 200, (Math.random() - 0.5) * 220);
          embers.life[i] = 0.35 + Math.random() * 0.5;
        }
        const velocity = embers.velocity[i];
        velocity.y -= 620 * dt;
        embers.position[k] += velocity.x * dt;
        embers.position[k + 1] += velocity.y * dt;
        embers.position[k + 2] += velocity.z * dt;
      }
      emberGeometry.attributes.position.needsUpdate = true;
    },
  };
}
