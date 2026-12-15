import { present } from './DialogueView';
import { endingScript,endingRecord } from '../lore/EndingScripts';
import { english } from '../i18n/locale';
import { local } from '../lore/ClueChainRegistry';
import type { EndingId } from '../gameplay/Endings';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { ALL_PARTS as PARTS, SLOTS } from '../gameplay/ModularWeapons';
import { PROJECTILE_NAMES } from '../gameplay/WandCatalog';
import { endingCanvas } from './EndingCanvas';
import './ending-sequence.css';

type Choice = 'again' | 'menu' | 'continue';
const chapters = {
  ending_ascend: {
    title: local('带着火种升井', 'Carry the ember home'),
    stamp: local('火种保管人', 'EMBER KEEPER'),
    text: local('提灯第一次照见了霜。地表的孩子伸出手，掌心捧住了井下三百年里第一个清晨。',
      'Frost caught the lamplight. A child held out both hands to the first dawn in three hundred years.'),
  },
  ending_abyss_conqueror: {
    title: local('坠入无尽深渊', 'Into the endless deep'),
    stamp: local('深渊征服者', 'ABYSS CONQUEROR'),
    text: local('最后一枚磁针指向你的胸口。你在铜牌上刻下归路，留给下一位听见地心跳动的人。',
      'The last compass points to your heart. You etch the way home for the next soul to hear the earth beating.'),
  },
  ending_true_axiom: {
    title: local('熔序真解', 'The Cinder Axiom'),
    stamp: local('观测者全知协议', 'OBSERVER PROTOCOL'),
    text: local('六场交会，炉心显出一座城。先民把地表的冬天锁进井下，每一次取暖，都把寒潮推给更深的一层。' +
      '你将最后一条回路接回地表。今夜，所有人分担同一场雪。',
      'Six fields reveal a city. The founders buried winter here. Every hearth drove the cold one level deeper. ' +
      'You close the circuit to the surface. Tonight everyone shares the same snow.'),
  },
};

function weapon(d: DungeonLab) {
  const w = d.wizard.wands.slots[d.wizard.wands.selected] ?? d.wizard.wands.slots[0];
  if (!w) return '—';
  const rig = w.rig;
  if (rig) return SLOTS.map(slot => {
    const id = rig[slot];
    return id ? english ? id : PARTS[id].name : '—';
  }).join(' · ');
  return english ? w.projectile + ' · ' + w.modifier : PROJECTILE_NAMES[w.projectile] + ' · ' + w.name;
}

export function showEnding(d: DungeonLab, id: EndingId, choose: (action: Choice) => void) {
  const card = document.createElement('dialog');
  card.id = 'endingSequence';
  card.dataset.ending = id;
  card.setAttribute('aria-labelledby', 'endingTitle');
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const body = document.createElement('section');
  const line = (tag: string, text: string) => {
    const el = document.createElement(tag);
    el.textContent = text;
    body.append(el);
    return el;
  };
  const chapter = chapters[id];
  line('strong', chapter.stamp);
  line('h2', chapter.title).id = 'endingTitle';
  line('p', chapter.text);
  const run = d.run.summary();
  const k = d.runKillKinds;
  const ratio = run.kills ? Math.round(100 * (k.chain + k.breach + k.backdraft) / run.kills) : 0;
  const time = Math.floor(run.seconds / 60) + ':' + String(run.seconds % 60).padStart(2, '0');
  line('output', 'Depth ' + run.floor + '   ·   ' + time + local('   ·   物理击杀 ', '   ·   Field kills ') + ratio + '%');
  line('small', weapon(d));
  line('div', '').id = 'endingRewards';
  const actions = document.createElement('footer');
  let done = false;
  function settle(choice: Choice) {
    if (done) return;
    done = true;
    stop();
    card.close();
    card.remove();
    document.dispatchEvent(new Event('cinder:cast-entry'));
    choose(choice);
  }
  function action(id: string, text: string, choice: Choice) {
    const button = document.createElement('button');
    button.id = id;
    button.type = 'button';
    button.textContent = text;
    button.onclick = ev => { ev.stopPropagation(); settle(choice); };
    actions.append(button);
  }
  action('endingAgain', local('再来一局', 'New run'), 'again');
  action('endingMenu', local('返回主菜单', 'Main menu'), 'menu');
  if (id !== 'ending_true_axiom') action('endingContinue', local('继续深入深渊', 'Descend'), 'continue');
  card.oncancel = ev => { ev.preventDefault(); settle('menu'); };
  card.onpointerdown = ev => ev.stopPropagation();
  body.append(actions);
  card.append(canvas, body);
  document.body.append(card);
  card.showModal();
  const stop = endingCanvas(canvas, id);
  card.classList.add('playing');
  present(endingScript(id,endingRecord(d),english),()=>{
    card.classList.remove('playing');
    actions.querySelector('button')?.focus({preventScroll:true});
  });
}
