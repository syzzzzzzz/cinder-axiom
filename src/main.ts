import './style.css';
import './ui/lore-overlay.css';
import './physics/BrowserStencil';
import { GameApp } from './game/GameApp';
import { version } from '../package.json';

const release = document.getElementById('releaseVersion');
if (release) release.textContent = 'v' + version;
document.title = 'MiniNoita v' + version + ' · 像素沙盒';
new GameApp();
