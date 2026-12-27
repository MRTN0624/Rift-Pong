import { WebSocketClient } from './network/WebSocketClient.js';
import { RoomApiClient } from './network/RoomApiClient.mjs';
import { LobbyClient } from './network/LobbyClient.mjs';
import { SettingsManager } from './settings/SettingsManager.js';
import { SettingsScene } from './scenes/SettingsScene.js';
import { SoundManager } from './audio/SoundManager.js';
import { Renderer } from './rendering/Renderer.js';
import { SceneManager } from './core/SceneManager.js';
import { InputManager } from './input/InputManager.js';
import { MenuScene } from './scenes/MenuScene.js';
import { OnlineScene } from './scenes/OnlineScene.js';
import { OnlineGameScene } from './scenes/OnlineGameScene.js';
import { OnlineResultScene } from './scenes/OnlineResultScene.js';

import { VictoryScene } from './scenes/VictoryScene.js';
import { GameScene } from './scenes/GameScene.js';

const canvas=document.getElementById('rift-pong');
const renderer=new Renderer(canvas);
const scenes=new SceneManager(renderer);
scenes.network = new WebSocketClient();
scenes.rooms = new RoomApiClient();
let sessionStorageRef;
try { sessionStorageRef = window.sessionStorage; } catch { /* modo privado o almacenamiento bloqueado */ }
scenes.lobby = new LobbyClient(scenes.network, scenes.rooms, { storage: sessionStorageRef });
window.addEventListener('pagehide', () => scenes.lobby.suspend());
window.addEventListener('pageshow', event => {
    if (event.persisted) scenes.lobby.resumeConnection();
});
// Diagnóstico temporal: conexión manual, sin afectar al modo local.
if (process.env.NODE_ENV === 'development') {
    window.riftNetwork = scenes.network;
    window.riftRooms = scenes.rooms;
}
scenes.sound = new SoundManager();
scenes.settings = new SettingsManager(scenes.sound);
window.addEventListener('pointerdown', () => scenes.sound.unlock(), true);
window.addEventListener('keydown', () => scenes.sound.unlock(), true);
const input=new InputManager(canvas,p=>scenes.press(p));
document.addEventListener('contextmenu',event=>event.preventDefault());
scenes.register('MenuScene',()=>new MenuScene(renderer,scenes));
scenes.register('OnlineScene',()=>new OnlineScene(renderer,scenes));
scenes.register('OnlineGameScene',()=>new OnlineGameScene(renderer,scenes,input));
scenes.register('OnlineResultScene',()=>new OnlineResultScene(renderer,scenes,input));
scenes.register('GameScene',()=>new GameScene(renderer,scenes,input));
scenes.register('VictoryScene',()=>new VictoryScene(renderer,scenes,input));
scenes.register('SettingsScene',()=>new SettingsScene(renderer,scenes));
// Los enlaces de invitación abren el formulario con el código preparado.
// No se realiza ninguna petición hasta que el usuario confirme la unión.
const invitationURL = new URL(window.location.href);
const invitationCode = invitationURL.searchParams.get('room');
if (invitationCode !== null) {
    invitationURL.searchParams.delete('room');
    window.history.replaceState(window.history.state, '', invitationURL.href);
    // Una invitación explícita no reutiliza la sesión que puede haber
    // heredado una pestaña abierta desde otra pestaña del mismo origen.
    scenes.lobby.clearSaved();
    scenes.start('OnlineScene', { invitationCode });
} else {
    const saved = scenes.lobby.readSaved();
    if (saved) scenes.start('OnlineScene', { saved });
    else scenes.start('MenuScene');
}
let previous=null;
function frame(time) {
    const delta=previous===null?0:Math.min(time-previous,50);
    previous=time;
    scenes.update(time,delta,input.pointer);
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
