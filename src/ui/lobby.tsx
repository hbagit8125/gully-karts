import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { ALL_WEAPONS, type ArenaId, type ModeId, type ModifierId, type Settings } from '../game/types';
import { LIMITS } from '../net/protocol';
import { TEAM_NAMES } from '../view/kart';
import type { Game } from './game';
import { Icon } from './icons';
import { Face, Panel, Pick, Toggles } from './parts';
import { READY_RULES, saved, type Rule } from './store';
import { ARENA, MODE, MODIFIER, WEAPON } from './words';

export function ChatBox({ game, label, focus }: { game: Game; label: string; focus?: boolean }) {
  const [text, setText] = useState('');
  return (
    <form className="chat-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) game.room?.client.send({ t: 'chat', text }); setText(''); }}>
      <input autoFocus={focus} value={text} maxLength={LIMITS.chat} aria-label={label} placeholder={label} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="icon-btn" aria-label="Send"><Icon n="send" s={22} /></button>
    </form>
  );
}

/** The laptop page is plain http, where browsers have no clipboard, so fall back to the older way. */
async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the older way */ }
  const t = document.createElement('textarea');
  t.value = text;
  t.style.cssText = 'position:fixed;opacity:0;font-size:16px';
  document.body.append(t);
  t.select();
  const ok = document.execCommand('copy');
  t.remove();
  return ok;
}

function Invite({ code }: { code: string }) {
  const [url, setUrl] = useState(''), [qr, setQr] = useState(''), [copied, setCopied] = useState(false);
  const lan = code === 'LAN';
  useEffect(() => {
    void (async () => {
      let u = `${location.origin}${location.pathname}#${code}`;
      if (lan) u = await fetch('/lan.json').then((r) => r.json()).then((j) => j.urls[0] ?? location.origin).catch(() => location.origin);
      setUrl(u);
      setQr(await QRCode.toDataURL(u, { margin: 1, width: 360, color: { dark: '#2b1030', light: '#ffffff' } }));
    })();
  }, [code, lan]);
  return (
    <div className="invite">
      {qr && <img src={qr} width={164} height={164} alt={`QR code to join room ${code}`} />}
      <div>
        <ol>
          <li>Friends connect to your hotspot</li>
          <li>They scan this with their camera</li>
        </ol>
        {lan && <p className="note address">{url}</p>}
        {!lan && <p className="room-code"><span>Room</span> <b className="num-code">{code}</b></p>}
        <button type="button" className="btn" onClick={async () => { if (await copy(url)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
    </div>
  );
}

const verdict = (p50: number, p95: number) => (p50 <= 20 && p95 <= 50 ? ['Great', 'Ready for match night.'] : p50 <= 45 && p95 <= 110 ? ['Playable', 'You may notice small corrections. Sitting closer to the hotspot phone helps.'] : ['Poor', 'Set the hotspot to 5 GHz if the phone allows it, sit closer, and close downloads.']);

function Check({ game, onClose }: { game: Game; onClose: () => void }) {
  const [, tick] = useState(0), [route, setRoute] = useState('');
  useEffect(() => {
    game.room!.client.pings = [];
    void game.room!.route().then(setRoute);
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [game]);
  const p = game.room!.client.pings.slice().sort((a, b) => a - b), at = (q: number) => Math.round(p[Math.floor((p.length - 1) * q)] ?? 0);
  const ready = p.length >= 40, [word, tip] = verdict(at(0.5), at(0.95));
  return (
    <div className="veil">
      <Panel title="Connection check" foot={<button type="button" className="btn main" onClick={onClose}>Done</button>}>
        <dl className="stats">
          <div><dt>Typical ping</dt><dd>{p.length ? `${at(0.5)} ms` : 'Waiting'}</dd></div>
          <div><dt>Slowest 5%</dt><dd>{p.length ? `${at(0.95)} ms` : 'Waiting'}</dd></div>
          <div><dt>Route</dt><dd className="small">{route || 'Checking'}</dd></div>
        </dl>
        <p className="note">{ready ? <><b>{word}.</b> {tip}</> : `Measuring for ten seconds. ${Math.max(0, Math.ceil((40 - p.length) / 4))} left.`}</p>
        <p className="note">The goal is a typical ping under 20 ms, with the slowest 5% under 50 ms.</p>
      </Panel>
    </div>
  );
}

export function Lobby({ game, practice, onLeave, onGarage }: { game: Game; practice: boolean; onLeave: () => void; onGarage: () => void }) {
  const { client } = game.room!, st = client.state, s = st.settings, me = st.players.find((p) => p.slot === st.slot);
  const [rules, setRules] = useState<Rule[]>(() => saved.rules()), [naming, setNaming] = useState<string | null>(null), [check, setCheck] = useState(false);
  if (!s || !me) return <Panel title="Joining"><p className="note">Taking your seat.</p></Panel>;
  const admin = me.admin, set = (n: Partial<Settings>) => client.send({ t: 'set', settings: n });
  const same = (r: Rule) => (['mode', 'arena', 'minutes', 'rounds'] as const).every((k) => r.settings[k] === s[k]) && r.settings.weapons.join() === s.weapons.join() && r.settings.modifiers.join() === s.modifiers.join();
  const lan = st.code === 'LAN', open = Math.max(0, s.maxPlayers - st.players.length);
  return (
    <>
      <Panel wide={!practice} title={practice ? 'Practice' : lan ? 'Laptop room' : `Room ${st.code}`} onBack={onLeave}
        foot={admin ? <button type="button" className="btn main" onClick={() => client.send({ t: 'start' })}>{s.rounds > 1 ? 'Start the tournament' : 'Start the match'}</button> : <p className="note wait" aria-live="polite">{st.quiet ? 'No signal from the host. Trying again' : `Waiting for ${st.players.find((p) => p.admin)?.name ?? 'the host'} to start`}</p>}>
        <div className={`lobby${practice ? ' solo' : ''}`}>
          {practice ? <div className="row"><button type="button" className="btn quiet" onClick={onGarage}>Edit your kart</button></div> : <div>
            {admin && <Invite code={st.code} />}
            <h2>Players, {st.players.length} of {s.maxPlayers}</h2>
            <ul className="players">
              {st.players.map((p) => (
                <li key={p.slot}>
                  <Face src={client.media.get(p.slot)?.face} slot={p.slot} size={40} />
                  <span className="who"><b>{p.name}</b><small>{[p.slot === st.slot && 'You', p.admin && 'Host', p.away ? 'Away' : !p.admin && p.ping >= 0 && `${p.ping} ms`, s.mode === 'team' && TEAM_NAMES[p.team]].filter(Boolean).join(', ')}</small></span>
                  {admin && !p.admin && <button type="button" className="btn quiet slim" onClick={() => client.send({ t: 'kick', slot: p.slot })}>Remove</button>}
                </li>
              ))}
            </ul>
            <p className="note">{open === 0 ? 'The room is full.' : s.bots ? `${open} ${open === 1 ? 'bot fills' : 'bots fill'} the empty ${open === 1 ? 'place' : 'places'}.` : `${open} ${open === 1 ? 'place' : 'places'} free.`}</p>
            <div className="row">
              <button type="button" className="btn quiet" onClick={onGarage}>Edit your kart</button>
              {!admin && <button type="button" className="btn quiet" onClick={() => setCheck(true)}>Check connection</button>}
              {s.mode === 'team' && <button type="button" className="btn quiet" onClick={() => client.send({ t: 'team', team: me.team ? 0 : 1 })}>Switch team</button>}
            </div>
              <h2>Chat</h2>
              <ul className="chat-log" aria-live="polite">{game.chat.slice(-6).map((c) => <li key={c.id}><b>{st.players.find((p) => p.slot === c.slot)?.name ?? 'Someone'}</b> {c.text}</li>)}{!game.chat.length && <li className="dim">Say hello while everyone joins.</li>}</ul>
              <ChatBox game={game} label="Message the room" />
          </div>}
          <div className="rules">
            <Pick label="House rules" value={[...READY_RULES, ...rules].find(same)?.name ?? ''} disabled={!admin} options={[...READY_RULES, ...rules].map((r) => ({ v: r.name, name: r.name }))}
              onPick={(n) => { const r = [...rules, ...READY_RULES].find((x) => x.name === n)!; set({ ...r.settings, maxPlayers: s.maxPlayers, bots: s.bots }); }} />
            <Pick label={`Mode: ${MODE[s.mode].how.toLowerCase()}`} value={s.mode} disabled={!admin} options={(Object.keys(MODE) as ModeId[]).map((v) => ({ v, name: MODE[v].name }))} onPick={(mode) => set({ mode })} />
            <Pick label="Arena" value={s.arena} disabled={!admin} options={(Object.keys(ARENA) as (ArenaId | 'random')[]).map((v) => ({ v, name: ARENA[v] }))} onPick={(arena) => set({ arena })} />
            <div className="pair">
              <Pick label="Minutes" value={s.minutes} disabled={!admin} options={[1, 2, 3, 5].map((v) => ({ v, name: String(v) }))} onPick={(minutes) => set({ minutes })} />
              <Pick label="Rounds" value={s.rounds} disabled={!admin} options={[1, 3, 5].map((v) => ({ v, name: String(v) }))} onPick={(rounds) => set({ rounds })} />
            </div>
            <div className="pair">
              <Pick label="Places" value={s.maxPlayers} disabled={!admin} options={[4, 6, 8, 10, 12].map((v) => ({ v, name: String(v) }))} onPick={(maxPlayers) => set({ maxPlayers })} />
              <Pick label="Empty places" value={s.bots ? 1 : 0} disabled={!admin} options={[{ v: 1, name: 'Bots' }, { v: 0, name: 'Leave empty' }]} onPick={(v) => set({ bots: v === 1 })} />
            </div>
            <Toggles label="Weapons" values={s.weapons} disabled={!admin} options={ALL_WEAPONS.map((v) => ({ v, name: WEAPON[v].name }))} onChange={(weapons) => weapons.length && set({ weapons })} />
            <Toggles label="Twists" values={s.modifiers} disabled={!admin} options={(Object.keys(MODIFIER) as ModifierId[]).map((v) => ({ v, name: MODIFIER[v] }))} onChange={(modifiers) => set({ modifiers })} />
            {admin && (naming === null
              ? <button type="button" className="btn quiet" onClick={() => setNaming('')}>Save these as house rules</button>
              : <form className="chat-form" onSubmit={(e) => { e.preventDefault(); let n = naming.trim(); if (READY_RULES.some((x) => x.name.toLowerCase() === n.toLowerCase())) n = `My ${n}`; if (n) { const r = [...rules.filter((x) => x.name !== n), { name: n, settings: s }].slice(-8); setRules(r); saved.setRules(r); } setNaming(null); }}>
                <input autoFocus value={naming} maxLength={18} aria-label="Name for these rules" placeholder="Name for these rules" onChange={(e) => setNaming(e.target.value)} />
                <button type="submit" className="btn">Save</button>
              </form>)}
            {admin && rules.length > 0 && <button type="button" className="btn quiet" onClick={() => { setRules([]); saved.setRules([]); }}>Clear saved rules</button>}
          </div>
        </div>
      </Panel>
      {check && <Check game={game} onClose={() => setCheck(false)} />}
    </>
  );
}
