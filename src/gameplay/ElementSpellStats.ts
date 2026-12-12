/** SI-style tuning for game projectiles (seconds, pixels per second, degrees). */
function tuning(mana: number, delay: number, spread: number, speed: number, damage: number, range: number) {
  return { mana, delay, spread, speed, damage, range };
}
export const ELEMENT_STATS = {
  THERMITE_LANCE: tuning(34, 0.42, 2, 260, 18, 176),
  CRYO_JET: tuning(18, 0.14, 8, 190, 6, 46),
  TAR_WEB: tuning(22, 0.28, 12, 175, 4, 90),
  ETHER_BOMB: tuning(26, 0.35, 5, 165, 5, 122),
  MUD_GLOB: tuning(16, 0.22, 4, 185, 8, 112),
  PRISM_BEAM: tuning(30, 0.30, 0, 0, 22, 240),
};
export type ElementId = keyof typeof ELEMENT_STATS;
export const ELEMENT_IDS = Object.freeze(Object.keys(ELEMENT_STATS) as ElementId[]);
export const isElement = (id: string): id is ElementId =>
  Object.prototype.hasOwnProperty.call(ELEMENT_STATS, id);
