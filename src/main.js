import Phaser from 'phaser';
import './editor/editor.css';
import { TerrainDemoScene } from './scenes/TerrainDemoScene.js';

const gameContainer = document.getElementById('game-container');

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: gameContainer,
  width: gameContainer.clientWidth,
  height: gameContainer.clientHeight,
  backgroundColor: '#1a1a1a',
  scene: [TerrainDemoScene],
  render: {
    pixelArt: false,
    antialias: true,
  },
});

// Keep camera centering aligned with the visible map when the editor resizes.
const observer = new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect;
  if (game.isBooted && width && height) game.scale.resize(width, height);
});
observer.observe(gameContainer);
