import { bestiary } from './Bestiary';
import { labels } from './Labels';
import { workbench } from './Workbench';
import { english } from './locale';

// Source strings are the zh-CN dictionary keys. Never run player names, seeds or recipes through this map.
const dictionary = { ...bestiary, ...labels, ...workbench };
export type Message = keyof typeof dictionary;
export function t(key: Message) {
  return english ? dictionary[key] : key;
}

/** Display-only lookup for names supplied by gameplay data. Unknown terms retain their source text. */
export function term(value: string) {
  return english && Object.hasOwn(dictionary, value) ? dictionary[value as Message] : value;
}
