import Phaser from 'phaser';

import { MenuScene } from './scenes/MenuScene.js';
import { GameScene } from './scenes/GameScene.js';
import { VictoryScene } from './scenes/VictoryScene.js';

// Evita que el clic derecho abra el menú contextual en cualquier zona de la web.
document.addEventListener('contextmenu', (event) => {
    event.preventDefault();
});

const config = {
    type: Phaser.AUTO,
    // Coordenadas logicas del juego: las escenas no cambian.
    width: 1600,
    height: 1200,

    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
    },

    render: {
        antialias: true,
        pixelArt: false,
        roundPixels: false
    },

    physics: {
        default: 'arcade',
        arcade: {
            gravity: { y: 0 }
        }
    },

    scene: [MenuScene, GameScene, VictoryScene]
};

const game = new Phaser.Game(config);