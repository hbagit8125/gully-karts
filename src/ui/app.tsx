import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { cleanCode, hostRoom, joinLan, joinRoom, unlockDirect, type Room } from '../net/room';
import { LIMITS } from '../net/protocol';
import { Game } from './game';
import { Garage } from './garage';
import { Lobby } from './lobby';
import { Match, PrefsForm } from './match';
import { Face, Panel } from './parts';
import { sound } from './sound';
import { BADGES, level, rivalry, saved, type Me } from './store';
import { MODE, MODIFIER, times, WEAPON } from './words';
import { Icon } from './icons';
import type { WeaponId } from '../game/types';

/** A single-page build for trying the game against bots, without rooms. */
const PREVIEW = import.meta.env.VITE_PREVIEW === '1';

type Screen = 'home' | 'garage' | 'join' | 'rivals' | 'how' | 'options';
interface Trouble { why: string; canUnlock: boolean }

const canvas = document.getElementById('view') as HTMLCanvasElement;
let game: Game | null = null;
export const getGame = () => (game ??= new Game(canvas, saved.me()));

export function App() {
  const g = useMemo(getGame, []);
  useSyncExternalStore(g.subscribe, g.snapshot);
  const [me, setMeState] = useState<Me>(g.me), [prefs, setPrefsState] = useState(saved.prefs);
  const [screen, setScreen] = useState<Screen>(() => (cleanCode(location.hash).length === 4 ? 'join' : 'home'));
  const [code, setCode] = useState(() => cleanCode(location.hash)), [busy, setBusy] = useState(''), [trouble, setTrouble] = useState<Trouble | null>(null);
  const [practice, setPractice] = useState(false), [lan, setLan] = useState(false), [editing, setEditing] = useState(false), [asking, setAsking] = useState(false);

  const setMe = (to: Me | ((now: Me) => Me)) => { const m = typeof to === 'function' ? to(g.me) : to; g.me = m; saved.setMe(m); setMeState(m); };
  // A horn recording can finish after leaving the garage; the room still needs it.
  useEffect(() => { if (g.room && !editing) g.room.client.send({ t: 'media', face: g.me.face, horn: g.me.hornClip }); }, [g, me.hornClip]);
  const setPrefs = (p: typeof prefs) => { saved.setPrefs(p); setPrefsState(p); };
  useEffect(() => { 
    sound.setVolume(prefs.volume);
    if (!prefs.volume) sound.drive(null);
    g.controls.auto = prefs.auto; g.controls.pad = prefs.pad;
    g.maxFps = prefs.fps;
    Object.assign(g.stage, { view: prefs.camera, tilt: prefs.tilt, auto: prefs.quality === 'auto', budget: prefs.fps === 30 ? 42 : 21 });
  }, [prefs, g]);
  // Only a change of this choice redoes the picture, so graphics that were lowered by themselves stay low.
  useEffect(() => { g.stage.quality = prefs.quality === 'low' ? 'low' : 'high'; }, [prefs.quality, g]);
  useEffect(() => { if (location.protocol === 'http:') fetch('/lan.json').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.plaza) setLan(true); }).catch(() => {}); }, []);
  useEffect(() => { const f = () => { const c = cleanCode(location.hash); if (c.length === 4 && !g.room) { setCode(c); setScreen('join'); } }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, [g]);

  const room = g.room, state = room?.client.state;
  // Leave the room view when the host closes it or the link drops.
  useEffect(() => {
    if (state?.status !== 'closed' || state.why === 'left') return;
    const why = state.why;
    g.leave();
    setTrouble({ why, canUnlock: false });
    setScreen(lan || !cleanCode(location.hash) ? 'home' : 'join');
  }, [state?.status, state?.why, g, lan]);

  // A phone's Back gesture is easy to make by accident, so in a room it asks first.
  const inRoom = !!room;
  useEffect(() => {
    if (!inRoom) return;
    const hold = () => { try { history.pushState({ room: true }, ''); } catch { /* not allowed in this frame */ } };
    const back = () => { hold(); setAsking(true); };
    const close = (e: BeforeUnloadEvent) => { if (g.room?.host && g.room.client.state.players.filter((p) => !p.bot).length > 1) e.preventDefault(); };
    hold();
    addEventListener('popstate', back);
    addEventListener('beforeunload', close);
    return () => {
      removeEventListener('popstate', back);
      removeEventListener('beforeunload', close);
      setAsking(false);
      if (history.state?.room) history.back();
    };
  }, [inRoom, g]);
  useEffect(() => {
    if (!asking) return;
    // First in line, so Escape closes only this question and not what is under it.
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setAsking(false); } };
    addEventListener('keydown', f, true);
    return () => removeEventListener('keydown', f, true);
  }, [asking]);

  const inMatch = !!state && state.phase !== 'lobby' && !!state.arena;
  useEffect(() => {
    // Upright phones have the text under the kart. Everything wider has it on the left, and an upright tablet needs the kart further off to fit beside it.
    const wide = innerWidth > innerHeight || innerWidth > 620, far = wide && innerWidth < innerHeight ? 1.7 : 1;
    g.frame = room || screen === 'join' || screen === 'rivals' || screen === 'how' || screen === 'options' ? { side: wide ? 0.3 : 0, lift: wide ? 0 : -0.31, close: wide ? 1.2 * far : 1.6 }
      : screen === 'garage' ? { side: wide ? (far > 1 ? 0.31 : 0.24) : 0, lift: wide ? 0 : -0.31, close: wide ? 0.92 * far : 1.5 } : { side: wide ? (far > 1 ? 0.24 : 0.2) : 0, lift: wide ? 0.04 : -0.1, close: wide ? far : 1.5 };
  });

  const named = (): Me => { const m = { ...me, name: me.name.trim() || 'Driver', lines: me.lines.filter((l) => l.trim()) }; g.me = m; return m; };
  const enter = async (f: () => Promise<Room>, solo: boolean) => {
    sound.wake();
    setTrouble(null);
    if (matchMedia('(pointer: coarse)').matches && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    try {
      const r = await f();
      setPractice(solo);
      g.enter(r);
      if (r.host && !solo) history.replaceState(null, '', location.pathname);
      setScreen('home');
    } catch (e) { setTrouble(explain((e as Error).message)); }
    setBusy('');
  };
  const host = () => { setBusy('Opening a room'); void enter(() => (lan ? joinLan(named()) : hostRoom(named(), true)), false); };
  const solo = () => { void enter(async () => { const r = await hostRoom(named(), false); r.client.send({ t: 'set', settings: { maxPlayers: 8, bots: true } }); return r; }, true); };
  const join = () => { setBusy('Finding the room'); void enter(() => joinRoom(code, named(), (s) => setBusy(s === 'finding' ? 'Finding the room' : 'Linking straight to the host phone')), false); };
  const unlock = async () => { setTrouble(null); setBusy('Asking for permission'); if (await unlockDirect()) join(); else { setBusy(''); setTrouble({ why: 'The microphone is still blocked, so this phone keeps its address hidden. Allow it in the site settings, or host from a laptop instead.', canUnlock: false }); } };
  const leave = () => { g.leave(); setPractice(false); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };

  useEffect(() => {
    if (inMatch && document.fullscreenElement) (screen_orientation() as { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => {});
    if (!inMatch) try { screen_orientation()?.unlock?.(); } catch { /* not supported */ }
  }, [inMatch]);

  if (room && state?.status !== 'closed') {
    const others = state!.players.filter((p) => !p.bot).length - 1;
    const view = inMatch ? <Match game={g} practice={practice} asking={asking} prefs={prefs} setPrefs={setPrefs} onLeave={leave} />
      : editing ? <Garage me={me} onChange={setMe} onCheer={(k) => g.stage.tryCheer(k)} onBack={() => { setEditing(false); const m = named(); room.client.hello(m, m.key); room.client.send({ t: 'media', face: m.face, horn: m.hornClip }); }} />
        : <Lobby game={g} practice={practice} onLeave={leave} onGarage={() => setEditing(true)} />;
    return <>
      {view}
      {asking && <div className="veil"><Panel title="Leave the room?" foot={<>
        <button type="button" className="btn quiet" onClick={leave}>{room.host && !practice ? 'Close the room' : 'Leave'}</button>
        <button type="button" className="btn main" autoFocus onClick={() => setAsking(false)}>Stay</button>
      </>}><p className="note">{room.host && others > 0 ? `You are the host, so this ends the game for ${others === 1 ? 'your friend' : `all ${others} friends`} too.` : practice ? 'The match will end.' : room.host ? 'This closes the room, and its code stops working.' : 'You can come back with the same code.'}</p></Panel></div>}
    </>;
  }
  const home = () => { setScreen('home'); setTrouble(null); if (location.hash) history.replaceState(null, '', location.pathname); };
  const Problem = trouble && <div className="note bad" role="alert"><p>{trouble.why}</p>{trouble.canUnlock && <button type="button" className="btn" onClick={unlock}>Allow and try again</button>}</div>;
  const nameField = <label className="field">Your name<input value={me.name} maxLength={LIMITS.name} placeholder="What friends call you" autoComplete="nickname" onChange={(e) => setMe({ ...me, name: e.target.value })} /></label>;

  if (screen === 'garage') return <Garage me={me} onChange={setMe} onCheer={(k) => g.stage.tryCheer(k)} onBack={home} />;
  if (screen === 'rivals') return <Rivals me={me} onBack={home} />;
  if (screen === 'how') return <HowTo onBack={home} />;
  if (screen === 'options') return <Panel title="Options" onBack={home}><PrefsForm prefs={prefs} setPrefs={setPrefs} /></Panel>;
  if (screen === 'join') return (
    <Panel title="Join a room" onBack={home} foot={<button type="submit" form="join" className="btn main" disabled={!!busy || code.length !== 4}>{busy || 'Join'}</button>}>
      <form id="join" onSubmit={(e) => { e.preventDefault(); if (code.length === 4 && !busy) join(); }}>
        {Problem}
        {nameField}
        <label className="field">Room code<input className="num-code code" value={code} inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCD" onChange={(e) => setCode(cleanCode(e.target.value))} /></label>
        <p className="note">Be on the same hotspot as the host. The code is four letters, on their screen.</p>
      </form>
    </Panel>
  );
  return (
    <main className="home">
      <h1 className="logo"><span>Gully</span> <span>Karts</span></h1>
      <p className="tag">Kart battles for friends on one hotspot.</p>
      {Problem}
      <div className="actions">
        {!PREVIEW && <button type="button" className="btn main large" disabled={!!busy} onClick={host}>{busy || (lan ? 'Join the laptop room' : 'Host a match')}</button>}
        {!lan && !PREVIEW && <button type="button" className="btn large" disabled={!!busy} onClick={() => setScreen('join')}>Join a room</button>}
        <button type="button" className={`btn large${PREVIEW ? ' main' : ''}`} disabled={!!busy} onClick={solo}>Practice with bots</button>
      </div>
      <nav className="more" aria-label="More">
        <button type="button" className="driver" onClick={() => setScreen('garage')}><Face src={me.face} slot={0} size={44} /><span><b>{me.name || 'Name your driver'}</b><small>Level {level(saved.totals()).level}, open the garage</small></span></button>
        <button type="button" className="link" onClick={() => setScreen('rivals')}>Stats</button>
        <button type="button" className="link" onClick={() => setScreen('how')}>How to play</button>
        <button type="button" className="link" onClick={() => setScreen('options')}>Options</button>
      </nav>
    </main>
  );
}

const screen_orientation = () => (typeof window.screen !== 'undefined' ? window.screen.orientation : undefined);

function explain(code: string): Trouble {
  if (code === 'missing') return { why: 'No room answers to that code. Check the letters, and that the host still has the game open on their screen.', canUnlock: false };
  if (code === 'direct') return { why: 'Found the room, but the two phones could not link directly. First check that both are on the same hotspot. If they are, allowing the microphone once lets phones share their local address. Nothing is recorded.', canUnlock: !!navigator.mediaDevices?.getUserMedia };
  if (code === 'introduce') return { why: 'Could not reach the internet to set up the room. Joining needs a little mobile data. With no signal, host from a laptop instead.', canUnlock: false };
  if (code === 'lan') return { why: 'The laptop is not answering. Check that the game is still running on it.', canUnlock: false };
  return { why: 'Something went wrong while opening the room. Try again.', canUnlock: false };
}

function Rivals({ me, onBack }: { me: Me; onBack: () => void }) {
  const [matches, setMatches] = useState(saved.matches), [mine, setMine] = useState(saved.totals), [sure, setSure] = useState(false), [tab, setTab] = useState<'you' | 'friends'>('you');
  const { table, grudges } = useMemo(() => rivalry(matches), [matches]), l = level(mine);
  const name = (p: string) => table.find((r) => r.pid === p)?.name ?? 'Someone';
  const tile = (n: string | number, what: string) => <div><dt>{what}</dt><dd>{n}</dd></div>;
  return (
    <Panel wide title="Stats" onBack={onBack} foot={(matches.length > 0 || mine.matches > 0) && <button type="button" className="btn quiet" onClick={() => { if (sure) { saved.clearMatches(); setMatches([]); setMine(saved.totals()); } setSure(!sure); }}>{sure ? 'Tap again to erase everything' : 'Start over'}</button>}>
      <div className="tabs" role="tablist">{([['you', 'You'], ['friends', 'Rivalries']] as const).map(([k, n]) => <button type="button" role="tab" key={k} aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>
      {tab === 'you' ? <>
        <div className="level"><b>Level {l.level}</b><div className="bar" role="progressbar" aria-label="Progress to the next level" aria-valuemin={0} aria-valuemax={l.need} aria-valuenow={l.have}><i style={{ transform: `scaleX(${l.have / l.need})` }} /></div><small>{l.need - l.have} points to level {l.level + 1}</small></div>
        <dl className="stats tiles">
          {tile(mine.matches, 'Matches')}{tile(mine.wins, 'Wins')}{tile(mine.smashes, 'Smashes')}{tile(mine.deaths, 'Times smashed')}
          {tile(mine.deaths ? (mine.smashes / mine.deaths).toFixed(2) : mine.smashes, 'Smash ratio')}{tile(mine.revenge, 'Revenge smashes')}{tile(mine.streak, 'Best run')}
        </dl>
        <h2>Badges, {BADGES.filter((b) => b.got(mine)).length} of {BADGES.length}</h2>
        <ul className="badges">{BADGES.map((b) => <li key={b.name} className={b.got(mine) ? 'got' : ''}><Icon n={b.got(mine) ? 'overdrive' : 'unstar'} s={24} /><span><b>{b.name}</b><small>{b.got(mine) ? `Done. ${b.how}` : b.how}</small></span></li>)}</ul>
        <p className="note">Matches against bots count here. Everything stays on this phone, and nothing in the garage is locked.</p>
      </> : !matches.length ? <p className="note">Play a match with friends and it shows up here: who wins, who smashes whom, and who owes whom revenge.</p> : <>
        <table className="table">
          <thead><tr><th>Driver</th><th>Wins</th><th className="slim-off">Matches</th><th>Smashes</th><th className="tiny-off">Smashed</th></tr></thead>
          <tbody>{table.map((r, i) => <tr key={r.pid} className={r.pid === me.pid ? 'me' : ''}><td><span className="pos">{i + 1}</span><span className="who"><b>{r.name}</b>{r.pid === me.pid && <small>You</small>}</span></td><td>{r.wins}</td><td className="slim-off">{r.matches}</td><td>{r.smashes}</td><td className="tiny-off">{r.deaths}</td></tr>)}</tbody>
        </table>
        <h2>Biggest rivalries</h2>
        <ul className="grudges">{grudges.slice(0, 8).map((g) => <li key={g.a + g.b}><b>{name(g.a)}</b> smashed <b>{name(g.b)}</b> {times(g.ab)}. {g.ba ? `${name(g.b)} got back ${times(g.ba)}.` : `${name(g.b)} has no answer yet.`}</li>)}</ul>
      </>}
    </Panel>
  );
}

function HowTo({ onBack }: { onBack: () => void }) {
  return (
    <Panel wide title="How to play" onBack={onBack}>
      <p className="note">Drive into a tiffin to get a weapon, then smash your friends. Lift off or steer the other way to end a slide, and use ramps and corners for cover. If the clock runs out with the leaders level, there are 30 seconds of extra time and the next point wins. Whoever is well behind finds strong weapons a little more often.</p>
      <h2>Set up on one hotspot</h2>
      <ol className="steps">
        <li>One person turns on their phone's hotspot. That phone should host, because messages then travel the shortest way.</li>
        <li>They open this site and tap Host a match.</li>
        <li>Everyone else connects to the hotspot and scans the QR code.</li>
        <li>Pick the mode, arena, weapons and twists, then start. Keep the host's screen on the game: if they switch apps, the match pauses.</li>
      </ol>
      <h2>Controls</h2>
      <table className="table keys"><tbody>
        <tr><td>Phone</td><td>Hold your left thumb down to go and slide it to steer. Right thumb fires. The arrow button brakes and reverses. Hold the mirror to look back.</td></tr>
        <tr><td>Keyboard</td><td>WASD or arrows to drive, Space to fire, Q to look back, H horn, M mirror, T chat</td></tr>
        <tr><td>Gamepad</td><td>Left stick to steer, triggers for go and brake, A to fire, Y to look back</td></tr>
      </tbody></table>
      <h2>Weapons</h2>
      <ul className="weapons">{(Object.keys(WEAPON) as WeaponId[]).map((w) => <li key={w}><Icon n={w} s={30} /><span><b>{WEAPON[w].name}</b><small>{WEAPON[w].how}</small></span></li>)}</ul>
      <h2>Modes</h2>
      <ul className="weapons">{Object.values(MODE).map((m) => <li key={m.name}><span><b>{m.name}</b><small>{m.how}</small></span></li>)}</ul>
      <h2>Twists</h2>
      <ul className="weapons">{Object.values(MODIFIER).map((m) => <li key={m.name}><span><b>{m.name}</b><small>{m.how}</small></span></li>)}</ul>
    </Panel>
  );
}
