// Tiny DOM helpers. Text always goes through textContent: store data is never rendered as HTML.
export type Child = Node | string | number | null | undefined | false | Child[];
export type Attrs = Record<string, string | number | boolean | ((e: any) => void) | undefined | null>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (k === 'class') el.className = String(v);
      else if (k === 'text') el.textContent = String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, kids);
  return el;
}

export function append(el: Node, kids: Child[]): void {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else if (k instanceof Node) el.appendChild(k);
    else el.appendChild(document.createTextNode(String(k)));
  }
}

export function clear(el: Element): void { while (el.firstChild) el.removeChild(el.firstChild); }

export function btn(label: Child, onClick: () => void, attrs: Attrs = {}): HTMLButtonElement {
  return h('button', { type: 'button', ...attrs, onclick: (e: Event) => { e.stopPropagation(); onClick(); } }, label);
}

export function $(sel: string): HTMLElement { return document.querySelector(sel) as HTMLElement; }

/** A number input that reads and writes dollars but keeps cents inside. */
export function moneyInput(cents: number, onChange: (cents: number) => void, attrs: Attrs = {}): HTMLInputElement {
  const inp = h('input', { type: 'number', step: '0.05', min: '0', inputmode: 'decimal', value: (cents / 100).toFixed(2), ...attrs });
  inp.addEventListener('change', () => {
    const v = Math.round(parseFloat(inp.value) * 100);
    if (Number.isFinite(v) && v >= 0) onChange(v);
    else inp.value = (cents / 100).toFixed(2);
  });
  return inp;
}

export function numInput(v: number, onChange: (n: number) => void, attrs: Attrs = {}): HTMLInputElement {
  const inp = h('input', { type: 'number', inputmode: 'numeric', value: String(v), ...attrs });
  inp.addEventListener('change', () => {
    const n = Math.round(parseFloat(inp.value));
    if (Number.isFinite(n)) onChange(n);
    else inp.value = String(v);
  });
  return inp;
}

export function canvasEl(c: HTMLCanvasElement, cls = '', alt = ''): HTMLCanvasElement {
  if (cls) c.className = cls;
  c.setAttribute('role', 'img');
  if (alt) c.setAttribute('aria-label', alt);
  return c;
}

export function focusFirst(el: HTMLElement): void {
  const f = el.querySelector<HTMLElement>('[data-autofocus]') ?? el.querySelector<HTMLElement>('button:not([disabled]):not(.close), input, select, [tabindex="0"]');
  f?.focus();
}
