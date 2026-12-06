import './style.css';
import { Game } from './game/game.js';
import { audio } from './audio/audio.js';

// unlock audio on the first gesture (browser policy)
const unlock = () => {
  audio.init();
  audio.resume();
  window.removeEventListener('pointerdown', unlock);
  window.removeEventListener('keydown', unlock);
};
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

window.addEventListener('DOMContentLoaded', () => {
  window.game = new Game();
});

// keep the page from scrolling / zooming on mobile
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1) e.preventDefault();
}, { passive: false });
