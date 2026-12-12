/** Dock the existing controls, not copies: selected materials, probe IDs and laboratory handlers stay intact. */
export function mountToolDrawer(root: HTMLElement) {
  const panel = document.createElement('section');
  panel.id = 'touch-tool-drawer';
  panel.setAttribute('aria-label', '实验工具抽屉');
  panel.hidden = true;
  document.body.append(panel);
  const original = new Map<Element, Comment>();
  const nodes = [
    '.experiment', '#puzzleTop', '#puzzlePanel', '#probeControls', '#windDeck',
    '#ui', '.camera-clock',
  ];
  function refresh() {
    const on = document.body.classList.contains('touch-enabled') && root.dataset.mode === 'tools';
    if (on && !original.size) {
      for (const selector of nodes) {
        const control = document.querySelector(selector);
        if (!control) continue;
        const anchor = document.createComment('touch tool dock');
        control.before(anchor);
        original.set(control, anchor);
        panel.append(control);
      }
    } else if (!on && original.size) {
      original.forEach((anchor, control) => anchor.replaceWith(control));
      original.clear();
    }
    panel.hidden = !(on && document.body.classList.contains('touch-tools-open'));
  }
  const observer = new MutationObserver(refresh);
  observer.observe(root, { attributes: true, attributeFilter: ['data-mode', 'hidden'] });
  observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-mode'] });
  refresh();
}
