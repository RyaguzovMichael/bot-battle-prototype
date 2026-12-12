import './style.css';

const app = document.querySelector<HTMLDivElement>('#app');

if (app) {
  app.innerHTML = `
    <div class="placeholder">
      <h1>Battler Proto</h1>
      <p>Base web project is ready.</p>
    </div>
  `;
}
