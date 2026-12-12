import type { Enemy } from './EnemyBody';
import type { EnemyKind as Kind } from './WorldGen';
const art: Record<Kind, string[]> = {
  ARC_DRONE:['cc......cc','aaacccbaaa','..abbcba..','...aooa...','....cb....','...c..c...','..c....c..'],
  GAS_STALKER:['...aaa...','..abbba..','.acbboca.','abbcbbbba','.aabbbba.','..ababa..','.ab...ba.','aa.....aa'],
  ICE_CHARGER:['b........bbb','ab......bcca','aabccccbcoaa','.abbcccbbbba','..abbbbbbaa.',
    '..acbbbcaa..','.aba..aba...','aaa...aaa...'],
  PRISM_TURRET:['.....c.....','....cbc....','...cbbbc...','..cbccbbc..','.cbccocbbc.','..cbccbbc..','...cbbbc...',
    '....aaa....','....aba....','...ababa...','..accbcca..','.aaaaaaaaa.'],
  CRYSTAL_SPIRIT:['...cc...','..cbbc..','.cbccbc.','cbbocbbc','.cbbcbc.','..cbbc..','...cc...','..c..c..','.c....c.'],
  MASON_GOLEM: [
    '....aaaa....','...acbcca...','...abooaa...','..aabbbbaa..','aabccccccbaa','abbbabbbabba','acbaabbbabca',
    'aabaacccabaa','....abba....','...abaaaba..','...abbaaba..','..accaaacca.','..aaaaaaaaa.',
  ],
  FROST_MOTH: ['a.........a','acb.....bca','accc.a.ccca','.bbbcocbbb.','..accbccca.','..ab.b.ba..','.....a.....'],
  ACID_CARRIER: ['....ccc....','...bcccb...','..bcccccb..','.abcccccbba','abbbaabbboa','abbbaaaabbb','.aabaabaab.',
    'aa.aa.aa.aa'],
  MIST_DAMPENER: ['..aaaa..', '.abbcba.', 'abcoocba', 'acbbbbca', '.abbbba.', '..acba..', '.abbaab.', 'aa....aa'],
  OIL_SLIME: ['..aaaa..', '.abbbba.', 'abbbbboa', 'abbobbba', 'abbbbcca', '.accccaa', 'aa....aa'],
  FIRE_WISP: ['...a...', '..aba..', '.abb.a.', 'abbcbba', 'aboobba', '.abbba.', '..a.a..'],
  STONE_TURRET: [
    '..aaaaaa..',
    '.abbbbcba.',
    '.abcccbba.',
    'aaaoooaaaa',
    'abbbbbbbba',
    '.abbbbcba.',
    '..acccca..',
    '..abbbba..',
    '.abccbbba.',
    '.abbbbcca.',
    'aabbbbbbaa',
    'aaaaaaaaaa',
  ],
  POWDER_BEETLE: ['..a..a..', '.abbbba.', 'abccbcba', 'abbccbbo', '.abbbba.', 'aa.aa.aa'],
};
const colors: Record<Kind, string[]> = {
  ARC_DRONE:['#203a58','#639fbd','#79eaff','#ffffff'],
  GAS_STALKER:['#243226','#356241','#9fc741','#ffd85e'],
  ICE_CHARGER:['#304661','#67859e','#b8e8ef','#fcce80'],
  PRISM_TURRET:['#382d5f','#775ba3','#bc99ff','#dcffef'],
  CRYSTAL_SPIRIT:['#292345','#725ea1','#a8beff','#edffec'],
  MASON_GOLEM: ['#403c3b', '#8c6247', '#b18d68', '#ffb665'],
  FROST_MOTH: ['#394267', '#639bb8', '#97e5ef', '#f3eecb'],
  ACID_CARRIER: ['#323936', '#66804f', '#b3db58', '#faad54'],
  MIST_DAMPENER: ['#275562', '#4c9cbb', '#9be9e1', '#ffecc4'],
  OIL_SLIME: ['#443248', '#745886', '#ab854e', '#f4df88'],
  FIRE_WISP: ['#d44a46', '#ff9e43', '#fff39c', '#ffeac9'],
  STONE_TURRET: ['#434456', '#777d86', '#a9b2aa', '#ff6953'],
  POWDER_BEETLE: ['#4b3644', '#91705f', '#d74f48', '#fff59d'],
};

/** Draw world-space sprites before projectiles, pickups, and warning overlays. */
export function drawEnemySprites(ctx: CanvasRenderingContext2D, t: number, mobs: readonly Enemy[]) {
  for (const e of mobs) {
    const a = art[e.kind],
      pal = colors[e.kind];
    if (e.elite) {
      ctx.save();
      ctx.translate(Math.floor(e.x), Math.floor(e.y));
      ctx.strokeStyle = 'rgba(209,113,255,.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(
        e.width / 2,
        e.height / 2,
        e.width / 2 + 2,
        e.height / 2 + 2 + Math.sin(t * 0.1),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.scale(e.width / a[0].length, e.height / a.length);
    }
    a.forEach((line, y) => {
      for (let x = 0; x < line.length; x++) {
        const i = 'abco'.indexOf(line[x]);
        if (i < 0) continue;
        ctx.fillStyle = e.flash
          ? '#fff4da'
          : (e.fuse >= 0 || e.charge > 0) &&
              i === 2 &&
              Math.floor(e.tick / (e.fuse >= 0 ? Math.max(2, Math.ceil(e.fuse / 14)) : 4)) % 2
            ? '#fff190'
            : e.stains.brittleTicks && i === 2 ? '#a8e7ef'
            : e.stains.tarTicks && i === 1 ? '#422e29' : pal[i];
        ctx.fillRect(
          (e.elite ? 0 : Math.floor(e.x)) + (e.lastSide === -1 ? line.length - 1 - x : x),
          (e.elite ? 0 : Math.floor(e.y)) + y,
          1,
          1,
        );
      }
    });
    if (e.charge && (e.kind === 'MASON_GOLEM' || e.kind === 'FROST_MOTH' || e.kind === 'ACID_CARRIER')) {
      const x = e.elite ? 0 : Math.floor(e.x), y = e.elite ? 0 : Math.floor(e.y);
      if (e.kind === 'MASON_GOLEM') {
        const hand = x + (e.lastSide > 0 ? 9 : -2), lift = Math.floor(e.charge / 12);
        ctx.fillStyle = '#a97049'; ctx.fillRect(hand, y + 1 - lift, 5 + lift, 4 + lift);
        ctx.fillStyle = '#e2aa72'; ctx.fillRect(hand + 1, y + 1 - lift, 3, 1);
      } else if (e.kind === 'FROST_MOTH') {
        ctx.fillStyle = e.charge % 6 < 3 ? '#bcfbff' : '#61aacb';
        ctx.fillRect(x - 1, y + 1, 4, 2); ctx.fillRect(x + 8, y + 1, 4, 2);
      } else {
        const swell = Math.floor(e.charge / 12);
        ctx.fillStyle = e.charge % 8 < 4 ? '#d0f96d' : '#76b446';
        ctx.fillRect(x + 3 - swell, y - swell, 5 + 2 * swell, 4 + swell);
      }
    }
    if (e.elite) ctx.restore();
  }
}
