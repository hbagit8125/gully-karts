/** Keyboard, touch and gamepad, all turned into the same four things. */
import type { Input } from '../game/types';

const NUMBERS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'];

export class Controls {
  /** Phones: keep going without a thumb on the screen. Off means the kart goes while you steer. */
  auto = false;
  touch = { steer: 0, brake: false, down: false, fire: false, drift: false, behind: false, used: matchMedia('(pointer: coarse)').matches };
  /** Whether a gamepad may drive. */
  pad = true;
  onKey: (k: 'horn' | 'mirror' | 'chat' | 'menu') => void = () => {};
  /** Practice: the number row picks a weapon, counting from 0. */
  onNumber: (n: number) => void = () => {};
  /** Off while a menu or the chat box is open. */
  active = false;
  private keys = new Set<string>();
  private smooth = 0;
  private tabbing = false;

  constructor() {
    addEventListener('keydown', (e) => {
      if (!this.active || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
      const k = e.code;
      // Someone moving through the buttons with Tab wants Enter and Space to press them. After a
      // mouse click a button keeps the focus too, but there Space must still fire.
      if (k === 'Tab') this.tabbing = true;
      if ((k === 'Enter' || k === 'Space') && this.tabbing && (e.target as HTMLElement)?.closest?.('button')) return;
      if (/^(Arrow|Space|Shift)/.test(k)) e.preventDefault();
      if (!e.repeat) {
        if (k === 'KeyH') this.onKey('horn');
        else if (k === 'KeyM') this.onKey('mirror');
        else if (k === 'KeyT' || k === 'Enter') { e.preventDefault(); this.onKey('chat'); }
        else if (k === 'Escape') this.onKey('menu');
        else if (NUMBERS.includes(k)) this.onNumber(NUMBERS.indexOf(k));
      }
      this.keys.add(k);
      if (/^(Key[WASD]|Arrow)/.test(k)) {
        this.tabbing = false;
        if (this.touch.used) Object.assign(this.touch, { steer: 0, brake: false, down: false, fire: false, drift: false, used: false });
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    const button = (e: PointerEvent) => (e.target as Element | null)?.closest?.<HTMLElement>('button, label') ?? null;
    // A panel can open under a finger that is already down, for example when the clock runs out while
    // someone is firing. Lifting that finger must not press whatever button is now beneath it.
    let pressed: HTMLElement | null = null;
    addEventListener('pointerdown', (e) => {
      this.tabbing = false;
      if (this.active && e.pointerType === 'touch') this.touch.used = true; // Back to the screen after using keys.
      if (e.isPrimary) pressed = button(e);
    }, true);
    addEventListener('click', (e) => { const b = button(e as PointerEvent); if (e.detail > 0 && b?.tagName === 'BUTTON' && b !== pressed) { e.preventDefault(); e.stopPropagation(); } }, true);
    // Browsers only send a click for the first finger down. While a thumb is steering, taps from
    // the other hand would do nothing, so turn those into clicks here.
    let second: { id: number; button: HTMLElement } | null = null;
    addEventListener('pointerdown', (e) => { const b = button(e); if (e.pointerType === 'touch' && !e.isPrimary && b) second = { id: e.pointerId, button: b }; });
    addEventListener('pointerup', (e) => { if (second?.id === e.pointerId) { const b = second.button; second = null; if (button(e) === b) b.click(); } });
  }
  clear() {
    this.keys.clear();
    Object.assign(this.touch, { steer: 0, brake: false, down: false, fire: false, drift: false, behind: false });
  }
  /** Held to see what is behind: Q, Y on a gamepad, or a finger on the mirror. */
  get behind() { return this.active && (this.keys.has('KeyQ') || this.touch.behind || (this.pad && !!navigator.getGamepads?.().find((p) => p?.connected)?.buttons[3]?.pressed)); }
  /** Whether fire is down right now, without counting as a turn of the controls. */
  get firing() { return this.active && (this.keys.has('Space') || this.touch.fire || (this.pad && !!navigator.getGamepads?.().find((p) => p?.connected)?.buttons[0]?.pressed)); }
  read = (): Input => {
    if (!this.active) return { steer: 0, throttle: 0, fire: false };
    const k = (...c: string[]) => c.some((x) => this.keys.has(x));
    let steer = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    // Keys are all or nothing, so ease them in a little.
    this.smooth += (steer - this.smooth) * 0.45;
    steer = Math.abs(this.smooth) < 0.02 ? 0 : this.smooth;
    let throttle = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0), fire = k('Space');
    if (this.touch.used) {
      steer = this.touch.steer;
      throttle = this.touch.brake ? -1 : this.touch.down || this.auto ? 1 : 0;
    }
    fire ||= this.touch.fire;
    // E does the same as Shift, for anyone whose computer reacts to Shift being pressed many times.
    let drift = k('ShiftLeft', 'ShiftRight', 'KeyE') || this.touch.drift;
    const pad = this.pad ? navigator.getGamepads?.().find((p) => p?.connected) : null;
    if (pad) {
      if (Math.abs(pad.axes[0]) > 0.12) steer = pad.axes[0];
      const go = pad.buttons[7]?.value ?? 0, stop = pad.buttons[6]?.value ?? 0;
      if (go > 0.05 || stop > 0.05) throttle = go - stop;
      fire ||= !!pad.buttons[0]?.pressed;
      drift ||= !!(pad.buttons[1]?.pressed || pad.buttons[5]?.pressed);
    }
    return { steer, throttle, fire, drift };
  };
}
