import { Renderer } from './rendering/Renderer.js';
import { SceneManager } from './core/SceneManager.js';
import { InputManager } from './input/InputManager.js';
import { MenuScene } from './scenes/MenuScene.js';

import { VictoryScene } from './scenes/VictoryScene.js';
import { GameScene } from './scenes/GameScene.js';

const canvas=document.getElementById('rift-pong');
const renderer=new Renderer(canvas);
const scenes=new SceneManager(renderer);
const input=new InputManager(canvas,p=>scenes.press(p));
document.addEventListener('contextmenu',event=>event.preventDefault());
scenes.register('MenuScene',()=>new MenuScene(renderer,scenes));
scenes.register('GameScene',()=>new GameScene(renderer,scenes,input));
scenes.register('VictoryScene',()=>new VictoryScene(renderer,scenes,input));
scenes.start('MenuScene');
let previous=null;
function frame(time) {
    const delta=previous===null?0:Math.min(time-previous,50);
    previous=time;
    scenes.update(time,delta,input.pointer);
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
