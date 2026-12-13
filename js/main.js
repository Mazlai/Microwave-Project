// Le chef d'orchestre : état du micro-ondes, commandes et boucle d'animation.
import * as THREE from 'three';
import { createStudio } from './studio.js';
import { POWERS, TIMER_MAX, loadMicrowave } from './microwave.js';
import { createFoods, dropIn } from './food.js';
import { createArcs, createSteam } from './effects.js';
import { createSound } from './sound.js';
import { FINISHES } from './textures.js';

const TIME_SCALE = 8; // une minute affichée dure environ 7 secondes
const DEFAULT_TIME = 60;
const HEAT_PER_SECOND = 1 / 60; // à pleine puissance, un plat est à point en une minute affichée
const FORK_DELAY = 2.6; // secondes réelles avant que le disjoncteur saute

const FOODS = {
  pizza: {
    placed: 'Pizza posée. Réglez la minuterie ou appuyez sur Départ.',
    cold: 'Encore froide au milieu. Remettez 30 secondes.',
    ready: 'Pizza à point. Ouvrez la porte !',
    burnt: 'Pizza carbonisée. C’était beaucoup trop long.',
  },
  popcorn: {
    placed: 'Pop-corn en place. Appuyez sur Départ et tendez l’oreille.',
    cold: 'Il reste des grains intacts. Remettez 30 secondes.',
    ready: 'Pop-corn prêt. Ouvrez la porte !',
    burnt: 'Pop-corn brûlé. Ouvrez aussi la fenêtre.',
  },
  fourchette: {
    placed: 'Une fourchette ? Vous êtes sûr de vous ?',
  },
};

const $ = (selector) => document.querySelector(selector);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const { clamp, smoothstep } = THREE.MathUtils;

const statusLine = $('#status');
const setStatus = (text) => { statusLine.textContent = text; };

const state = {
  food: null,
  foodAge: 1, // sert à l'animation de pose
  heat: 0,
  warmth: 0, // retombe doucement après la cuisson : pilote la vapeur
  doorOpen: false,
  timer: 0,
  power: POWERS.length - 1,
  running: false,
  arcTime: 0,
  blackout: 0,
  message: null, // texte affiché à la place de l'heure
  rotating: false,
  mood: 0,
  plateSpeed: 0,
  light: 0,
};

async function init() {
  const studio = createStudio($('#canvas'), () => {
    const header = $('header').getBoundingClientRect();
    const finishes = $('#finishes').getBoundingClientRect();
    const keys = $('.keys').getBoundingClientRect();
    const height = window.innerHeight;
    // Sur téléphone, les finitions sont posées juste au-dessus du clavier.
    const stacked = window.matchMedia('(max-width: 720px)').matches;
    return {
      top: stacked ? header.bottom : header.bottom * 0.4,
      bottom: height - (stacked ? Math.min(finishes.top, keys.top) : keys.top),
    };
  });

  // La façade est imprimée dans un canvas : la police doit être prête avant.
  const fonts = Promise.all([600, 700, 800].map((weight) => document.fonts.load(`${weight} 20px "Archivo"`, 'Départ')));
  await Promise.race([fonts, new Promise((resolve) => { setTimeout(resolve, 2500); })]).catch(() => {});

  const microwave = await loadMicrowave();
  const sound = createSound();
  const foods = createFoods({ onPop: () => sound.pop() });
  for (const { group } of Object.values(foods)) microwave.dish.add(group);
  const steam = createSteam(studio.turntable);
  const arcs = createArcs(studio.turntable);
  studio.turntable.add(microwave.root);

  /* ---------- Actions ---------- */

  const doorKey = $('#door-key');
  const startKey = $('#start-key');
  const foodKeys = [...document.querySelectorAll('[data-food]')];

  function syncControls() {
    doorKey.textContent = state.doorOpen ? 'Fermer' : 'Ouvrir';
    startKey.textContent = state.running ? 'Stop' : 'Départ';
    foodKeys.forEach((key) => key.setAttribute('aria-pressed', String(key.dataset.food === state.food)));
    document.body.classList.toggle('night', state.running || state.blackout > 0);
  }

  function halt() {
    state.running = false;
    state.arcTime = 0;
    sound.stopHum();
  }

  function setDoor(open) {
    if (open === state.doorOpen) return;
    if (open) {
      if (state.running) setStatus('Cuisson en pause. Refermez et relancez.');
      else if (state.message === 'CUIT' && state.heat <= 1.6) setStatus('Bon appétit !');
      halt();
      state.message = null;
      sound.doorOpen();
    }
    state.doorOpen = open;
    microwave.setDoor(open);
    syncControls();
  }

  function chooseFood(name) {
    if (state.blackout > 0) return;
    halt();
    if (state.food) foods[state.food].group.visible = false;
    state.food = state.food === name ? null : name;
    state.heat = state.warmth = 0;
    state.foodAge = reducedMotion ? 1 : 0;
    setDoor(true);

    if (state.food) {
      const food = foods[state.food];
      food.reset();
      food.setHeat(0);
      food.group.visible = true;
      food.group.rotation.y = -microwave.dish.rotation.y; // toujours posé de face
      sound.place();
      setStatus(FOODS[state.food].placed);
    } else {
      setStatus('Plateau vide. Choisissez un plat.');
    }
    syncControls();
  }

  function setTimer(seconds) {
    const next = clamp(Math.round(seconds), 0, TIMER_MAX);
    if (next !== state.timer) sound.tick();
    state.timer = next;
    state.message = null;
    if (next === 0 && state.running) {
      halt();
      setStatus('Minuterie remise à zéro.');
      syncControls();
    }
  }

  function setPower(index) {
    if (index === state.power) return;
    state.power = index;
    sound.click();
    setStatus(`Puissance : ${POWERS[index]} watts.`);
  }

  function toggleStart() {
    if (state.blackout > 0) return;
    microwave.press();
    sound.click();
    if (state.running) {
      halt();
      setStatus('Cuisson arrêtée.');
    } else {
      if (state.timer <= 0) state.timer = DEFAULT_TIME;
      setDoor(false); // la cuisson ne démarre qu'une fois la porte vraiment fermée
      state.message = null;
      state.running = true;
      setStatus(state.food ? 'Ça chauffe…' : 'Il tourne à vide. Posez quelque chose sur le plateau.');
      if (microwave.isDoorShut()) sound.startHum();
    }
    syncControls();
  }

  function finish() {
    halt();
    state.timer = 0;
    state.message = null;
    sound.ding();
    const food = FOODS[state.food];
    if (!food) {
      setStatus('Terminé. Le plateau était vide.');
    } else if (state.heat < 0.6) {
      setStatus(food.cold);
    } else {
      state.message = 'CUIT';
      setStatus(state.heat > 1.6 ? food.burnt : food.ready);
    }
    syncControls();
  }

  function tripBreaker() {
    halt();
    state.timer = 0;
    state.blackout = 1.7;
    sound.trip();
    setStatus('Court-circuit ! Jamais de métal au micro-ondes.');
    syncControls();
  }

  microwave.onDoorShut = () => {
    sound.doorShut();
    if (state.running) sound.startHum();
  };

  /* ---------- Clavier à touches ---------- */

  window.addEventListener('pointerdown', sound.wake, { capture: true });
  window.addEventListener('keydown', sound.wake, { capture: true });

  foodKeys.forEach((key) => key.addEventListener('click', () => chooseFood(key.dataset.food)));
  doorKey.addEventListener('click', () => setDoor(!state.doorOpen));
  startKey.addEventListener('click', toggleStart);
  $('#add-key').addEventListener('click', () => setTimer(state.timer + 30));

  const rotateButton = $('#rotate-button');
  rotateButton.addEventListener('click', () => {
    state.rotating = !state.rotating;
    rotateButton.setAttribute('aria-pressed', String(state.rotating));
  });

  const soundButton = $('#sound-button');
  soundButton.addEventListener('click', () => {
    const on = soundButton.getAttribute('aria-pressed') !== 'true';
    soundButton.setAttribute('aria-pressed', String(on));
    sound.setMuted(!on);
  });

  /* ---------- Finitions ---------- */

  const finishes = $('#finishes');
  const chips = {};
  for (const [name, { label }] of Object.entries(FINISHES)) {
    const option = document.createElement('label');
    option.innerHTML = `<input type="radio" name="finish" value="${name}"><span class="chip"></span><span class="name">${label}</span>`;
    chips[name] = option.querySelector('.chip');
    finishes.append(option);
  }
  finishes.querySelector('input').checked = true;
  finishes.addEventListener('change', (event) => microwave.setFinish(event.target.value));
  microwave.setFinish('noyer');

  // Les pastilles montrent la vraie texture ; on les peint une à une, sans bloquer l'affichage.
  const pending = Object.keys(chips);
  (function paintNextChip() {
    const name = pending.shift();
    if (!name) return;
    microwave.getSwatch(name).toBlob((blob) => {
      chips[name].style.backgroundImage = `url(${URL.createObjectURL(blob)})`;
      setTimeout(paintNextChip, 60);
    }, 'image/jpeg', 0.8);
  }());

  /* ---------- Manipulation directe du modèle ---------- */

  const canvas = studio.renderer.domElement;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let grab = null;

  function pick(event) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, studio.camera);
    return raycaster.intersectObjects(microwave.targets, true)[0]?.object.userData.action ?? null;
  }

  canvas.addEventListener('pointerdown', (event) => {
    const action = pick(event);
    grab = { action, x: event.clientX, y: event.clientY, moved: false, timer: state.timer, power: state.power };
    if (action === 'timer' || action === 'power') {
      studio.controls.enabled = false;
      canvas.setPointerCapture(event.pointerId);
    }
    canvas.style.cursor = 'grabbing';
  }, { capture: true });

  canvas.addEventListener('pointermove', (event) => {
    if (!grab) {
      if (event.pointerType === 'mouse') canvas.style.cursor = pick(event) ? 'pointer' : 'grab';
      return;
    }
    const dx = event.clientX - grab.x;
    const dy = event.clientY - grab.y;
    if (Math.hypot(dx, dy) > 5) grab.moved = true;
    if (!grab.moved) return;
    if (grab.action === 'timer') setTimer(Math.round((grab.timer + (dx - dy) * 1.2) / 10) * 10);
    if (grab.action === 'power') setPower(clamp(Math.round(grab.power + (dx - dy) / 45), 0, POWERS.length - 1));
  });

  const release = (event) => {
    if (!grab) return;
    const { action, moved } = grab;
    grab = null;
    studio.controls.enabled = true;
    canvas.style.cursor = 'grab';
    if (moved || event.type === 'pointercancel') return;
    if (action === 'door') setDoor(!state.doorOpen);
    if (action === 'start') toggleStart();
    if (action === 'timer') setTimer(state.timer >= TIMER_MAX ? 0 : state.timer + 30);
    if (action === 'power') setPower((state.power + 1) % POWERS.length);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  /* ---------- Boucle ---------- */

  const steamOrigin = new THREE.Vector3();
  let zapTimer = 0;
  let intro = reducedMotion ? 1 : 0;

  function drawDisplay(now) {
    const blink = now % 1000 < 500;
    const watts = String(POWERS[state.power]);
    if (state.blackout > 0) {
      microwave.display.draw('', false, '', false);
    } else if (state.message) {
      microwave.display.draw(state.message, false, watts);
    } else if (state.timer > 0) {
      const seconds = Math.ceil(state.timer);
      const text = `${Math.floor(seconds / 60)}${String(seconds % 60).padStart(2, '0')}`;
      microwave.display.draw(text, !state.running || blink, watts);
    } else {
      const date = new Date();
      const text = `${date.getHours()}`.padStart(2) + `${date.getMinutes()}`.padStart(2, '0');
      microwave.display.draw(text, blink, watts);
    }
  }

  function cook(dt) {
    const ratio = POWERS[state.power] / POWERS[POWERS.length - 1];
    state.timer = Math.max(0, state.timer - dt * TIME_SCALE);
    if (state.food === 'fourchette') {
      state.arcTime += dt;
      if (state.arcTime > FORK_DELAY) tripBreaker();
      return;
    }
    if (state.food) {
      state.heat += dt * TIME_SCALE * HEAT_PER_SECOND * ratio;
      state.warmth = Math.min(1, Math.max(state.warmth, state.heat));
      foods[state.food].setHeat(state.heat);
    }
    if (state.timer === 0) finish();
  }

  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    const ease = (rate) => 1 - Math.exp(-dt * rate);

    const cooking = state.running && microwave.isDoorShut();
    if (cooking) cook(dt);
    else state.warmth *= Math.exp(-dt * 0.06);

    if (state.blackout > 0) {
      state.blackout -= dt;
      if (state.blackout <= 0) {
        state.message = 'ERR';
        syncControls();
      }
    }

    const arcing = cooking && state.food === 'fourchette' && state.arcTime > 0.7;
    if (arcing) {
      zapTimer -= dt;
      if (zapTimer <= 0) {
        zapTimer = 0.05 + Math.random() * 0.09;
        sound.zap();
      }
    }

    const ajar = !microwave.isDoorShut();
    let light = 0;
    if (cooking) light = 10000 + 12000 * (POWERS[state.power] / 900);
    else if (ajar && !state.running) light = 5200;
    if (state.blackout > 0) light = 0;
    state.light += (light - state.light) * ease(state.blackout > 0 ? 30 : 8);
    const flicker = !arcing ? 1 : reducedMotion ? 0.4 : 0.12 + Math.random() ** 2 * 0.9;

    const dark = cooking || state.blackout > 0;
    state.mood += ((dark ? 1 : 0) - state.mood) * ease(dark ? 2.6 : 3.4);
    studio.setMood(state.mood);

    state.plateSpeed += ((cooking ? 0.95 : 0) - state.plateSpeed) * ease(3);
    microwave.update(dt, {
      timer: state.timer,
      powerIndex: state.power,
      plateSpeed: state.plateSpeed,
      light: state.light * flicker,
      arcing,
      backlight: state.blackout > 0 ? 0 : state.mood,
    });

    if (state.food) {
      const food = foods[state.food];
      if (state.foodAge < 1) {
        state.foodAge = Math.min(1, state.foodAge + dt / 0.55);
        dropIn(food.group, state.foodAge);
      }
      food.update(dt, cooking);
      steamOrigin.copy(microwave.dish.position);
      steamOrigin.y += food.steamY;
    }
    const steaming = state.food && state.food !== 'fourchette' ? smoothstep(state.warmth, 0.35, 0.9) : 0;
    steam.update(dt, {
      rate: steaming * (ajar ? 13 : 4),
      origin: steamOrigin,
      burnt: smoothstep(state.heat, 1.4, 2),
      escape: ajar,
    });
    arcs.update(dt, arcing, foods.fourchette.tips);

    if (intro < 1) {
      intro = Math.min(1, intro + dt / 2.2);
      studio.turntable.rotation.y = -2.3 * (1 - intro) ** 4;
    } else if (state.rotating) {
      studio.turntable.rotation.y -= dt * 0.28;
    }

    drawDisplay(now);
    studio.render();
  }

  // Compile les shaders avant d'afficher quoi que ce soit, pour une entrée sans à-coup.
  await studio.prepare();
  setDoor(true);
  syncControls();
  setStatus('Choisissez un plat, ou cliquez sur la porte et les boutons.');
  document.body.classList.add('ready');
  last = performance.now();
  requestAnimationFrame(frame);
}

init().catch((error) => {
  console.error(error);
  setStatus('Le micro-ondes n’a pas pu se charger. Vérifiez votre connexion, puis rechargez la page.');
});
