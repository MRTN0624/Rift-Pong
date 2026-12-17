import { WebSocketClient } from './network/WebSocketClient.js';
import { SettingsManager } from './settings/SettingsManager.js';
import { SettingsScene } from './scenes/SettingsScene.js';
import { SoundManager } from './audio/SoundManager.js';
import { Renderer } from './rendering/Renderer.js';
import { SceneManager } from './core/SceneManager.js';
import { InputManager } from './input/InputManager.js';
import { MenuScene } from './scenes/MenuScene.js';

import { VictoryScene } from './scenes/VictoryScene.js';
import { GameScene } from './scenes/GameScene.js';

const canvas=document.getElementById('rift-pong');
const renderer=new Renderer(canvas);
const scenes=new SceneManager(renderer);
scenes.network = new WebSocketClient();
// Diagnóstico temporal: conexión manual, sin afectar al modo local.
if (process.env.NODE_ENV === 'development') window.riftNetwork = scenes.network;
scenes.sound = new SoundManager();
scenes.settings = new SettingsManager(scenes.sound);
window.addEventListener('pointerdown', () => scenes.sound.unlock(), true);
window.addEventListener('keydown', () => scenes.sound.unlock(), true);
const input=new InputManager(canvas,p=>scenes.press(p));
document.addEventListener('contextmenu',event=>event.preventDefault());
scenes.register('MenuScene',()=>new MenuScene(renderer,scenes));
scenes.register('GameScene',()=>new GameScene(renderer,scenes,input));
scenes.register('VictoryScene',()=>new VictoryScene(renderer,scenes,input));
scenes.register('SettingsScene',()=>new SettingsScene(renderer,scenes));
scenes.start('MenuScene');
let previous=null;
function frame(time) {
    const delta=previous===null?0:Math.min(time-previous,50);
    previous=time;
    scenes.update(time,delta,input.pointer);
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);