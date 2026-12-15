import { english, locale } from './locale';
import { term } from './messages';

/** Translate static markup once, before any player-entered values or runtime messages exist. */
export function localizeShell() {
  document.documentElement.lang = locale;
  if (english) {
    const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
      const text = n.nodeValue ?? '', key = text.trim();
      const label = term(key);
      if (label !== key) n.nodeValue = text.replace(key, label);
    }
    for (const name of ['aria-label', 'placeholder', 'title']) {
      for (const node of document.querySelectorAll('[' + name + ']')) {
        node.setAttribute(name, term(node.getAttribute(name)!));
      }
    }
  }
  const language = document.createElement('button');
  language.type = 'button';
  language.id = 'menuLanguage';
  language.lang = english ? 'zh-CN' : 'en';
  language.textContent = english ? '简体中文' : 'English';
  language.onclick = () => {
    const url = new URL(location.href);
    if (english) url.searchParams.delete('lang');
    else url.searchParams.set('lang', 'en');
    location.assign(url.href);
  };
  document.getElementById('hubUtilityClose')?.before(language);
}
