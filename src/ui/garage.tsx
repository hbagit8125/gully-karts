import { useState } from 'react';
import { LIMITS } from '../net/protocol';
import { BODIES, CHEERS, DRIVERS, HATS, TOPS, WHEELS } from '../view/kart';
import { Icon } from './icons';
import { Face, FaceCropper, Panel, Pick, Swatches } from './parts';
import { HORNS, sound } from './sound';
import { shuffled, type Me } from './store';

const names = (list: string[]) => list.map((name, v) => ({ v, name }));

export function Garage({ me, onChange, onBack, onCheer }: { me: Me; onChange: (m: Me | ((now: Me) => Me)) => void; onBack: () => void; /** Shows a celebration on the kart behind the panel. */ onCheer: (kind: number) => void }) {
  const [tab, setTab] = useState<'kart' | 'you' | 'horn' | 'lines'>('kart');
  const [file, setFile] = useState<File | null>(null);
  const [rec, setRec] = useState<'idle' | 'asking' | 'on' | 'no'>('idle');
  const wear = (l: Me['look'], more: Partial<Me> = {}) => onChange({ ...me, ...more, look: l, setups: me.setups.map((s, i) => (i === me.setup ? l : s)) });
  const look = (l: Partial<Me['look']>) => wear({ ...me.look, ...l });
  const canRecord = import.meta.env.VITE_PREVIEW !== '1' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
  const record = async () => {
    setRec('asking');
    try { const clip = await sound.record(() => setRec('on')); onChange((now) => ({ ...now, hornClip: clip })); setRec('idle'); sound.horn(0, clip); } catch { setRec('no'); }
  };
  return (
    <>
      <Panel title="Garage" onBack={onBack}>
        <div className="tabs" role="tablist">
          {([['kart', 'Kart'], ['you', 'Driver'], ['horn', 'Horn'], ['lines', 'Smash lines']] as const).map(([k, n]) => <button type="button" role="tab" key={k} aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>)}
        </div>
        {tab === 'kart' && <>
          <label className="field">Your name<input value={me.name} maxLength={LIMITS.name} placeholder="What friends call you" autoComplete="nickname" onChange={(e) => onChange({ ...me, name: e.target.value })} /></label>
          <Pick label="Saved karts" value={me.setup} options={[0, 1, 2].map((v) => ({ v, name: `Kart ${v + 1}` }))} onPick={(setup) => onChange({ ...me, setup, look: me.setups[setup] })} />
          <Pick label="Body" value={me.look.body} options={names(BODIES)} onPick={(body) => look({ body })} />
          <Swatches value={me.look.paint} onPick={(paint) => look({ paint })} />
          <Pick label="Wheels" value={me.look.wheel} options={names(WHEELS)} onPick={(wheel) => look({ wheel })} />
          <Pick label="On the back" value={me.look.top} options={names(TOPS)} onPick={(top) => look({ top })} />
          <Pick label="Celebration when you smash someone" value={me.look.cheer} options={names(CHEERS)} onPick={(cheer) => { look({ cheer }); onCheer(cheer); }} />
          <div className="row"><button type="button" className="btn" onClick={() => wear(shuffled(me.look))}><Icon n="shuffle" s={20} />Surprise me</button></div>
        </>}
        {tab === 'you' && <>
          <Pick label="Driver" value={me.look.who} options={names(DRIVERS)} onPick={(who) => look({ who })} />
          {me.look.who === 0 && <>
            <div className="face-row">
              <Face src={me.face} slot={0} size={88} />
              <div>
                <label className="btn">{me.face ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ''; }} /></label>
                {me.face && <button type="button" className="btn quiet" onClick={() => onChange({ ...me, face: '' })}>Remove</button>}
              </div>
            </div>
            <p className="note">Your photo becomes the driver's face. It goes only to phones in your room and is never uploaded.</p>
          </>}
          <Pick label="Hat" value={me.look.hat} options={names(HATS)} onPick={(hat) => look({ hat })} />
        </>}
        {tab === 'horn' && <>
          <Pick label="Horn" value={me.hornClip ? -1 : me.look.horn} options={[...names(HORNS), ...(me.hornClip ? [{ v: -1, name: 'Your recording' }] : [])]}
            onPick={(v) => { sound.wake(); if (v >= 0) { wear({ ...me.look, horn: v }, { hornClip: '' }); sound.horn(v, ''); } else sound.horn(0, me.hornClip); }} />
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
