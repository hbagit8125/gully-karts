import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { MINUTES, MODE_IDS, MODES, toggleTwist } from '../game/modes';
import { ALL_MODIFIERS, ALL_WEAPONS, type ArenaId, type Settings, type WeaponId } from '../game/types';
import { WEAPONS } from '../game/weapons';
import { LIMITS } from '../net/protocol';
import { TEAM_NAMES } from '../view/kart';
import type { Game } from './game';
import { Icon } from './icons';
import { Face, Panel, Pick, Tabs, Toggles } from './parts';
import { READY_RULES, saved, type Rule } from './store';
import { amount, ARENA, count, MODE, MODIFIER, modeName, PLACE, WEAPON } from './words';

/** Small pictures of the arenas, made by `npm run arenas`. */
const PICTURES = import.meta.glob<string>('./arenas/*.jpg', { eager: true, query: '?url', import: 'default' });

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
      setQr(await QRCode.toDataURL(u, { margin: 1, width: 360, color: { dark: '#111a2d', light: '#ffffff' } }));
    })();
  }, [code, lan]);
  return (
    <div className="invite">
      {qr && <img src={qr} width={132} height={132} alt={`QR code to join room ${code}`} />}
      <div>
        <ol>
          <li>Friends connect to your hotspot</li>
          <li>They scan this code</li>
        </ol>
        {lan && <p className="address num-code">{url.replace(/^https?:\/\/|\/$/g, '')}</p>}
        <button type="button" className="btn quiet slim" onClick={async () => { if (await copy(url)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }}>{copied ? 'Copied' : 'Copy link'}</button>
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

type Page = 'room' | 'match' | 'weapons' | 'rules';
/** Room for the players' own slab beside the rules. */
const useWide = () => {
  const q = useMemo(() => matchMedia('(min-width: 1140px) and (min-height: 461px)'), []), [wide, setWide] = useState(q.matches);
  useEffect(() => { const f = () => setWide(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, [q]);
  return wide;
};
const reach = (w: WeaponId) => { const b = WEAPONS[w].blast; return `${amount(w)}${b ? `, ${b.r} m blast` : ''}`; };

export function Lobby({ game, practice, onLeave, onGarage }: { game: Game; practice: boolean; onLeave: () => void; onGarage: () => void }) {
  const { client } = game.room!, st = client.state, s = st.settings, me = st.players.find((p) => p.slot === st.slot), wide = useWide();
  const [rules, setRules] = useState<Rule[]>(() => saved.rules()), [naming, setNaming] = useState<string | null>(null), [check, setCheck] = useState(false), [page, setPage] = useState<Page>(practice ? 'match' : 'room');
  // The chosen arena turns slowly behind the slabs.
  useEffect(() => { if (s) game.scene = s.arena === 'random' ? { show: 'kart' } : { show: 'arena', arena: s.arena }; return () => { game.scene = { show: 'kart' }; }; }, [game, s?.arena, !s]);
  if (!s || !me) return <Panel title="Joining"><p className="note">Taking your seat.</p></Panel>;
  const admin = me.admin, set = (n: Partial<Settings>) => client.send({ t: 'set', settings: n }), all = [...READY_RULES, ...rules];
  const same = (r: Rule) => (['mode', 'arena', 'format', 'teams', 'rounds'] as const).every((k) => r.settings[k] === s[k]) && (s.format === 'time' ? r.settings.minutes === s.minutes : r.settings.target === s.target) && r.settings.weapons.join() === s.weapons.join() && r.settings.modifiers.join() === s.modifiers.join();
  const lan = st.code === 'LAN', open = Math.max(0, s.maxPlayers - st.players.length), rule = MODES[s.mode], split = wide && !practice;
  const at: Page = page === 'room' && (split || practice) ? 'match' : page;
  const until = s.format === 'time' ? `${s.minutes} ${s.minutes === 1 ? 'minute' : 'minutes'}` : s.mode === 'lives' ? `${count(s.target, 'lives')} each` : `first to ${count(s.target, s.mode)}`;

  const people = <>
    {admin && <Invite code={st.code} />}
    <h2>Players, {st.players.length} of {s.maxPlayers}</h2>
    <ul className="players">
      {st.players.map((p) => (
        <li key={p.slot}>
          <Face src={client.media.get(p.slot)?.face} slot={p.slot} size={40} />
          <span className="who"><b>{p.name}</b><small>{[p.slot === st.slot && 'You', p.admin && 'Host', p.away ? 'Away' : !p.admin && p.ping >= 0 && `${p.ping} ms`, p.watching ? 'Watching' : s.teams && TEAM_NAMES[p.team]].filter(Boolean).join(', ')}</small></span>
          {admin && !p.admin && <button type="button" className="btn quiet slim" onClick={() => client.send({ t: 'kick', slot: p.slot })}>Remove</button>}
        </li>
      ))}
    </ul>
    <p className="note">{open === 0 ? 'The room is full.' : s.bots ? `${open} ${open === 1 ? 'bot fills' : 'bots fill'} the empty ${open === 1 ? 'place' : 'places'}.` : `${open} ${open === 1 ? 'place' : 'places'} free.`}</p>
    <div className="row">
      <button type="button" className="btn quiet slim" onClick={onGarage}>Edit your kart</button>
      {!admin && <button type="button" className="btn quiet slim" onClick={() => setCheck(true)}>Check connection</button>}
      {(s.watch || me.watching) && <button type="button" className="btn quiet slim" onClick={() => client.send({ t: 'watch', on: !me.watching })}>{me.watching ? 'Drive instead' : 'Just watch'}</button>}
      {s.teams && !me.watching && <button type="button" className="btn quiet slim" onClick={() => client.send({ t: 'team', team: me.team ? 0 : 1 })}>Switch team</button>}
    </div>
    <h2>Chat</h2>
    <ul className="chat-log" aria-live="polite">{game.chat.slice(-6).map((c) => <li key={c.id}><b>{st.players.find((p) => p.slot === c.slot)?.name ?? 'Someone'}</b> {c.text}</li>)}{!game.chat.length && <li className="dim">Say hello while everyone joins.</li>}</ul>
    <ChatBox game={game} label="Message the room" />
  </>;

  return (
    <>
      <Panel title={practice ? 'Practice' : lan ? 'Laptop room' : 'Room'} kind={`setup${practice ? '' : ' room'}`} onBack={onLeave}
        aside={practice ? <button type="button" className="btn quiet slim" onClick={onGarage}>Garage</button> : !lan && <p className="room-code"><b className="num-code">{st.code}</b></p>}
        tabs={<Tabs value={at} onPick={setPage} options={[...(split || practice ? [] : [['room', 'Players']] as const), ['match', 'Match'], ['weapons', 'Weapons'], ['rules', 'Rules']] as [Page, string][]} />}
        foot={<>
          <p className="sum"><b>{modeName(s.mode, s.teams)}, {until}</b><small>{ARENA[s.arena]}{s.rounds > 1 && `, ${s.rounds} rounds`}{s.modifiers.length > 0 && `, ${s.modifiers.map((m) => MODIFIER[m].name.toLowerCase()).join(', ')}`}</small></p>
          {admin ? <button type="button" className="btn main" onClick={() => client.send({ t: 'start' })}>{s.rounds > 1 ? 'Start the tournament' : 'Start the match'}</button> : <p className="note wait" aria-live="polite">{st.quiet ? 'No signal from the host. Trying again' : `Waiting for ${st.players.find((p) => p.admin)?.name ?? 'the host'} to start`}</p>}
        </>}>
        {at === 'room' && people}
        {at === 'match' && <>
          <fieldset className="pick" disabled={!admin}>
            <legend>Mode</legend>
            <div className="modes">{MODE_IDS.map((v) => <button type="button" key={v} className="mode" aria-pressed={s.mode === v} onClick={() => set({ mode: v })}><Icon n={v} s={26} />{MODE[v].name}</button>)}</div>
            <p className="note">{MODE[s.mode].how}.</p>
          </fieldset>
          <fieldset className="pick" disabled={!admin}>
            <legend>Arena</legend>
            <div className="arenas">{(Object.keys(ARENA) as (ArenaId | 'random')[]).map((v) => (
              <button type="button" key={v} className="arena" aria-pressed={s.arena === v} onClick={() => set({ arena: v })}>
                {PICTURES[`./arenas/${v}.jpg`] ? <img src={PICTURES[`./arenas/${v}.jpg`]} alt="" width={160} height={90} /> : <span className="any"><Icon n="shuffle" s={34} /></span>}
                <b>{ARENA[v]}</b>
              </button>
            ))}</div>
          </fieldset>
          <div className="pair">
            {rule.ends.length > 1 && <Pick label="Play until" value={s.format} disabled={!admin} options={[{ v: 'time', name: 'Time is up' }, { v: 'score', name: 'A target' }]} onPick={(format) => set({ format })} />}
            {s.format === 'time' ? <Pick label="Minutes" value={s.minutes} disabled={!admin} options={MINUTES.map((v) => ({ v, name: String(v) }))} onPick={(minutes) => set({ minutes })} />
              : <Pick label={s.mode === 'lives' ? 'Lives each' : `First to, in ${MODE[s.mode].unit}`} value={s.target} disabled={!admin} options={rule.targets.map((v) => ({ v, name: String(v) }))} onPick={(target) => set({ target })} />}
            {rule.teams === 'choose' && <Pick label="Sides" value={s.teams ? 1 : 0} disabled={!admin} options={[{ v: 0, name: 'Everyone alone' }, { v: 1, name: 'Two teams' }]} onPick={(v) => set({ teams: v === 1 })} />}
          </div>
        </>}
        {at === 'weapons' && (rule.pickWeapons ? <>
          <Toggles label={s.weapons.length ? `${s.weapons.length} of ${ALL_WEAPONS.length} in the crates` : 'No weapons, so only ramming counts'} values={s.weapons} disabled={!admin} options={ALL_WEAPONS.map((v) => ({ v, name: WEAPON[v].name, how: reach(v), icon: v }))} onChange={(weapons) => set({ weapons })} />
          {admin && <div className="row">
            <button type="button" className="btn quiet slim" onClick={() => set({ weapons: [...ALL_WEAPONS] })}>All on</button>
            <button type="button" className="btn quiet slim" onClick={() => set({ weapons: [] })}>All off</button>
            <button type="button" className="btn quiet slim" onClick={() => { const w = ALL_WEAPONS.filter(() => Math.random() < 0.45); set({ weapons: w.length ? w : ['rocket'] }); }}>Pick at random</button>
          </div>}
        </> : <p className="note">{s.mode === 'ladder' ? 'Every crate gives you the weapon for your step. Everyone climbs the same steps.' : 'There are no weapons in this mode, only the titan.'}</p>)}
        {at === 'rules' && <>
          <Pick label="Ready-made matches" value={all.find(same)?.name ?? ''} disabled={!admin} options={all.map((r) => ({ v: r.name, name: r.name }))}
            onPick={(n) => { const r = [...rules, ...READY_RULES].find((x) => x.name === n)!; set({ ...r.settings, maxPlayers: s.maxPlayers, bots: s.bots }); }} />
          {admin && (naming === null
            ? <div className="row"><button type="button" className="btn quiet slim" onClick={() => setNaming('')}>Save this match</button>{rules.length > 0 && <button type="button" className="btn quiet slim" onClick={() => { setRules([]); saved.setRules([]); }}>Clear saved matches</button>}</div>
            : <form className="chat-form" onSubmit={(e) => { e.preventDefault(); let n = naming.trim(); if (READY_RULES.some((x) => x.name.toLowerCase() === n.toLowerCase())) n = `My ${n}`; if (n) { const r = [...rules.filter((x) => x.name !== n), { name: n, settings: s }].slice(-8); setRules(r); saved.setRules(r); } setNaming(null); }}>
              <input autoFocus value={naming} maxLength={18} aria-label="Name for this match" placeholder="Name for this match" onChange={(e) => setNaming(e.target.value)} />
              <button type="submit" className="btn">Save</button>
            </form>)}
          <Toggles label="Twists" values={s.modifiers} disabled={!admin} options={ALL_MODIFIERS.map((v) => ({ v, name: MODIFIER[v].name, how: MODIFIER[v].how }))} onChange={(_, m) => set({ modifiers: toggleTwist(s.modifiers, m) })} />
          <div className="pair">
            <Pick label="Karts" value={s.maxPlayers} disabled={!admin} options={[2, 4, 6, 8, 10, 12].map((v) => ({ v, name: String(v) }))} onPick={(maxPlayers) => set({ maxPlayers })} />
            <Pick label="Empty places" value={s.bots ? 1 : 0} disabled={!admin} options={[{ v: 1, name: 'Bots' }, { v: 0, name: 'Leave empty' }]} onPick={(v) => set({ bots: v === 1 })} />
            <Pick label="Rounds" value={s.rounds} disabled={!admin} options={[1, 3, 5].map((v) => ({ v, name: v === 1 ? '1' : `${v}, tournament` }))} onPick={(rounds) => set({ rounds })} />
            {!practice && <Pick label="Watching" value={s.watch ? 1 : 0} disabled={!admin} options={[{ v: 1, name: 'Allowed' }, { v: 0, name: 'Everyone plays' }]} onPick={(v) => set({ watch: v === 1 })} />}
          </div>
        </>}
      </Panel>
      {split ? <aside className="side" aria-label="Players">{people}</aside> : practice && <div className="caption"><b>{ARENA[s.arena]}</b><p className="note">{PLACE[s.arena]}.</p></div>}
      {check && <Check game={game} onClose={() => setCheck(false)} />}
    </>
  );
}
