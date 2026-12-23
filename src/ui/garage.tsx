import { useState } from 'react';
import { LIMITS } from '../net/protocol';
import { BODIES, CHEERS, DRIVERS, HATS, TOPS, WHEELS } from '../view/kart';
import type { Stage } from '../view/stage';
import { Icon } from './icons';
import { Face, FaceCropper, Panel, Pick, Swatches, Tabs, Tiles } from './parts';
import { HORNS, sound } from './sound';
import { shuffled, type Me } from './store';

const names = (list: string[]) => list.map((name, v) => ({ v, name }));

export function Garage({ me, stage, onChange, onBack }: { me: Me; stage: Stage; onChange: (m: Me | ((now: Me) => Me)) => void; onBack: () => void }) {
  const [tab, setTab] = useState<'kart' | 'you' | 'style' | 'lines'>('kart');
  const [file, setFile] = useState<File | null>(null);
  const [rec, setRec] = useState<'idle' | 'asking' | 'on' | 'no'>('idle');
  const wear = (l: Me['look'], more: Partial<Me> = {}) => onChange({ ...me, ...more, look: l, setups: me.setups.map((s, i) => (i === me.setup ? l : s)) });
  const look = (l: Partial<Me['look']>) => wear({ ...me.look, ...l }), { paint, body } = me.look;
  const canRecord = import.meta.env.VITE_PREVIEW !== '1' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
  const record = async () => {
    setRec('asking');
    try { const clip = await sound.record(() => setRec('on')); onChange((now) => ({ ...now, hornClip: clip })); setRec('idle'); sound.horn(0, clip); } catch { setRec('no'); }
  };
  return (
    <>
      <Panel title="Garage" kind="garage" onBack={onBack} aside={<button type="button" className="btn quiet slim" onClick={() => wear(shuffled(me.look))}><Icon n="shuffle" s={20} />Shuffle</button>}
        tabs={<Tabs value={tab} onPick={setTab} options={[['kart', 'Kart'], ['you', 'Driver'], ['style', 'Style'], ['lines', 'Smash lines']]} />}>
        {tab === 'kart' && <>
          <Pick label="Your karts" value={me.setup} options={[0, 1, 2].map((v) => ({ v, name: `Kart ${v + 1}` }))} onPick={(setup) => onChange({ ...me, setup, look: me.setups[setup] })} />
          <Tiles label="Body" stage={stage} part="kart" names={BODIES} value={body} wear={(i) => ({ body: i, paint })} onPick={(i) => look({ body: i })} />
          <Swatches value={paint} onPick={(i) => look({ paint: i })} />
          <Tiles label="Wheels" stage={stage} part="wheel" names={WHEELS} value={me.look.wheel} wear={(wheel) => ({ wheel, body: 0, paint: 0 })} onPick={(wheel) => look({ wheel })} />
          <Tiles label="On the back" stage={stage} part="top" names={TOPS} value={me.look.top} wear={(top) => ({ top, body: 0, paint: 0 })} onPick={(top) => look({ top })} />
        </>}
        {tab === 'you' && <>
          <label className="field">Your name<input value={me.name} maxLength={LIMITS.name} placeholder="What friends call you" autoComplete="nickname" onChange={(e) => onChange({ ...me, name: e.target.value })} /></label>
          <Tiles label="Driver" stage={stage} part="head" names={DRIVERS} value={me.look.who} wear={(who) => ({ who, hat: 0, paint: 0 })} onPick={(who) => look({ who })} />
          {me.look.who === 0 && <>
            <div className="face-row">
              <Face src={me.face} slot={0} size={88} />
              <div>
                <label className="btn quiet">{me.face ? 'Change photo' : 'Add your photo'}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ''; }} /></label>
                {me.face && <button type="button" className="btn quiet" onClick={() => onChange({ ...me, face: '' })}>Remove</button>}
              </div>
            </div>
            <p className="note">Your photo becomes the driver's face. It goes only to devices in your room and is never uploaded.</p>
          </>}
          <Tiles label="Headgear" stage={stage} part="head" names={HATS} value={me.look.hat} wear={(hat) => ({ hat, who: 0, paint: 0 })} onPick={(hat) => look({ hat })} />
        </>}
        {tab === 'style' && <>
          <Pick label="When you smash someone" value={me.look.cheer} options={names(CHEERS)} onPick={(cheer) => { look({ cheer }); stage.tryCheer(cheer); }} />
          <Pick label="Horn" value={me.hornClip ? -1 : me.look.horn} options={[...names(HORNS), ...(me.hornClip ? [{ v: -1, name: 'Your recording' }] : [])]}
            onPick={(v) => { sound.wake(); if (v >= 0) { wear({ ...me.look, horn: v }, { hornClip: '' }); sound.horn(v, ''); } else sound.horn(0, me.hornClip); }} />
          {canRecord ? <div className="row"><button type="button" className="btn" disabled={rec === 'on' || rec === 'asking'} onClick={record}>{rec === 'on' ? 'Recording, 2 seconds' : me.hornClip ? 'Record again' : 'Record your own horn'}</button></div>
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
