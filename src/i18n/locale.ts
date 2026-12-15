export type Locale = 'zh-CN' | 'en';

export function readLocale(search: string): Locale {
  return new URLSearchParams(search).get('lang') === 'en' ? 'en' : 'zh-CN';
}

export const locale = readLocale(typeof location === 'undefined' ? '' : location.search);
export const english = locale === 'en';
