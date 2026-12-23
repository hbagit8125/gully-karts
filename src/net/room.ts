/**
 * Joins phones into a room. Two ways to do it:
 *  - on the website: phones are introduced through a small public server, then talk directly (WebRTC)
 *  - from the laptop server: everything goes over one WebSocket on the local network
 */
import { Client } from './client';
import { HostSession } from './host';
import { pair } from './loopback';
import type { Link, Profile } from './protocol';

/** A profile plus the secret that gets this phone its seat back. */
export type Self = Profile & { key: string };

export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O: they look like 1 and 0
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => CODE_LETTERS[n % CODE_LETTERS.length]).join('');
export const cleanCode = (s: string) => s.toUpperCase().split('').filter((c) => CODE_LETTERS.includes(c)).join('').slice(0, 4);

export interface Room {
  client: Client;
  host: HostSession | null;
  /** How this phone reached the host, once known. */
  route: () => Promise<string>;
  leave: () => void;
}

/** Only addresses on the same network are ever tried, so a match can't quietly go over the internet. */
const RTC: RTCConfiguration = { iceServers: [] };
const signalBase = () => (import.meta.env.VITE_SIGNAL_URL as string | undefined) ?? 'wss://0.peerjs.com/peerjs';
const peerName = (code: string) => `gully-karts-1-${code}`;

type Signal = { type: string; src?: string; dst?: string; payload?: { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit; msg?: string } };

/** Speaks the PeerJS server's protocol: just enough to pass an offer, an answer and addresses. */
class Signals {
  onmessage: (m: Signal) => void = () => {};
  private ws: WebSocket | null = null;
  private beat = 0;
  private closed = false;
  constructor(readonly id: string, private keep: boolean) {}

  open(): Promise<void> {
    return new Promise((yes, no) => {
      const token = Math.random().toString(36).slice(2);
      const ws = (this.ws = new WebSocket(`${signalBase()}?key=peerjs&id=${encodeURIComponent(this.id)}&token=${token}&version=1.5.4`));
      const late = setTimeout(() => { no(new Error('introduce')); ws.close(); }, 12_000);
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data) as Signal;
        if (m.type === 'OPEN') { clearTimeout(late); yes(); }
        else if (m.type === 'ID-TAKEN') { clearTimeout(late); no(new Error('taken')); }
        else if (m.type === 'ERROR') { clearTimeout(late); no(new Error('introduce')); }
        else this.onmessage(m);
      };
      ws.onerror = () => { clearTimeout(late); no(new Error('introduce')); };
      ws.onclose = () => {
        clearInterval(this.beat);
        // The host stays findable, so a friend whose phone dropped can come back.
        if (this.keep && !this.closed) setTimeout(() => { if (!this.closed) this.open().catch(() => {}); }, 3000);
      };
      this.beat = window.setInterval(() => ws.readyState === 1 && ws.send('{"type":"HEARTBEAT"}'), 5000);
    });
  }
  send(type: string, dst: string, payload: object) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type, dst, payload }));
  }
  close() { this.closed = true; clearInterval(this.beat); this.ws?.close(); }
}

/** Two channels on one connection: "fast" may lose messages, "sure" never does. */
function rtcLink(pc: RTCPeerConnection): { link: Link; ready: Promise<void> } {
  const sure = pc.createDataChannel('sure', { negotiated: true, id: 1 });
  const fast = pc.createDataChannel('fast', { negotiated: true, id: 2, ordered: false, maxRetransmits: 0 });
  fast.binaryType = 'arraybuffer';
  let over = false;
  const link: Link = {
    // If Wi-Fi stalls, skip positions rather than queue up old ones.
    fast: (d) => { if (fast.readyState === 'open' && fast.bufferedAmount < 16_000) fast.send(d as Uint8Array<ArrayBuffer>); },
    sure: (t) => { if (sure.readyState === 'open') sure.send(t); },
    onfast() {}, onsure() {}, onclose() {},
    close: () => { if (!over) { over = true; pc.close(); link.onclose(); } },
  };
  sure.onmessage = (e) => link.onsure(e.data);
  fast.onmessage = (e) => link.onfast(new Uint8Array(e.data));
  sure.onclose = () => link.close();
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') link.close(); };
  const open = (c: RTCDataChannel) => new Promise<void>((y) => { if (c.readyState === 'open') y(); else c.onopen = () => y(); });
  return { link, ready: Promise.all([open(sure), open(fast)]).then(() => {}) };
}

async function rtcRoute(pc: RTCPeerConnection): Promise<string> {
  const s = await pc.getStats();
  let out = 'Direct';
  s.forEach((r) => {
    if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.selected)) {
      const l = s.get(r.localCandidateId), m = s.get(r.remoteCandidateId);
      if (l && m) out = l.candidateType === 'relay' || m.candidateType === 'relay' ? 'Through a relay' : 'Direct, phone to phone';
    }
  });
  return out;
}

function seat(link: Link, me: Self): Client {
  const c = new Client(link);
  c.hello(me, me.key);
  return c;
}

/** Opens a room on this phone and takes the first seat in it. */
export async function hostRoom(me: Self, online: boolean): Promise<Room> {
  let code = makeCode(), signals: Signals | null = null;
  if (online) for (let i = 0; ; i++) {
    signals = new Signals(peerName(code), true);
    try { await signals.open(); break; } catch (e) {
      signals.close();
      if ((e as Error).message !== 'taken' || i > 4) throw e;
      code = makeCode();
    }
  }
  const host = new HostSession({ code });
  const peers = new Map<string, RTCPeerConnection>();
  if (signals) {
    const s = signals;
    s.onmessage = async (m) => {
      if (!m.src) return;
      if (m.type === 'OFFER' && m.payload?.sdp) {
        peers.get(m.src)?.close();
        const pc = new RTCPeerConnection(RTC), src = m.src;
        peers.set(src, pc);
        const { link, ready } = rtcLink(pc);
        pc.onicecandidate = (e) => e.candidate && s.send('CANDIDATE', src, { ice: e.candidate.toJSON() });
        ready.then(() => host.connect(link));
        await pc.setRemoteDescription(m.payload.sdp);
        await pc.setLocalDescription();
        s.send('ANSWER', src, { sdp: pc.localDescription });
      } else if (m.type === 'CANDIDATE' && m.payload?.ice) await peers.get(m.src)?.addIceCandidate(m.payload.ice).catch(() => {});
    };
  }
  const [mine, theirs] = pair();
  host.connect(theirs, true, true);
  const client = seat(mine, me);
  // Browsers freeze a hidden page, so tell everyone the match is waiting rather than letting it stutter.
  const seen = () => host.pause(document.hidden);
  document.addEventListener('visibilitychange', seen);
  return {
    client, host, route: async () => 'This phone is the host',
    leave: () => {
      document.removeEventListener('visibilitychange', seen);
      host.close();
      signals?.close();
      setTimeout(() => peers.forEach((p) => p.close()), 300);
      client.state.status = 'closed';
    },
  };
}

/** Finds a room by its code and connects straight to the phone hosting it. */
export async function joinRoom(code: string, me: Self, step: (s: 'finding' | 'linking') => void): Promise<Room> {
  step('finding');
  const s = new Signals(`gully-guest-${crypto.randomUUID()}`, false);
  await s.open();
  const pc = new RTCPeerConnection(RTC), { link, ready } = rtcLink(pc);
  try {
    await new Promise<void>((yes, no) => {
      const early: RTCIceCandidateInit[] = [];
      let answered = false;
      const late = setTimeout(() => no(new Error(answered ? 'direct' : 'missing')), 14_000);
      s.onmessage = async (m) => {
        if (m.type === 'ANSWER' && m.payload?.sdp) {
          answered = true;
          step('linking');
          await pc.setRemoteDescription(m.payload.sdp);
          for (const c of early) await pc.addIceCandidate(c).catch(() => {});
        } else if (m.type === 'CANDIDATE' && m.payload?.ice) { if (answered) await pc.addIceCandidate(m.payload.ice).catch(() => {}); else early.push(m.payload.ice); }
        else if (m.type === 'EXPIRE') { clearTimeout(late); no(new Error('missing')); }
      };
      pc.onicecandidate = (e) => e.candidate && s.send('CANDIDATE', peerName(code), { ice: e.candidate.toJSON() });
      ready.then(() => { clearTimeout(late); yes(); });
      pc.setLocalDescription().then(() => s.send('OFFER', peerName(code), { sdp: pc.localDescription }));
    });
  } catch (e) { pc.close(); s.close(); throw e; }
  s.close();
  const client = seat(link, me);
  return { client, host: null, route: () => rtcRoute(pc), leave: () => client.leave() };
}

/** Laptop server on the same network: no introductions needed. */
export async function joinLan(me: Self): Promise<Room> {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/play`);
  ws.binaryType = 'arraybuffer';
  const link: Link = {
    fast: (d) => { if (ws.readyState === 1 && ws.bufferedAmount < 16_000) ws.send(d as Uint8Array<ArrayBuffer>); },
    sure: (t) => { if (ws.readyState === 1) ws.send(t); },
    onfast() {}, onsure() {}, onclose() {}, close: () => ws.close(),
  };
  await new Promise<void>((y, n) => { ws.onopen = () => y(); ws.onerror = () => n(new Error('lan')); });
  ws.onmessage = (e) => (typeof e.data === 'string' ? link.onsure(e.data) : link.onfast(new Uint8Array(e.data)));
  ws.onclose = () => link.onclose();
  const client = seat(link, me);
  return { client, host: null, route: async () => 'Laptop on this network', leave: () => client.leave() };
}

/**
 * Phones may hide their local address from each other until the page is allowed to use the
 * microphone. Asking once, and letting go straight away, can be what makes a direct link work.
 */
export async function unlockDirect(): Promise<boolean> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    setTimeout(() => s.getTracks().forEach((t) => t.stop()), 20_000);
    return true;
  } catch { return false; }
}
