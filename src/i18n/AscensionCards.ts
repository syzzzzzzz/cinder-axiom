import { english } from './locale';

const cards: Readonly<Record<string, readonly [string, string]>> = {
  'portable-welder': ['Portable Welder', 'Swap structural parts and fit saved rigs away from a workshop.'],
  double: ['Double Volley', 'One bolt or fireball now fires a pair for the same charge.'],
  pyre: ['Funeral Pyre', 'Fallen enemies burst into flame and hit nearby enemies.'],
  circuit: ['Arc Circuit', 'Bolts and fireballs arc through water or metal to wet enemies.'],
  hammer: ['Hammerhead', 'Faster bolts and fireballs knock foes back. Bolts also crack fragile masonry.'],
  slick: ['Oil Slick', 'Rolling leaves oil behind you. Ignite it to cut off pursuers.'],
  rapid: ['Overdrive', 'Hold fire to shoot bolts or fireballs faster at double the charge cost.'],
  pierce: ['Piercing Bolt', 'Bolts travel through enemies until they strike a wall.'],
  tar: ['Tar Snare', 'Bolts coat enemies in sticky tar. Follow with a fireball.'],
  siphon: ['Soul Reload', 'A kill refills the held combat weapon and clears its firing delay.'],
  mint: ['Transmute Gold', 'Gain 35 gold for the next workshop.'],
  heal: ['Reforge Life', 'Immediately restore all missing health.'],
  reload: ['Instant Recharge', 'Restore thrust and recharge every wand.'],
};
const zh = { held:'手中生效', global:'所有流派', other:'适配槽 ', future:'需换装' };
const en = { held:'In hand', global:'All builds', other:'Slot ', future:'After regear' };
export function cardFitLabel(fit: { scope:keyof typeof zh; slot?:number }) {
  return (english ? en : zh)[fit.scope] + (fit.slot ?? '');
}
export function cardCopy(card: {id:string; title:string; description:string}): readonly [string, string] {
  return (english && cards[card.id]) || [card.title,card.description];
}
