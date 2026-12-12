import type { LoreDirector, LoreMessage } from '../lore/LoreDirector';

const displayMs = 450 + 3200 + 850;
const quietMs = 900;

export class LoreOverlay {
  private readonly root: HTMLElement;
  private readonly note: HTMLElement;
  private readonly copy: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly plaque: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private until = -Infinity;
  private ready = -Infinity;
  private near = false;

  constructor(host: HTMLElement) {
    const make = (tag: string, cls: string, parent: HTMLElement) => {
      const el = host.ownerDocument.createElement(tag);
      el.className = cls;
      parent.appendChild(el);
      return el;
    };
    this.root = make('div', 'lore-overlay', host);
    this.root.style.pointerEvents = 'none';
    this.note = make('div', 'lore-note', this.root);
    this.note.setAttribute('role', 'status');
    this.note.setAttribute('aria-live', 'polite');
    this.copy = make('span', 'lore-copy', this.note);
    this.hint = make('span', 'lore-plaque-hint', this.root);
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
    this.note.hidden = true;
    this.until = this.ready = -Infinity;
  }

  dispose(): void {
    this.root.remove();
  }

  private show(event: LoreMessage, now: number): void {
    this.note.dataset.kind = event.kind;
    this.note.dataset.flicker = String(event.kind === 'abyss' && event.depth >= 7 && event.depth % 3 === 1);
    this.copy.textContent = event.text;
    this.note.hidden = false;
    this.until = now + displayMs;
    this.ready = this.until + quietMs;
  }
}
