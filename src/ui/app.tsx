import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { cleanCode, hostRoom, joinLan, joinRoom, unlockDirect, type Room } from '../net/room';
import { LIMITS } from '../net/protocol';
import { Game } from './game';
import { Garage } from './garage';
import { Lobby } from './lobby';
import { Match, PrefsForm } from './match';
import { Face, Panel, Tabs } from './parts';
import { sound } from './sound';
import { BADGES, level, rivalry, saved, type Me } from './store';
import { amount, MODE, MODIFIER, times, WEAPON } from './words';
import { Icon } from './icons';
import { ALL_WEAPONS, type ModeId, type WeaponId } from '../game/types';
import { WEAPONS } from '../game/weapons';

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
  useEffect(() => { if (location.protocol === 'http:') fetch('/lan.json').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.gully) setLan(true); }).catch(() => {}); }, []);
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

  const inMatch = !!state && state.phase !== 'lobby' && !!state.arena, results = !!state && !!(state.results || state.podium);
  useEffect(() => {
    // Beside a slab the kart moves to the middle of what is left. On upright phones the slab is below it.
    const fit = () => {
      const w = innerWidth, wide = w > innerHeight || w > 620, upright = w < innerHeight && w <= 1000, far = wide && w < innerHeight ? 1.6 : 1, beside = (px: number, close: number, lift = 0) => ({ side: Math.min(0.36, px / 2 / w), lift, close: close * far });
      g.frame = results ? (wide ? { side: -Math.min(0.32, 320 / w), lift: 0, close: 1.05 * far } : { side: 0, lift: -0.3, close: 1.7 })
        : room && !editing ? { side: wide ? Math.min(0.34, (w >= 1140 && !practice ? 390 : 760) / 2 / w) : 0, lift: 0, close: 1 }
          : screen === 'garage' || editing ? (!upright ? beside(innerHeight < 461 ? 540 : 680, 0.95) : { side: 0, lift: -0.34, close: 1.6 })
            : screen === 'home' ? { side: 0, lift: wide ? (innerHeight < 461 ? -0.02 : -0.05) : 0.03, close: wide ? 1.12 * far : 1.75 }
              : !upright ? beside(screen === 'rivals' || screen === 'how' ? 1000 : 500, 1.1) : { side: 0, lift: -0.33, close: 1.7 };
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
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
  const join = () => { setBusy('Finding the room'); void enter(() => joinRoom(code, named(), (s) => setBusy(s === 'finding' ? 'Finding the room' : 'Linking straight to the host')), false); };
  const unlock = async () => { setTrouble(null); setBusy('Asking for permission'); if (await unlockDirect()) join(); else { setBusy(''); setTrouble({ why: 'The microphone is still blocked, so this phone keeps its address hidden. Allow it in the site settings, or host from a laptop instead.', canUnlock: false }); } };
  const leave = () => { g.leave(); setPractice(false); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };

  useEffect(() => {
    if (inMatch && document.fullscreenElement) (screen_orientation() as { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => {});
    if (!inMatch) try { screen_orientation()?.unlock?.(); } catch { /* not supported */ }
  }, [inMatch]);

  if (room && state?.status !== 'closed') {
    const others = state!.players.filter((p) => !p.bot).length - 1;
    const view = inMatch ? <Match game={g} practice={practice} asking={asking} prefs={prefs} setPrefs={setPrefs} onLeave={leave} />
      : editing ? <Garage me={me} stage={g.stage} onChange={setMe} onBack={() => { setEditing(false); const m = named(); room.client.hello(m, m.key); room.client.send({ t: 'media', face: m.face, horn: m.hornClip }); }} />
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

  if (screen === 'garage') return <Garage me={me} stage={g.stage} onChange={setMe} onBack={home} />;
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
  const lv = level(saved.totals());
  return (
    <main className="home">
      <header className="home-top">
        <h1 className="logo" aria-label="Gully Karts"><span>Gully</span> <span>Karts<i /><i /><i /></span></h1>
        <nav className="nav" aria-label="More">
          <button type="button" className="driver" onClick={() => setScreen('garage')}><Face src={me.face} slot={0} size={44} /><span><b>{me.name || 'Name your driver'}</b><small>Garage, level {lv.level}</small></span></button>
          <button type="button" onClick={() => setScreen('rivals')}>Stats</button>
          <button type="button" onClick={() => setScreen('how')}>How to play</button>
          <button type="button" onClick={() => setScreen('options')}>Options</button>
        </nav>
      </header>
      <div />
      <div className="home-foot">
        {Problem}
        <div className={`choices${PREVIEW ? ' one' : lan ? ' two' : ''}`}>
          {!PREVIEW && <button type="button" className="choice go" disabled={!!busy} onClick={host}><Icon n="people" s={40} /><b>{busy || (lan ? 'Join the laptop room' : 'Host a match')}</b><span>{lan ? 'Everyone on this hotspot is in it' : 'Friends scan a code to join'}</span></button>}
          {!lan && !PREVIEW && <button type="button" className="choice" disabled={!!busy} onClick={() => setScreen('join')}><Icon n="link" s={34} /><b>Join a room</b><span>Type the host's code</span></button>}
          <button type="button" className={`choice${PREVIEW ? ' go' : ''}`} disabled={!!busy} onClick={solo}><Icon n="target" s={36} /><b>Practice</b><span>You against bots</span></button>
        </div>
      </div>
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
    <Panel title="Stats" kind="wide" onBack={onBack} tabs={<Tabs value={tab} onPick={setTab} options={[['you', 'You'], ['friends', 'Rivalries']]} />}
      foot={(matches.length > 0 || mine.matches > 0) && <button type="button" className="btn quiet" onClick={() => { if (sure) { saved.clearMatches(); setMatches([]); setMine(saved.totals()); } setSure(!sure); }}>{sure ? 'Press again to erase everything' : 'Start over'}</button>}>
      {tab === 'you' ? <>
        <div className="level"><b>Level {l.level}</b><div className="strip" role="progressbar" aria-label="Progress to the next level" aria-valuemin={0} aria-valuemax={l.need} aria-valuenow={l.have}><i style={{ transform: `scaleX(${l.have / l.need})` }} /></div><small>{l.need - l.have} points to level {l.level + 1}</small></div>
        <dl className="stats">
          {tile(mine.matches, 'Matches')}{tile(mine.wins, 'Wins')}{tile(mine.smashes, 'Smashes')}{tile(mine.deaths, 'Times smashed')}
          {tile(mine.deaths ? (mine.smashes / mine.deaths).toFixed(2) : mine.smashes, 'Smash ratio')}{tile(mine.revenge, 'Revenge smashes')}{tile(mine.streak, 'Best run')}
        </dl>
        <h2>Badges, {BADGES.filter((b) => b.got(mine)).length} of {BADGES.length}</h2>
        <ul className="badges">{BADGES.map((b) => <li key={b.name} className={b.got(mine) ? 'got' : ''}><Icon n={b.got(mine) ? 'badge' : 'unbadge'} s={28} /><span><b>{b.name}</b><small>{b.got(mine) ? `Done. ${b.how}` : b.how}</small></span></li>)}</ul>
        <p className="note">Matches against bots count here. Everything stays on this device, and nothing in the garage is locked.</p>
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

const RULES: [string, string][] = [
  ['Smash', 'Every kart has 100 health. At zero it is wrecked, and whoever did it scores. The wreck is back after 3 seconds, protected for the next 2.5 or until it fires.'],
  ['Impact areas', 'A blast does full damage in its inner third and less towards the edge. Past the ring you see, it does nothing.'],
  ['Your own blasts', 'They throw your kart but never hurt it. Use them to jump, or to get away.'],
  ['Ramming', 'A crash shoves the lighter kart further and spins it round. It does damage only with overdrive, a blade ring or as the titan.'],
  ['Falling', 'Driving off an edge costs a point. If someone hit or shoved you in the last 5 seconds, they get the smash.'],
  ['Crates', 'Each one is back 6 seconds after it is taken. Whoever is well behind finds strong weapons a little more often.'],
];
/** Impact areas drawn to one scale, with a kart in the middle for size. */
function Area({ w }: { w: WeaponId }) {
  const b = WEAPONS[w].blast, m = 4;
  if (!b) return <small className="area">None</small>;
  return <svg className="area" width={76} height={b.r * m * 2 + 2} viewBox={`-38 ${-b.r * m - 1} 76 ${b.r * m * 2 + 2}`} role="img" aria-label={`Reaches ${b.r} metres`}><circle r={b.r * m} fill="var(--go)" opacity=".22" /><circle r={b.r * m} fill="none" stroke="var(--go)" strokeWidth="1.500" /><circle r={(b.r / 3) * m} fill="var(--go)" /><rect x={-0.75 * m} y={-1.15 * m} width={1.5 * m} height={2.3 * m} rx="1" fill="var(--ink)" /></svg>;
}
const direct = (w: WeaponId) => (WEAPONS[w].timed ? 'Smashes' : w === 'cryo' ? '12, freezes' : WEAPONS[w].hit || 'None');

function HowTo({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<'rules' | 'weapons' | 'modes' | 'keys' | 'hotspot'>('rules');
  return (
    <Panel title="How to play" kind="wide" onBack={onBack} tabs={<Tabs value={tab} onPick={setTab} options={[['rules', 'Rules'], ['weapons', 'Weapons'], ['modes', 'Modes'], ['keys', 'Controls'], ['hotspot', 'Hotspot']]} />}>
      {tab === 'rules' && <>
        <p className="note">Drive into a crate, take the weapon in it, and smash everyone else. If the leaders are level when the clock runs out, there are 30 more seconds and the next point wins.</p>
        <ul className="rules">{RULES.map(([n, how]) => <li key={n}><b>{n}</b><p>{how}</p></li>)}</ul>
      </>}
      {tab === 'weapons' && <>
        <p className="note">A kart has 100 health. Rings show each impact area at one scale with a kart in the middle: full damage in the solid part, less towards the edge.</p>
        <ul className="arsenal"><li className="head" aria-hidden="true"><span /><span /><span>In a crate</span><span>Direct hit</span><span>Blast</span><span className="area">Impact area</span></li>{ALL_WEAPONS.map((w) => <li key={w}><Icon n={w} s={32} /><span><b>{WEAPON[w].name}</b><small>{WEAPON[w].how}</small></span><span className="num">{amount(w)}</span><span className="num"><i>Direct </i>{direct(w)}</span><span className="num"><i>Blast </i>{WEAPONS[w].blast ? `${WEAPONS[w].blast.near} to ${WEAPONS[w].blast.far}` : 'None'}</span><Area w={w} /></li>)}</ul>
      </>}
      {tab === 'modes' && <>
        <ul className="listing">{(Object.keys(MODE) as ModeId[]).map((m) => <li key={m}><Icon n={m} s={30} /><span><b>{MODE[m].name}</b><small>{MODE[m].how}</small></span></li>)}</ul>
        <h2>Twists you can add</h2>
        <ul className="listing">{Object.values(MODIFIER).map((m) => <li key={m.name}><span><b>{m.name}</b><small>{m.how}</small></span></li>)}</ul>
      </>}
      {tab === 'keys' && <>
        <h2>Laptop</h2>
        <dl className="keys">
          <dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>Drive, or use the arrow keys</dd>
          <dt><kbd>Space</kbd></dt><dd>Fire. Hold it for the machine gun, the turret and longer throws</dd>
          <dt><kbd>Shift</kbd></dt><dd>Drift, or use E. Hold it through a corner until blue sparks fly, then let go for a burst of speed</dd>
          <dt><kbd>Q</kbd></dt><dd>Look back</dd>
          <dt><kbd>H</kbd><kbd>T</kbd><kbd>M</kbd></dt><dd>Horn, chat, mirror</dd>
          <dt><kbd>Esc</kbd></dt><dd>Menu</dd>
        </dl>
        <h2>Phone</h2>
        <p className="note">Hold your left thumb down to go and slide it to steer. Your right thumb fires, brakes and drifts.</p>
        <h2>Gamepad</h2>
        <p className="note">Left stick to steer, triggers for go and brake, A to fire, B to drift, Y to look back.</p>
      </>}
      {tab === 'hotspot' && <>
        <ol className="steps">
          <li>One person turns on their phone's hotspot. That phone, or a laptop connected to it, hosts the match, because messages then travel the shortest way.</li>
          <li>The host opens this site and picks Host a match.</li>
          <li>Everyone else connects to the hotspot and scans the code on the host's screen, or types its four letters.</li>
          <li>Choose the match and start. Keep the host's screen on the game: if they switch apps, the match pauses.</li>
        </ol>
      </>}
    </Panel>
  );
}
