import { localizeShell } from './i18n/boot';
import './style.css';
import './ui/lore-overlay.css';
import './game/BrowserStencil';
import { prepareBrowserPhysics } from './game/BrowserThermal';
import { GameApp } from './game/GameApp';
import { version } from '../package.json';
import './ui/alchemy-ui.css';

localizeShell();
const release = document.getElementById('releaseVersion');
if (release) release.textContent = 'v' + version;
document.title = '熔序 / Cinder Axiom v' + version;
void prepareBrowserPhysics().then(() => new GameApp());
