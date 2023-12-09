import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Variables globales de la fenêtre
const canvas = document.getElementById('canvas');
canvas.width = window.innerWidth;
canvas.height = window.innerHeight;
let iw = canvas.width;
let ih = canvas.height;

// Variables globales des fonctionnalités
const rotateButton = document.getElementById('rotate-button');
let isRotationEnabled = true;

// Variables globales de Three.js
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, iw / ih, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ canvas });
const light = new THREE.PointLight(0xffff);
scene.background = new THREE.Color('#D5FED4');
const controls = new OrbitControls( camera, renderer.domElement );
const loader = new GLTFLoader();
let mesh;

//Permet de faire charger le modèle 3D associé à ses caractéristiques
loader.load('./microwave-model/scene.gltf', (gltfScene) => {
  mesh = gltfScene.scene; 

  mesh.traverse((child) => {
    // Vérifier si l'objet a un matériau
    if (child.isMesh) {
      // Autres caractéristiques du matériau
      child.material.roughness = 0.5; // Valeur entre 0 (lisse) et 1 (rugueux)
      child.material.metalness = 0.5; // Valeur entre 0 (non métallique) et 1 (métallique)
    }
  });
  scene.add(light);
  scene.add(mesh);
});

//Position de la caméra et de la lumière
camera.position.set(0, 100, 700);
light.position.set(0, 100, 1);
controls.update();

// Permet de faire bouger la caméra avec la souris
renderer.domElement.addEventListener('mousedown', () => {  
  renderer.domElement.style.cursor = 'grab';
});

// Permet de réinitialiser le curseur lors de l'arrêt de l'interaction
renderer.domElement.addEventListener('mouseup', () => {  
  renderer.domElement.style.cursor = 'auto'; // ou tout autre style par défaut que vous souhaitez
});

rotateButton.addEventListener('click', () => {
  isRotationEnabled = !isRotationEnabled;
});

// Fonction contrôlant l'animation
function animate() {
  requestAnimationFrame(animate);

  if (isRotationEnabled && mesh) {
    mesh.rotation.y -= 0.001;
  }

  controls.update();
  renderer.render(scene, camera);
}

// Fonction ajustant le responsive du modèle à l'écran
function handleWindowResize() {
  // Mettre à jour les dimensions de la caméra et du rendu lors du redimensionnement de la fenêtre
  iw = window.innerWidth;
  ih = window.innerHeight;

  camera.aspect = iw / ih;
  camera.updateProjectionMatrix();

  renderer.setSize(iw, ih);
}

// Ajustement du responsive du modèle à l'écran
window.addEventListener('resize', handleWindowResize);

animate();
