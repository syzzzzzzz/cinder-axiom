// Cold-check a pending host PHS3. No seeds, input history or pre-restore simulation steps.
const { readFileSync } = require('node:fs');
const { restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');
const { takeAscension } = require('../.test-build/gameplay/Ascension');
(async () => {
  const { d } = await restoreDungeonFrame(readFileSync(process.argv[2]));
  const a = d.run.ascension, offers = [...a.offers], slot = d.wizard.wands.selected, state = d.run.state;
  if (state !== 'ascend' || !takeAscension(d, 0)) throw new Error('No pending offer');
  const after = {state:d.run.state,charge:a.charge,level:a.level,owned:a.owned,duplicate:takeAscension(d,0)};
  console.log(JSON.stringify({warmupTicks:0,inputHistory:0, state, slot, offers, after}));
})().catch(error => { console.error(error); process.exitCode = 1; });
