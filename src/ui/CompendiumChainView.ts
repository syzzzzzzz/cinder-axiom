import { BIOMES, BIOME_IDS, type BiomeId } from '../gameplay/Biomes';
import { english } from '../i18n/locale';
import { readClues } from '../lore/ClueChainBonuses';
import { chains, evidenceText, families, local } from '../lore/ClueChainRegistry';
import './investigation.css';

const labels = ['Mines', 'Flooded', 'Acid Caverns', 'Foundry', 'Frozen Vault', 'Mirror Hall'];

export function renderChains(host: HTMLElement) {
  const counts = readClues();
  const panel = document.createElement('div');
  panel.className = 'clue-sheet';
  const menu = document.createElement('nav');
  const reader = document.createElement('section');
  reader.tabIndex = 0;
  const select = (biome: BiomeId) => {
    for (const b of menu.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.biome === biome));
    reader.replaceChildren();
    reader.scrollTop = 0;
    for (const chain of chains[biome]) {
      const card = document.createElement('details');
      card.dataset.chain = chain.id;
      const n = counts[chain.id] ?? 0;
      const bar = document.createElement('summary');
      const dots = document.createElement('span');
      dots.className = 'clue-dots';
      dots.setAttribute('aria-label', n + ' / 4');
      for (let i = 0; i < 4; i++) {
        const dot = document.createElement('i');
        dot.classList.toggle('discovered', i < n);
        dots.append(dot);
      }
      bar.append(chain.title, dots);
      const family = families[chain.family][english ? 1 : 0];
      const perk = document.createElement('strong');
      perk.textContent = (n === 4 ? '✓ ' : '◇ ') + family + ' +10%';
      bar.append(perk);
      card.append(bar);
      for (const [i, id] of chain.nodes.entries()) {
        const row = document.createElement('p');
        row.textContent = (i + 1) + ' · ' + (i < n ? evidenceText(id) : local('未发现', 'Unseen'));
        row.classList.toggle('unknown', i >= n);
        card.append(row);
      }
      const note = document.createElement('p');
      note.textContent = n === 4
        ? local('该生态对应伤害 +10%，同类不叠加。', 'Matching damage in this biome +10%. Does not stack.')
        : local('读碑、救援、开启密库或环境击杀生态生物。', 'Read plaques, rescue miners, open vaults or land field kills.');
      card.append(note);
      reader.append(card);
    }
  };
  for (const [i, id] of BIOME_IDS.entries()) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.biome = id;
    b.textContent = local(BIOMES[id].name, labels[i]);
    b.onclick = () => select(id);
    menu.append(b);
  }
  panel.append(menu, reader);
  host.replaceChildren(panel);
  select('MINES');
}
