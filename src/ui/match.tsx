import { useEffect, useRef, useState } from 'react';
import { TEAM_NAMES } from '../view/kart';
import { ALL_WEAPONS, type WeaponId } from '../game/types';
import type { Game } from './game';
import { Icon } from './icons';
import { ChatBox } from './lobby';
import type { ResultRow } from '../net/protocol';
import { Face, IconButton, Panel, Pick } from './parts';
import { QUICK, type Prefs } from './store';
import { ARENA, BY, clock, count, MODE, modeName, place, times, WEAPON } from './words';
import { LADDER, MODES } from '../game/modes';
import { WEAPONS } from '../game/weapons';

export function Match({ game, practice, asking, prefs, setPrefs, onLeave }: { game: Game; practice: boolean; /** The "Leave the room?" question is open on top. */ asking: boolean; prefs: Prefs; setPrefs: (p: Prefs) => void; onLeave: () => void }) {
  const c = game.room!.client, st = c.state, h = game.hud, me = st.players.find((p) => p.slot === st.slot);
  const [menu, setMenu] = useState(false), [talk, setTalk] = useState(false);
  const mirror = useRef<HTMLDivElement>(null), bubbles = useRef<HTMLDivElement>(null), pops = useRef<HTMLDivElement>(null);
  const playing = (st.phase === 'playing' || st.phase === 'countdown') && !st.results;
  const set = st.settings, team = set?.teams ?? false, touch = game.controls.touch.used;

  useEffect(() => { game.controls.active = playing && h.driving && !menu && !talk && !asking && !st.paused; if (!game.controls.active) game.controls.clear(); return () => { game.controls.active = false; }; }, [game, playing, h.driving, menu, talk, asking, st.paused]);
  useEffect(() => {
    game.controls.onKey = (k) => {
      if (k === 'horn') c.send({ t: 'horn' });
      else if (k === 'mirror') setPrefs({ ...prefs, mirror: !prefs.mirror });
      else if (k === 'chat') setTalk(true);
      else setMenu(true);
    };
  });
  // In practice any weapon can be tried, from the menu or the number row.
  const tryOut = practice && set && MODES[set.mode].pickWeapons ? (w: WeaponId) => { const m = game.room?.host?.match, k = m?.karts.get(st.slot); if (m && k?.alive) { k.overdrive = k.blades = 0; m.give(k, w); } } : null;
  useEffect(() => { game.controls.onNumber = (n) => tryOut?.(ALL_WEAPONS[n]); });
  // Escape closes whatever is open, wherever the focus is.
  useEffect(() => {
    if (!menu && !talk) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setMenu(false); setTalk(false); } };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [menu, talk]);
  useEffect(() => { game.bubbles = bubbles.current; game.popLayer = pops.current; return () => { game.bubbles = game.popLayer = null; }; });
  // The mirror is drawn by the 3D view, straight into this frame's place on screen.
  useEffect(() => {
    const put = () => { const b = mirror.current?.getBoundingClientRect(); game.stage.mirror = b && prefs.mirror && playing ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
    put();
    addEventListener('resize', put);
    return () => { removeEventListener('resize', put); game.stage.mirror = null; };
  }, [game, prefs.mirror, playing]);

  if (st.podium) return <Podium game={game} onLeave={onLeave} />;
  if (st.results) return <ResultsView game={game} onLeave={onLeave} />;

  const now = performance.now(), notes = game.chat.filter((n) => now - n.at < 5000);
  const latest = new Map(notes.map((n) => [n.slot, n]));
  const top = h.rows.slice(0, touch || prefs.small ? 3 : 4), mine = h.rows.findIndex((r) => r.slot === st.slot);
  // Only one message holds the middle of the screen at a time.
  const stopped = st.paused || st.quiet, one = set?.modifiers.includes('glass'), low = (h.hp <= 30 || one) && h.alive;
  const who = (slot: number) => (slot === st.slot ? 'You' : st.players.find((p) => p.slot === slot)?.name ?? 'Someone');
  const has = (slot: number, what: string) => `${who(slot)} ${slot === st.slot ? 'have' : 'has'} ${what}`;
  const boss = h.rows.find((r) => r.titan), own = h.flags && me ? h.flags[me.team] : null, theirs = h.flags && me ? h.flags[1 - me.team] : null;
  // One line under the clock says where the thing everyone is after is now.
  const status: [string, string] | null = h.crownBy >= -1 && set?.mode === 'crown' ? ['crown', h.crownBy >= 0 ? has(h.crownBy, 'the core') : 'The core is free']
    : theirs?.holder === st.slot ? ['flag', own?.home ? 'Take it to your base' : 'Get your own flag back first'] : own && !own.home ? ['flag', own.holder >= 0 ? has(own.holder, 'your flag') : 'Your flag is lying about']
      : theirs && theirs.holder >= 0 ? ['flag', has(theirs.holder, 'their flag')]
        : set?.mode === 'titan' ? ['titan', boss ? (boss.slot === st.slot ? 'You are the titan' : `${boss.name} is the titan`) : 'The key is under the light'] : null;
  // Playing to a target: how far you have got. Playing to the clock: the time left.
  const got = team && me ? h.teams[me.team] : h.rows[mine]?.score ?? 0;
  const goal = set?.mode === 'lives' ? (h.driving ? `${count(got, 'lives')} left` : `${h.rows.filter((r) => !r.out).length} still in`)
    : set?.mode === 'ladder' ? `Step ${Math.min(got + 1, set.target)} of ${set.target}: ${WEAPON[LADDER[Math.min(got, set.target - 1)]].name}`
      : set?.format === 'score' ? `${team ? 'Your team' : 'You'}: ${got} of ${set.target}` : '';
  const watched = h.watching >= 0 ? st.players.find((p) => p.slot === h.watching) : null, d = game.death;
  const look = (on: boolean) => () => { game.controls.touch.behind = on; };
  return (
    <div className={`hud${touch && h.driving ? ' touch' : ''}${prefs.clean ? ' clean' : ''}`}>
      <div className="bubbles" ref={bubbles}>{[...latest.values()].filter((n) => n.slot !== st.slot).map((n) => <p key={n.id} data-slot={n.slot}>{n.text}</p>)}</div>
      <div className="pops" ref={pops} aria-hidden="true">{game.pops.map((p) => <b key={p.id} data-id={p.id} className={p.dmg >= 60 ? 'big' : ''}>{p.dmg}</b>)}</div>
      <div className="hurts" aria-hidden="true">{h.alive && game.hurts.filter((x) => now - x.at < 750).map((x) => <i key={x.id} className={x.big ? 'big' : ''} style={{ transform: `rotate(${x.turn}deg)` }} />)}</div>

      <div className="tl">
        {team && <p className="teams"><b className="t0">{TEAM_NAMES[0]} <i>{h.teams[0]}</i></b><b className="t1">{TEAM_NAMES[1]} <i>{h.teams[1]}</i></b></p>}
        {h.count === 0 && <div className="plate standing">
          {!team && h.driving && h.rows.length > 2 && <p className="rank"><b>{place(mine + 1)}</b> of {h.rows.length}</p>}
          <ol className="board">
            {top.map((r, i) => <li key={r.slot} className={`${r.slot === st.slot ? 'me' : ''}${r.out ? ' out' : ''}`}><span>{i + 1}</span><b>{r.name}</b>{r.away && <small>away</small>}{r.crown && <Icon n="crown" s={16} />}{r.flag && <Icon n="flag" s={16} />}{r.titan && <Icon n="titan" s={16} />}<i>{r.out ? 'out' : r.score}</i></li>)}
            {mine >= top.length && <li className="me"><span>{mine + 1}</span><b>{h.rows[mine].name}</b><i>{h.rows[mine].score}</i></li>}
          </ol>
        </div>}
      </div>

      <div className="tc">
        {prefs.mirror && <div className="mirror" ref={mirror} style={h.alive ? undefined : { visibility: 'hidden' }} onPointerDown={look(true)} onPointerUp={look(false)} onPointerCancel={look(false)} onPointerLeave={look(false)} onContextMenu={(e) => e.preventDefault()} />}
        {h.rows.length > 0 && (goal ? <p className="plate timer goal">{goal}</p> : <p className={`plate timer${h.timeLeft <= 10 && h.live ? ' last' : ''}`} role="timer">{h.timeLeft <= 10 && h.live ? `${Math.ceil(h.timeLeft)} seconds left` : game.extra ? `Extra time ${clock(h.timeLeft)}` : clock(h.timeLeft)}</p>)}
        {status && <p className="plate holder"><Icon n={status[0]} s={18} />{status[1]}</p>}
        {game.news && !stopped && <p className="news" key={game.news.id} aria-live="polite">{game.news.text}</p>}
      </div>

      <div className="tr">
        <div className="row">
          {(!game.room!.host || prefs.meter) && <span className="plate ping">{[!game.room!.host && (h.ping < 0 ? 'Ping' : `${h.ping} ms`), prefs.meter && `${h.fps} fps`].filter(Boolean).join(', ')}</span>}
          {touch && <IconButton icon="horn" label="Horn" onClick={() => c.send({ t: 'horn' })} />}
          {!practice && <IconButton icon="chat" label="Chat" onClick={() => setTalk(true)} />}
          <IconButton icon="menu" label="Menu" onClick={() => setMenu(true)} />
        </div>
        <ul className="feed">{game.feed.map((f) => <li key={f.id} className={f.mine ? 'mine' : ''}>{f.by ? <><b>{f.by}</b><Icon n={f.how} s={20} /><b>{f.to}</b></> : <><b>{f.to}</b> {f.how === 'fall' ? 'fell off' : 'blew up'}</>}</li>)}</ul>
        <ul className="notes" aria-live="polite">{notes.slice(-3).map((n) => <li key={n.id}><b>{st.players.find((p) => p.slot === n.slot)?.name}</b> {n.text}</li>)}</ul>
      </div>

      {h.count > 0 && !stopped && <div className="band count"><b className="big" key={h.count}>{h.count}</b><div><h2>{modeName(set!.mode, team)}</h2><p>{MODE[set!.mode].how}</p><p><b>{ARENA[st.arena!]}</b>{st.rounds > 1 && `, round ${st.round} of ${st.rounds}`}</p></div></div>}
      {game.banner && h.alive && !stopped && !h.frozen && <div className="band did" key={game.banner.id}><div>{game.banner.title && <p><b>{game.banner.title}</b></p>}<h2>You smashed {game.banner.name}</h2>{game.banner.line && <p className="say">{game.banner.line}</p>}</div></div>}
      {h.frozen && h.alive && !stopped && <div className="band did"><Icon n="cryo" s={40} /><div><h2>Frozen</h2><p>You thaw in a moment</p></div></div>}
      {!h.alive && h.live && d && !stopped && h.driving && <div className="band dead">
        {d.why === 'smashed' && <Face src={c.media.get(d.slot)?.face} slot={d.slot} size={64} />}
        <div>
          <h2>{d.why === 'own' ? 'You blew yourself up' : d.why === 'fall' ? 'You fell off' : d.how === 'fall' ? `${d.name} knocked you off` : `Smashed by ${d.name}'s ${BY[d.how]}`}</h2>
          {d.line ? <p>{d.line}</p> : <p>{d.why === 'fall' ? 'That costs a point' : ''}</p>}
        </div>
        <p className="back">Back in<b>{Math.max(1, h.respawn)}</b></p>
      </div>}
      {st.paused && <div className="band pause"><div><h2>Paused</h2><p>{game.room!.host ? 'Welcome back' : 'The host switched away. The match waits for them.'}</p></div></div>}
      {st.quiet && !st.paused && <div className="band pause"><div><h2>No signal from the host</h2><p>Trying to reach them again. Move closer to the hotspot phone.</p></div></div>}

      {watched && h.live && !stopped && <div className="plate watch">
        <IconButton icon="left" label="Previous driver" onClick={() => game.look(-1)} />
        <p><b>{watched.name}</b><small>{me?.watching ? 'You are watching' : 'You are out. Watch how it ends'}</small></p>
        <IconButton icon="right" label="Next driver" onClick={() => game.look(1)} />
      </div>}

      {h.alive && h.driving && <div className={`plate health${low ? ' low' : ''}`}>
        <b>{one ? 1 : h.hp}</b>
        <div><span className="strip"><i style={{ transform: `scaleX(${one ? 1 : h.hp / 100})` }} /></span>{one ? 'One hit and out' : low ? 'Low health' : 'Health'}</div>
      </div>}

      {h.driving && (touch ? <Touch game={game} /> : <Held game={game} />)}
      {touch && innerHeight > innerWidth && h.count > 0 && <p className="plate turn">Turn sideways for a wider view</p>}

      {talk && <div className="talk" onPointerDown={(e) => { if (e.target === e.currentTarget) setTalk(false); }}>
        <div className="talk-box">
          <div className="chips">{QUICK.map((q) => <button type="button" className="chip" key={q} onClick={() => { c.send({ t: 'chat', text: q }); setTalk(false); }}>{q}</button>)}</div>
          <div onSubmit={() => setTimeout(() => setTalk(false), 0)}><ChatBox game={game} label="Say something" focus={!touch} /></div>
        </div>
      </div>}
      {menu && <div className="veil"><Panel title="Menu" kind="setup" onBack={() => setMenu(false)} foot={<>
        <button type="button" className="btn quiet" onClick={onLeave}>{practice ? 'Leave practice' : game.room!.host ? 'Close the room' : 'Leave the room'}</button>
        {me?.admin && <button type="button" className="btn quiet" onClick={() => { c.send({ t: 'stop' }); setMenu(false); }}>End the match</button>}
        <button type="button" className="btn main" onClick={() => setMenu(false)}>Keep driving</button>
      </>}>
        <p className="note">The match keeps going while this is open.{!practice && st.code !== 'LAN' && <> Friends can still join with <b className="num-code">{st.code}</b>.</>}</p>
        {tryOut && <div className="stack">
          <Pick label="Try a weapon" value={h.weapon ?? ''} options={ALL_WEAPONS.map((v) => ({ v: v as string, name: WEAPON[v].name }))} onPick={(w) => { tryOut(w as WeaponId); setMenu(false); }} />
          {!touch && <p className="note">Or press 1 to 9, 0, - and = while driving.</p>}
        </div>}
        <PrefsForm prefs={prefs} setPrefs={setPrefs} />
      </Panel></div>}
    </div>
  );
}

/** The weapon in hand, what is left in it and how to use it. */
function Held({ game }: { game: Game }) {
  const h = game.hud, w = h.weapon, titan = game.room?.client.state.settings?.mode === 'titan';
  if (!w) return <div className="plate held none"><div><b>{h.titan ? 'You are the titan' : 'No weapon'}</b><span>{h.titan ? 'Drive into everyone' : titan ? 'Find the key' : h.carrying ? 'Not while carrying' : 'Drive into a crate'}</span></div></div>;
  const r = WEAPONS[w], running = r.timed && h.ammo < r.ammo, tip = running ? `${h.ammo} seconds left` : r.timed ? 'Space to switch on' : w === 'sticky' ? 'Hold Space, then let go' : r.hold ? `${h.ammo} left, hold Space` : 'Space to fire';
  return (
    <div className="plate held">
      <span className="plate slot"><Icon n={w} s={42} /></span>
      <div>
        <b>{WEAPON[w].name}</b>
        {h.charge > 0 ? <span className="strip wind"><i style={{ transform: `scaleX(${h.charge})` }} /></span>
          : r.ammo > 6 ? <span className="strip"><i style={{ transform: `scaleX(${Math.min(1, h.ammo / r.ammo)})` }} /></span>
            : <span className="pips" aria-label={`${h.ammo} left`}>{Array.from({ length: r.ammo }, (_, i) => <i key={i} className={i < h.ammo ? 'on' : ''} />)}</span>}
        <span>{tip}</span>
      </div>
    </div>
  );
}

export function PrefsForm({ prefs, setPrefs }: { prefs: Prefs; setPrefs: (p: Prefs) => void }) {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const set = (p: Partial<Prefs>) => setPrefs({ ...prefs, ...p });
  type Switch = { [K in keyof Prefs]: Prefs[K] extends boolean ? K : never }[keyof Prefs];
  const row = (k: Switch, name: string, how: string) => <label className="switch"><span><b>{name}</b><small>{how}</small></span><input type="checkbox" checked={prefs[k]} onChange={(e) => set({ [k]: e.target.checked })} /></label>;
  return (
    <>
      <label className="field">Volume: {prefs.volume ? `${Math.round(prefs.volume * 100)}%` : 'off'}<input type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => set({ volume: Number(e.target.value) })} /></label>
      <Pick label="Camera" value={prefs.camera} options={[{ v: 'near', name: 'Close' }, { v: 'normal', name: 'Normal' }, { v: 'wide', name: 'Wide' }]} onPick={(camera) => set({ camera })} />
      <Pick label="Graphics" value={prefs.quality} options={[{ v: 'auto', name: 'Automatic' }, { v: 'high', name: 'High' }, { v: 'low', name: 'Simple' }]} onPick={(quality) => set({ quality })} />
      <Pick label="Frames a second" value={prefs.fps} options={[{ v: 60, name: '60' }, { v: 30, name: '30, saves battery' }]} onPick={(fps) => set({ fps })} />
      {!!document.documentElement.requestFullscreen && <div className="row"><button type="button" className="btn quiet" onClick={() => { void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); }}>{full ? 'Leave full screen' : 'Full screen'}</button></div>}
      <div className="switches">
        {row('mirror', 'Rear-view mirror', 'See who is chasing you. M turns it on and off')}
        {row('tilt', 'Camera leans', 'Tips a little into turns')}
        {row('auto', 'Never stop', 'On phones, keep driving even when your steering thumb is up')}
        {row('pad', 'Gamepad', 'Left stick to steer, triggers for go and brake, A to fire, B to drift')}
        {row('small', 'Small scoreboard', 'Only the top three and you')}
        {row('meter', 'Show frame rate', 'Next to your ping')}
        {row('clean', 'Hide the screen text', 'For recording videos. Your driving buttons stay')}
      </div>
    </>
  );
}

/** Left thumb: hold to go, slide to steer, from wherever it lands. Right thumb fires. */
function Touch({ game }: { game: Game }) {
  const t = game.controls.touch, h = game.hud, [knob, setKnob] = useState<{ x: number; y: number; d: number } | null>(null);
  const from = useRef(0), thumb = useRef<number | null>(null);
  const hold = (k: 'fire' | 'brake' | 'drift') => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); t[k] = true; },
    onPointerUp: () => { t[k] = false; }, onPointerCancel: () => { t[k] = false; }, onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const R = 58, lift = (e: React.PointerEvent) => { if (thumb.current !== e.pointerId) return; thumb.current = null; t.steer = 0; t.down = false; setKnob(null); };
  return (
    <>
      <div className="steer" onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => { if (thumb.current !== null && t.down) return; thumb.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); from.current = e.clientX; t.down = true; const b = e.currentTarget.getBoundingClientRect(); setKnob({ x: e.clientX - b.left, y: e.clientY - b.top, d: 0 }); }}
        onPointerMove={(e) => { if (!knob || thumb.current !== e.pointerId) return; const d = Math.max(-R, Math.min(R, e.clientX - from.current)); t.steer = Math.abs(d) < 5 ? 0 : d / R; setKnob({ ...knob, d }); }}
        onPointerUp={lift} onPointerCancel={lift}>
        <span className="stick" style={knob ? { left: knob.x, top: knob.y, bottom: 'auto' } : undefined}><i style={{ transform: `translateX(${knob?.d ?? 0}px)` }} />{!knob && <b>Hold and slide</b>}</span>
      </div>
      <div className="pedals">
        <button type="button" className="pedal" aria-label="Drift" {...hold('drift')}><Icon n="drift" s={26} /></button>
        <button type="button" className="pedal" aria-label="Brake and reverse" {...hold('brake')}><Icon n="brake" s={25} /></button>
        <button type="button" className={`fire${h.weapon ? ' armed' : ''}`} style={h.charge ? { backgroundImage: `conic-gradient(var(--white) ${h.charge * 360}deg, transparent 0)` } : undefined} aria-label={h.weapon ? `Fire ${WEAPON[h.weapon].name}, ${h.ammo} left` : 'No weapon yet'} {...hold('fire')}>
          {h.weapon ? <><Icon n={h.weapon} s={36} /><b>{h.ammo}</b></> : <span>{h.titan ? 'Ram them' : h.carrying ? 'Hands full' : game.room?.client.state.settings?.mode === 'titan' ? 'Find the key' : 'Find a crate'}</span>}
        </button>
      </div>
    </>
  );
}

function useCountdown(at: number) {
  const [, t] = useState(0);
  useEffect(() => { const i = setInterval(() => t((n) => n + 1), 250); return () => clearInterval(i); }, []);
  return Math.max(0, Math.ceil((at - performance.now()) / 1000));
}

function ResultsView({ game, onLeave }: { game: Game; onLeave: () => void }) {
  const c = game.room!.client, st = c.state, r = st.results!, left = useCountdown(st.nextAt), me = st.players.find((p) => p.slot === st.slot);
  // By person, not seat: someone who joined just now may sit where a bot was.
  const mineRow = (x: ResultRow) => !x.bot && x.pid === me?.pid;
  const i = r.rows.findIndex(mineRow), cup = r.rounds > 1, team = r.teams;
  const teams = [0, 1].map((t) => r.rows.filter((x) => x.team === t).reduce((s, x) => s + x.score, 0));
  const title = team ? (teams[0] === teams[1] ? 'A draw' : `${TEAM_NAMES[teams[0] > teams[1] ? 0 : 1]} win ${Math.max(...teams)} to ${Math.min(...teams)}`) : i === 0 ? 'You win' : `${r.rows[0]?.name ?? 'Nobody'} wins`;
  const name = (pid: string) => r.rows.find((x) => x.pid === pid)?.name ?? '';
  const mine = me ? r.grudges.filter(([a, b]) => a === me.pid || b === me.pid).sort((a, b) => b[2] - a[2]).slice(0, 2) : [];
  const last = r.round >= r.rounds;
  return (
    <div className="veil clear">
      <Panel kind="results" title={title} foot={<>
        <button type="button" className="btn quiet" onClick={onLeave}>Leave</button>
        {me?.admin ? <button type="button" className="btn main" onClick={() => c.send({ t: 'next' })}>{last ? (cup ? 'To the podium' : 'Back to the room') : `Start round ${r.round + 1}`}</button> : <p className="note wait">{st.paused ? 'Waiting for the host to come back' : `${last ? (cup ? 'Podium' : 'Back to the room') : `Round ${r.round + 1}`} in ${left} s`}</p>}
      </>}>
        <p className="note">{i >= 0 ? `You finished ${place(i + 1)}. ` : me?.watching ? 'You watched this round. ' : 'You joined after this round. '}{modeName(r.mode, team)}, {ARENA[r.arena]}{cup && `, round ${r.round} of ${r.rounds}`}.</p>
        <table className="table">
          <thead><tr><th>Driver</th><th>{MODE[r.mode].score}</th><th className="tiny-off">Smashes</th><th className="slim-off">Smashed</th>{cup && <th>Points</th>}</tr></thead>
          <tbody>{r.rows.map((x, k) => <tr key={x.slot} className={mineRow(x) ? 'me' : ''}><td><span className="pos">{k + 1}</span><Face src={x.bot ? '' : c.media.get(x.slot)?.face} slot={x.slot} size={32} /><span className="who"><b>{x.name}</b>{(x.bot || team) && <small>{team ? `${TEAM_NAMES[x.team]}${x.bot ? ', bot' : ''}` : 'Bot'}</small>}</span>{team && <i className={`dot slim-off t${x.team}`} />}</td><td>{x.score}</td><td className="tiny-off">{x.smashes}</td><td className="slim-off">{x.deaths}</td>{cup && <td>{x.points}</td>}</tr>)}</tbody>
        </table>
        {i >= 0 && r.rows[i].streak > 2 && <p className="note">Your best run was {r.rows[i].streak} smashes without being smashed.</p>}
        {mine.map(([a, b, n]) => <p className="note" key={a + b}>{a === me!.pid ? `You smashed ${name(b)} ${times(n)}.` : `${name(a)} smashed you ${times(n)}.`}</p>)}
      </Panel>
    </div>
  );
}

function Podium({ game, onLeave }: { game: Game; onLeave: () => void }) {
  const c = game.room!.client, st = c.state, rows = st.podium!, me = st.players.find((p) => p.slot === st.slot);
  return (
    <div className="veil clear">
      <Panel kind="results" title={rows[0].slot === st.slot ? 'You win the tournament' : `${rows[0].name} wins the tournament`} foot={<>
        <button type="button" className="btn quiet" onClick={onLeave}>Leave</button>
        {me?.admin ? <button type="button" className="btn main" onClick={() => c.send({ t: 'next' })}>Back to the room</button> : <p className="note wait">Going back to the room soon</p>}
      </>}>
        <ol className="podium">{[1, 0, 2].map((k) => rows[k] && <li key={k} className={`p${k + 1}`}><Face src={c.media.get(rows[k].slot)?.face} slot={rows[k].slot} size={k ? 64 : 88} /><b>{rows[k].name}</b><span>{place(k + 1)}<small>{rows[k].points} points</small></span></li>)}</ol>
        {rows.length > 3 && <p className="note">{rows.slice(3).map((r, i) => `${place(i + 4)} ${r.name} ${r.points}`).join(', ')}</p>}
      </Panel>
    </div>
  );
}
