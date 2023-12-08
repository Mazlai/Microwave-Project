import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, iw / ih, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ canvas });
const light = new THREE.PointLight(0xffff);
scene.background = new THREE.Color('#D5FED4');

const controls = new OrbitControls( camera, renderer.domElement );
const loader = new GLTFLoader();
let mesh;

loader.load('./microwave_xyz_school_homework/scene.gltf', (gltfScene) => {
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

camera.position.set(0, 100, 700);
light.position.set(0, 100, 1);
controls.update();

renderer.domElement.addEventListener('mousedown', () => {  
  renderer.domElement.style.cursor = 'grab';
});

// Réactiver les contrôles lors du relâchement du clic
renderer.domElement.addEventListener('mouseup', () => {  
  renderer.domElement.style.cursor = 'auto'; // ou tout autre style par défaut que vous souhaitez
});

function animate() {
  requestAnimationFrame(animate);
  controls.update();

  renderer.render(scene, camera);
}

function handleWindowResize() {
  // Mettre à jour les dimensions de la caméra et du rendu lors du redimensionnement de la fenêtre
  iw = window.innerWidth;
  ih = window.innerHeight;

  camera.aspect = iw / ih;
  camera.updateProjectionMatrix();

  renderer.setSize(iw, ih);
}

// Ajouter un écouteur d'événement pour redimensionner la fenêtre
window.addEventListener('resize', handleWindowResize);

animate();
