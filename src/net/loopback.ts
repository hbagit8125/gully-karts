import type { Link } from './protocol';

export interface Weather {
  /** One-way delay in ms, and how much it varies. */
  delay: number;
  jitter: number;
  /** Share of fast messages that never arrive. */
  loss: number;
  later: (f: () => void, ms: number) => void;
  now: () => number;
  rand: () => number;
}

/** Two joined ends in the same page. Tests pass in bad weather; the host's own seat uses none. */
export function pair(w?: Weather): [Link, Link] {
  let open = true;
  const end = (): Link => ({ fast() {}, sure() {}, onfast() {}, onsure() {}, onclose() {}, close() {} });
  const a = end(), b = end();
  const wire = (from: Link, to: Link) => {
    let lastDue = 0;
    from.fast = (d) => {
      if (!open) return;
      if (!w) { queueMicrotask(() => open && to.onfast(d)); return; }
      if (w.rand() < w.loss) return;
      w.later(() => open && to.onfast(d), w.delay + w.rand() * w.jitter);
    };
    from.sure = (s) => {
      if (!w) { queueMicrotask(() => to.onsure(s)); return; }
      // Reliable and ordered: a lost message shows up as a longer wait for it and all behind it.
      const ms = w.delay + w.rand() * w.jitter + (w.rand() < w.loss ? 60 : 0);
      lastDue = Math.max(lastDue + 0.001, w.now() + ms);
      w.later(() => open && to.onsure(s), lastDue - w.now());
    };
    from.close = () => { if (!open) return; open = false; const f = () => { to.onclose(); from.onclose(); }; if (w) w.later(f, w.delay); else queueMicrotask(f); };
  };
  wire(a, b);
  wire(b, a);
  return [a, b];
}
