import { useEffect, useRef, useState } from 'react';
import type { Look } from '../net/protocol';
import { drawFace, PAINTS } from '../view/kart';
import type { Stage } from '../view/stage';
import { Icon, type IconName } from './icons';

const drawn = new Map<number, string>();
export function Face({ src, slot, size = 40 }: { src?: string; slot: number; size?: number }) {
  if (!src && !drawn.has(slot)) drawn.set(slot, drawFace(slot).toDataURL());
  return <img className="face" src={src || drawn.get(slot)} width={size} height={size} alt="" />;
}

export function IconButton({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return <button type="button" className="icon-btn" aria-label={label} title={label} onClick={onClick}><Icon n={icon} s={22} /></button>;
}

/** A row of choices where one is picked. The picked one is solid with a strip of light, not just tinted. */
export function Pick<T extends string | number>({ label, note, value, options, onPick, disabled }: { label: string; note?: string; value: T; options: { v: T; name: string }[]; onPick: (v: T) => void; disabled?: boolean }) {
  return (
    <fieldset className="pick" disabled={disabled}>
      <legend>{label}</legend>
      <div className="chips">{options.map((o) => <button type="button" key={o.v} className="chip" aria-pressed={o.v === value} onClick={() => onPick(o.v)}>{o.name}</button>)}</div>
      {note && <p className="note">{note}</p>}
    </fieldset>
  );
}
/** Cards that are each on or off, and say so in words. */
export function Toggles<T extends string>({ label, values, options, onChange, disabled }: { label: string; values: T[]; options: { v: T; name: string; how: string; icon?: IconName }[]; onChange: (v: T[], changed: T) => void; disabled?: boolean }) {
  return (
    <fieldset className="pick" disabled={disabled}>
      <legend>{label}</legend>
      <div className="arms">{options.map((o) => {
        const on = values.includes(o.v);
        return <button type="button" key={o.v} className="arm" aria-pressed={on} onClick={() => onChange(on ? values.filter((x) => x !== o.v) : [...values, o.v], o.v)}>{o.icon && <Icon n={o.icon} s={30} />}<span><b>{o.name}</b><small>{o.how}</small></span><em>{on ? 'On' : 'Off'}</em></button>;
      })}</div>
    </fieldset>
  );
}

export function Panel({ title, kind = '', onBack, aside, tabs, children, foot }: { title: string; /** Extra classes that set the width and place. */ kind?: string; onBack?: () => void; /** Sits at the right of the title. */ aside?: React.ReactNode; tabs?: React.ReactNode; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <section className={`panel ${kind}`} aria-label={title}>
      <header className="panel-head">
        {onBack && <IconButton icon="back" label="Back" onClick={onBack} />}
        <h1>{title}</h1>
        {aside && <div className="aside">{aside}</div>}
      </header>
      {tabs}
      <div className="panel-body">{children}</div>
      {foot && <footer className="panel-foot">{foot}</footer>}
    </section>
  );
}
export function Tabs<T extends string>({ value, options, onPick }: { value: T; options: readonly (readonly [T, string])[]; onPick: (v: T) => void }) {
  return <div className="tabs" role="tablist">{options.map(([k, n]) => <button type="button" role="tab" key={k} aria-selected={value === k} onClick={() => onPick(k)}>{n}</button>)}</div>;
}

type Part = 'kart' | 'head' | 'wheel' | 'top';
const pictures = new Map<string, string>(), waiting: (() => void)[] = [];
/** Draws one small picture a frame, so a full page of them never holds up the kart. */
function next() { waiting.shift()?.(); if (waiting.length) requestAnimationFrame(next); }
function Picture({ stage, look, part }: { stage: Stage; look: Partial<Look>; part: Part }) {
  const key = part + JSON.stringify(look), [src, setSrc] = useState(pictures.get(key));
  useEffect(() => {
    const have = pictures.get(key);
    if (have) { setSrc(have); return; }
    let live = true;
    waiting.push(() => { if (!live) return; const u = pictures.get(key) ?? stage.thumb(look, part); pictures.set(key, u); setSrc(u); });
    if (waiting.length === 1) requestAnimationFrame(next);
    return () => { live = false; };
  }, [key]);
  return src ? <img src={src} width={176} height={132} alt="" /> : <span className="blank" />;
}
/** Choices shown as pictures of the real thing. */
export function Tiles({ label, stage, part, names, value, wear, onPick }: { label: string; stage: Stage; part: Part; names: string[]; value: number; /** The kart to picture for each choice. */ wear: (i: number) => Partial<Look>; onPick: (i: number) => void }) {
  return (
    <fieldset className="pick">
      <legend>{label}</legend>
      <div className="tiles">{names.map((n, i) => <button type="button" key={n} className="tile" aria-pressed={i === value} onClick={() => onPick(i)}><Picture stage={stage} look={wear(i)} part={part} />{n}</button>)}</div>
    </fieldset>
  );
}
export function Swatches({ value, onPick }: { value: number; onPick: (i: number) => void }) {
  return (
    <fieldset className="pick">
      <legend>Paint: {PAINTS[value].name}</legend>
      <div className="swatches">{PAINTS.map((p, i) => <button type="button" key={p.name} className="swatch" style={{ background: `linear-gradient(135deg, ${p.hex} 62%, ${p.trim} 62%)` }} aria-label={p.name} title={p.name} aria-pressed={i === value} onClick={() => onPick(i)} />)}</div>
    </fieldset>
  );
}

/** Drag to centre a face, slide to zoom, and get back a small square picture. */
export function FaceCropper({ file, onDone, onCancel }: { file: File; onDone: (url: string) => void; onCancel: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), img = useRef<HTMLImageElement | null>(null);
  const at = useRef({ x: 0, y: 0, z: 1 }), drag = useRef<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1), [bad, setBad] = useState(false);
  const paint = (c: HTMLCanvasElement) => {
    const i = img.current, g = c.getContext('2d');
    if (!i || !g) return;
    const s = (c.width / Math.min(i.naturalWidth, i.naturalHeight)) * at.current.z, k = c.width / 240;
    const w = i.naturalWidth * s, h = i.naturalHeight * s, m = c.width;
    at.current.x = Math.max(-(w - m) / 2 / k, Math.min((w - m) / 2 / k, at.current.x));
    at.current.y = Math.max(-(h - m) / 2 / k, Math.min((h - m) / 2 / k, at.current.y));
    g.fillStyle = '#fff';
    g.fillRect(0, 0, m, m); // see-through pictures get a plain background
    g.drawImage(i, (m - w) / 2 + at.current.x * k, (m - h) / 2 + at.current.y * k, w, h);
  };
  useEffect(() => {
    const url = URL.createObjectURL(file), i = new Image();
    i.onload = () => { img.current = i; if (canvas.current) paint(canvas.current); };
    i.onerror = () => setBad(true);
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const save = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    paint(c);
    onDone(c.toDataURL('image/jpeg', 0.82));
  };
  return (
    <div className="veil">
      <Panel title="Fit your face" foot={<><button type="button" className="btn quiet" onClick={onCancel}>Cancel</button><button type="button" className="btn main" disabled={bad} onClick={save}>Use this face</button></>}>
        {bad ? <p className="note bad">This picture can't be opened. Try a JPG or PNG.</p> : <>
          <p className="note">Drag to centre your face, then slide to zoom until it fills the frame.</p>
          <canvas ref={canvas} width={480} height={480} className="cropper"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY }; }}
            onPointerMove={(e) => { if (!drag.current) return; at.current.x += e.clientX - drag.current.x; at.current.y += e.clientY - drag.current.y; drag.current = { x: e.clientX, y: e.clientY }; paint(e.currentTarget); }}
            onPointerUp={() => { drag.current = null; }} />
          <label className="field">Zoom<input type="range" min={1} max={5} step={0.02} value={zoom} onChange={(e) => { const z = Number(e.target.value); setZoom(z); at.current.z = z; if (canvas.current) paint(canvas.current); }} /></label>
        </>}
      </Panel>
    </div>
  );
}
