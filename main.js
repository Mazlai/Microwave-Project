const colorButton = document.getElementById('rotate-button');
let isButtonClicked = false;

colorButton.addEventListener('click', () => {
  // Basculez l'état du clic
  isButtonClicked = !isButtonClicked;

  // Changez la couleur de fond en fonction de l'état du clic
  if (isButtonClicked) {
    colorButton.style.backgroundColor = '#e57c7c';
  } else {
    colorButton.style.backgroundColor = '#B0E57C';
  }
});