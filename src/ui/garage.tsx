import { useState } from 'react';
import { LIMITS } from '../net/protocol';
import { BODIES, HATS } from '../view/kart';
import { Face, FaceCropper, Panel, Pick, Swatches } from './parts';
import { HORNS, sound } from './sound';
import type { Me } from './store';

export function Garage({ me, onChange, onBack }: { me: Me; onChange: (m: Me | ((now: Me) => Me)) => void; onBack: () => void }) {
  const [tab, setTab] = useState<'kart' | 'you' | 'lines'>('kart');
  const [file, setFile] = useState<File | null>(null);
  const [rec, setRec] = useState<'idle' | 'asking' | 'on' | 'no'>('idle');
  const look = (l: Partial<Me['look']>) => onChange({ ...me, look: { ...me.look, ...l } });
  const canRecord = import.meta.env.VITE_PREVIEW !== '1' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
  const record = async () => {
    setRec('asking');
    try { const clip = await sound.record(() => setRec('on')); onChange((now) => ({ ...now, hornClip: clip })); setRec('idle'); sound.horn(0, clip); } catch { setRec('no'); }
  };
  return (
    <>
      <Panel title="Garage" onBack={onBack}>
        <div className="tabs" role="tablist">
          {([['kart', 'Kart'], ['you', 'Face and horn'], ['lines', 'Smash lines']] as const).map(([k, n]) => <button type="button" role="tab" key={k} aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>)}
        </div>
        {tab === 'kart' && <>
          <label className="field">Your name<input value={me.name} maxLength={LIMITS.name} placeholder="What friends call you" autoComplete="nickname" onChange={(e) => onChange({ ...me, name: e.target.value })} /></label>
          <Pick label="Kart" value={me.look.body} options={BODIES.map((name, v) => ({ v, name }))} onPick={(body) => look({ body })} />
          <Swatches value={me.look.paint} onPick={(paint) => look({ paint })} />
          <Pick label="Hat" value={me.look.hat} options={HATS.map((name, v) => ({ v, name }))} onPick={(hat) => look({ hat })} />
        </>}
        {tab === 'you' && <>
          <div className="face-row">
            <Face src={me.face} slot={0} size={88} />
            <div>
              <label className="btn">{me.face ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ''; }} /></label>
              {me.face && <button type="button" className="btn quiet" onClick={() => onChange({ ...me, face: '' })}>Remove</button>}
            </div>
          </div>
          <p className="note">Your photo becomes the driver's face. It goes only to phones in your room and is never uploaded.</p>
          <Pick label="Horn" value={me.hornClip ? -1 : me.look.horn} options={[...HORNS.map((name, v) => ({ v, name })), ...(me.hornClip ? [{ v: -1, name: 'Your recording' }] : [])]}
            onPick={(v) => { sound.wake(); if (v >= 0) { onChange({ ...me, look: { ...me.look, horn: v }, hornClip: '' }); sound.horn(v, ''); } else sound.horn(0, me.hornClip); }} />
          {canRecord ? <button type="button" className="btn" disabled={rec === 'on' || rec === 'asking'} onClick={record}>{rec === 'on' ? 'Recording, 2 seconds' : me.hornClip ? 'Record again' : 'Record your own horn'}</button>
            : <p className="note">Recording a horn needs the website version of the game. The horns above work everywhere.</p>}
          {rec === 'no' && <p className="note bad">The microphone is blocked. Allow it for this site, then try again.</p>}
        </>}
        {tab === 'lines' && <>
          <p className="note">One of these shows on a friend's screen when you smash them. Write {'{name}'} where their name should go. Any language works.</p>
          {Array.from({ length: LIMITS.lines }, (_, i) => (
            <label className="field" key={i}>Line {i + 1}<input value={me.lines[i] ?? ''} maxLength={LIMITS.line} placeholder="Leave empty to skip" onChange={(e) => { const lines = Array.from({ length: LIMITS.lines }, (_, k) => me.lines[k] ?? ''); lines[i] = e.target.value; onChange({ ...me, lines }); }} /></label>
          ))}
        </>}
      </Panel>
      {file && <FaceCropper file={file} onCancel={() => setFile(null)} onDone={(face) => { onChange({ ...me, face }); setFile(null); }} />}
    </>
  );
}
