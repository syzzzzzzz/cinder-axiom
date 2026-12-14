import './style.css';
import './ui/lore-overlay.css';
import './game/BrowserStencil';
import { GameApp } from './game/GameApp';
import { version } from '../package.json';
import './ui/alchemy-ui.css';

const release = document.getElementById('releaseVersion');
if (release) release.textContent = 'v' + version;
document.title = '熔序 / Cinder Axiom v' + version;
new GameApp();
