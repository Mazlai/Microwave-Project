![microonde_threejs](https://github.com/user-attachments/assets/e93be7c8-38b3-44a0-8f7b-254505f8f387)

# Micro-ondes 3D avec Three.js | ![Three.js](https://img.shields.io/badge/Three.js-000000?logo=three.js&logoColor=white&style=flat-square)

Un micro-ondes rétro en 3D qui fonctionne vraiment, directement dans le navigateur.

## Fonctionnalités
- Tourner autour du micro-ondes, zoomer, lancer ou arrêter la rotation automatique.
- Ouvrir la porte, tourner la minuterie et la puissance, appuyer sur Départ : sur le modèle 3D ou avec le clavier à touches.
- Trois plats à réchauffer : pizza, pop-corn… et une fourchette, à vos risques et périls.
- Quatre finitions : noyer, émail tomate, inox brossé et Formica 1958.
- La pièce s'assombrit pendant la cuisson ; sons, vapeur et fumée selon le temps de cuisson.

## Lancer le projet
Les modules JavaScript ne se chargent pas en ouvrant `index.html` par double-clic : il faut un petit serveur local.

```bash
python -m http.server 8000
```

Puis ouvrez http://localhost:8000. Une connexion internet est nécessaire (Three.js et la police sont chargés en ligne).

## Organisation du code
| Fichier | Rôle |
| --- | --- |
| `js/main.js` | État du micro-ondes, commandes, boucle d'animation |
| `js/microwave.js` | Chargement du modèle, matériaux, pièces mobiles |
| `js/textures.js` | Textures dessinées par code, finitions, afficheur |
| `js/studio.js` | Caméra, lumières, socle, post-traitement |
| `js/food.js` | Les plats et leur cuisson |
| `js/effects.js` | Vapeur, fumée, arcs électriques |
| `js/sound.js` | Sons synthétisés avec Web Audio |

Pour ajouter une finition, il suffit d'une entrée dans `FINISHES` (`js/textures.js`).

## Crédits
Modèle 3D : [Microwave [XYZ School Homework]](https://sketchfab.com/3d-models/microwave-xyz-school-homework-6e4cc39012504c99b7841314f2218e0e) par [Maria Savelyeva](https://sketchfab.com/erinsavel), sous licence [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Matériaux, boutons et animations ont été modifiés.

## Contribuer
Les contributions sont les bienvenues ! Forkez le projet et proposez vos améliorations.  

🎉 Découvrez le micro-ondes en action et amusez-vous !
