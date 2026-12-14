import type { LoreDirector, LoreMessage } from '../lore/LoreDirector';

const displayMs = 450 + 3200 + 850;
const quietMs = 900;
const entryMs = 3000;
const fadeMs = 240;

export class LoreOverlay {
  private readonly root: HTMLElement;
  private readonly entry: HTMLElement;
  private readonly entryDesktop: HTMLElement;
  private readonly entryTouch: HTMLElement;
  private readonly note: HTMLElement;
  private readonly copy: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly plaque: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private until = -Infinity;
  private ready = -Infinity;
  private near = false;
  private entryUntil = -Infinity;
  private entryStarted = false;

  constructor(host: HTMLElement) {
    const make = (tag: string, cls: string, parent: HTMLElement) => {
      const el = host.ownerDocument.createElement(tag);
      el.className = cls;
      parent.appendChild(el);
      return el;
    };
    this.root = make('div', 'lore-overlay', host);
    this.root.style.pointerEvents = 'none';
    const top = make('div', 'lore-top', this.root);
    this.entry = make('div', 'lore-entry', top);
    const heading = make('strong', 'lore-entry-title', this.entry);
    heading.textContent = '出生大厅';
    this.entryDesktop = make('span', 'lore-entry-desktop', this.entry);
    this.entryTouch = make('span', 'lore-entry-touch', this.entry);
    this.note = make('div', 'lore-note', top);
    this.note.setAttribute('role', 'status');
    this.note.setAttribute('aria-live', 'polite');
    this.copy = make('span', 'lore-copy', this.note);
    this.hint = make('span', 'lore-plaque-hint', top);
    this.hint.textContent = '[E] 辨认铭文';
    this.plaque = make('aside', 'lore-plaque', this.root);
    this.title = make('strong', 'lore-title', this.plaque);
    this.body = make('p', 'lore-body', this.plaque);
    this.clear();
  }

  tick(director: LoreDirector, nowMs: number): void {
    if (nowMs >= this.until && !this.note.hidden) this.note.hidden = true;
    if (this.plaqueOpen || nowMs < this.ready) return;
    const event = director.next();
    if (event) this.show(event, nowMs);
  }

  entrance(nearSpawn: boolean, hasLesson: boolean, now: number): void {
    if (!this.entryStarted) {
      this.entryStarted = true;
      if (nearSpawn) {
        this.entryDesktop.textContent = hasLesson
          ? '油火 · 盐水 · 磁铁 · 木撑｜G 灌装 · V 倒 · T 抛 · F 踢 · X 下砸'
          : 'A/D 移动 · W / 空格起跳，长按悬浮 · E 互动';
        this.entryTouch.textContent = hasLesson
          ? '油火 · 盐水 · 磁铁 · 木撑｜试试药瓶、踢击和下砸'
          : '轻点起跳 · 长按悬浮 · 靠近后点「互动」';
        this.entryUntil = now + entryMs;
        this.entry.hidden = false;
        this.entry.dataset.fading = 'false';
      }
    }
    if (!nearSpawn && !this.note.hidden && this.note.dataset.origin === 'start') {
      this.until = Math.min(this.until, now + fadeMs);
      this.note.dataset.origin = 'leaving';
    }
    if (this.entry.hidden) return;
    if (!nearSpawn) this.entryUntil = Math.min(this.entryUntil, now + fadeMs);
    if (now >= this.entryUntil - fadeMs) this.entry.dataset.fading = 'true';
    if (now >= this.entryUntil) this.entry.hidden = true;
  }

  prompt(visible: boolean): void {
    this.near = visible;
    this.hint.hidden = !visible || this.plaqueOpen;
  }

  get plaqueOpen(): boolean {
    return !this.plaque.hidden;
  }

  openPlaque(title: string, body: string): void {
    this.title.textContent = title;
    this.body.textContent = body;
    this.plaque.hidden = false;
    this.note.hidden = true;
    this.hint.hidden = true;
  }

  closePlaque(): void {
    this.plaque.hidden = true;
    this.hint.hidden = !this.near;
  }

  clear(): void {
    this.near = false;
    this.closePlaque();
    this.note.hidden = this.entry.hidden = true;
    this.entryStarted = false;
    this.until = this.ready = this.entryUntil = -Infinity;
  }

  dispose(): void {
    this.root.remove();
  }

  private show(event: LoreMessage, now: number): void {
    this.note.dataset.kind = event.kind;
    this.note.dataset.origin = event.id === 'START' ? 'start' : '';
    if (event.id === 'START' && this.entryStarted && this.entry.hidden) return;
    this.note.dataset.flicker = String(event.kind === 'abyss' && event.depth >= 7 && event.depth % 3 === 1);
    this.copy.textContent = event.text;
    this.note.hidden = false;
    this.until = now + (event.kind === 'epigraph' ? entryMs : displayMs);
    this.ready = this.until + quietMs;
  }
}
