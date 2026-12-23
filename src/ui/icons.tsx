import type { ArenaId, ModeId, WeaponId } from '../game/types';

const F = { fill: 'currentColor', stroke: 'none' } as const;
/** Cut-outs in a filled shape show whatever is behind the icon. */
const HOLE = { fill: 'var(--behind, var(--paper))', stroke: 'none' } as const;
const BOLT = 'M13.500 2 5 13.500h5.500L9.500 22 19 9.800h-5.800z';
const HEX = 'M12 2.200 20.500 7v10L12 21.800 3.500 17V7z';
const P: Record<string, React.ReactNode> = {
  // Weapons: solid shapes that read at a glance.
  rocket: <><path {...F} d="M21.500 2.500c-5.500 0-9.500 2-12 5.500L5 8.500 2.500 12l4 .5 5 5 .5 4 3.500-2.500.5-4.500c3.500-2.500 5.500-6.500 5.500-12z" /><circle {...HOLE} cx="15.500" cy="8.500" r="1.900" /><path d="M7 17c-1.500.3-2.800 1.800-3.500 3.500C5.200 19.800 6.700 18.500 7 17" {...F} /></>,
  mg: <><path {...F} d="M2 8h12v5.500H9.500L8 19H4l1.500-5.500H2zM14 9h8v1.500h-8zM14 11.300h8v1.500h-8z" /><path {...F} d="M7 5h4v3H7z" /></>,
  turret: <><path {...F} d="M4.500 21h12l-2-4.500h-8zM10.500 5.500a5 5 0 0 1 4.800 3.500H22v2.200h-6.500v1H22v2.200h-7A5 5 0 1 1 10.500 5.500z" /><circle {...HOLE} cx="10" cy="10.500" r="1.700" /></>,
  grenade: <><path {...F} d="M10 6.500h4.500c3 1.200 4.500 3.800 4.500 7A7 7 0 0 1 5 13.500c0-3.200 2-5.800 5-7zM9.500 2h5.500v3.300H9.500z" /><path d="M15 3.500h3.200l1.600 5" /><path d="M6 12.500h12M6.200 16h11.600" stroke="var(--behind, var(--paper))" strokeWidth="1.300" /></>,
  mine: <><path {...F} d="M3 16.500 6.500 11h11l3.500 5.500v2.500H3z" /><circle {...F} cx="12" cy="7.500" r="2.600" /><path d="M5.500 6.500C6.500 4 9 2.500 12 2.500s5.500 1.500 6.500 4" /><path d="M7 15h10" stroke="var(--behind, var(--paper))" strokeWidth="1.500" /></>,
  decoy: <><path {...F} d="M3.500 3.500h17v17h-17z" /><path d="M12 7.500v5.500" stroke="var(--behind, var(--paper))" strokeWidth="2.800" /><circle {...HOLE} cx="12" cy="16.700" r="1.600" /></>,
  overdrive: <path {...F} d={BOLT} />,
  cannon: <><path {...F} d="M2.500 9.500 14 5.500l2.500 7L5 16.500z" /><circle {...F} cx="7" cy="17.500" r="4" /><circle {...HOLE} cx="7" cy="17.500" r="1.300" /><path d="m18 5.500 3-1.500M18.800 8.700h3M18.500 11.800l2.700 1.300" /></>,
  sticky: <><circle {...F} cx="12" cy="12.500" r="6" /><path d="M6.500 9 3.500 6.500M17.500 9l3-2.500M6.500 16l-3 2.500M17.500 16l3 2.500M12 6V3" strokeWidth="2.600" /><circle {...HOLE} cx="12" cy="12.500" r="2.200" /></>,
  cryo: <path d="M12 2.500v19M3.800 7.200l16.400 9.600M20.200 7.200 3.800 16.800M9.500 3.800 12 6.300l2.500-2.500M9.500 20.200l2.500-2.500 2.500 2.500M3.600 10.600l3.400-.9-.9-3.400M20.400 13.400l-3.400.9.9 3.400M20.400 10.600 17 9.700l.9-3.400M3.600 13.400l3.400.9-.9 3.400" strokeWidth="1.900" />,
  blades: <><g {...F}>{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} d="M12 1.500c3 .8 4.300 2.300 4.500 4.800L11 7z" transform={`rotate(${a} 12 12)`} />)}</g><circle {...F} cx="12" cy="12" r="6" /><circle {...HOLE} cx="12" cy="12" r="2.500" /></>,
  drone: <><path {...F} d="M8.500 9h7l2 3-2 4.500h-7L6.500 12z" /><path d="M8.500 10 4.500 7M15.500 10l4-3M1.800 6h5.400M16.800 6h5.400" strokeWidth="2.200" /><circle {...HOLE} cx="12" cy="12.600" r="1.900" /><path d="M10.500 17v3.500M13.500 17v3.500" /></>,
  // Modes and prizes.
  ffa: <path {...F} d="m12 1.500 2.300 5.700 5.500-2.800-2 5.900 5 3-5.700 1.400.9 6-5-3.400-4.300 4.200-.5-6L2.300 15.700l4-4.500-4.800-3.500 6-.3z" />,
  cell: <><path {...F} d="M9 2h6v2.500h2.500V22h-11V4.500H9z" /><path {...HOLE} d="m13 7.500-4 6h2.700l-.7 5 4-6.500h-2.700z" /></>,
  scrap: <><path {...F} d={HEX} /><circle {...HOLE} cx="12" cy="12" r="4" /></>,
  crown: <><path d={HEX} strokeWidth="2.200" /><path {...F} d="M12 6.800 16.500 12 12 17.200 7.500 12z" /></>,
  lives: <path {...F} d="M12 21S3 15.200 3 8.800A4.800 4.800 0 0 1 12 6.500a4.800 4.800 0 0 1 9 2.300C21 15.200 12 21 12 21z" />,
  ladder: <path {...F} d="M2.500 17h5v4.500h-5zM8.500 12.500h5v9h-5zM14.500 7.500h5v14h-5zM17 1.500l4 4.500h-8z" />,
  titan: <><path {...F} d="M5 4h14l2 8v4H3v-4z" /><path {...F} d="M2.500 13.500h6v8h-6zM15.500 13.500h6v8h-6z" /><path {...HOLE} d="M7.300 6.500h9.400l.8 3.500h-11z" /></>,
  key: <><circle cx="7.500" cy="12" r="4.500" strokeWidth="2.600" /><path d="M12 12h10M18.500 12v4M22 12v3" strokeWidth="2.600" /></>,
  flag: <><path d="M5 21.500V3" strokeWidth="2.600" /><path {...F} d="M6 3.500h13.500L16 8.200l3.500 4.800H6z" /></>,
  fall: <path d="M12 3v12M6 10l6 6 6-6M4 21h16" />,
  // Everything else.
  badge: <><path {...F} d={HEX} /><path d="m8 12 3 3 5-6" stroke="var(--behind, var(--paper))" strokeWidth="2.400" /></>,
  unbadge: <path d={HEX} />,
  play: <path {...F} d="M6 3.500v17l15-8.500z" />,
  people: <><circle {...F} cx="8.500" cy="7.500" r="4" /><path {...F} d="M1.500 20c0-4.500 3-7 7-7s7 2.500 7 7z" /><path d="M16 4a4 4 0 0 1 0 7.200M18 13.800c2.500.8 4 3 4 6.200" /></>,
  link: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.500M20 14v2.500M14 20v-2.500M17.500 17.500H20V20" />,
  target: <><circle cx="12" cy="12" r="8" /><path d="M12 1.500v5M12 17.500v5M1.500 12h5M17.500 12h5" /><circle {...F} cx="12" cy="12" r="2" /></>,
  shuffle: <path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3" />,
  left: <path d="M15 5l-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
  horn: <><path d="M3 10v4h3l8 5V5L6 10z" {...F} /><path d="M17 9a4 4 0 0 1 0 6M19.500 6.500a8 8 0 0 1 0 11" /></>,
  chat: <path d="M4 5h16v11H10l-5 4v-4H4z" />,
  mirror: <><path d="M2.500 7h19v8h-19zM12 3v4M7 12.500l3-3M12 13l3.500-3.500" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" strokeWidth="2.400" />,
  back: <path d="M15 5l-7 7 7 7" strokeWidth="2.600" />,
  brake: <path d="M12 4v13M6 11l6 7 6-7" strokeWidth="2.600" />,
  drift: <path d="M4 20c0-7 4-10 11-10M11 4.500 17 10l-6 5.500M9 21c.3-3 1.500-5 4-5.800" strokeWidth="2.400" />,
  send: <path d="M4 12h15M13 6l6 6-6 6" />,
};
export type IconName = keyof typeof P;
export function Icon({ n, s = 24 }: { n: IconName | WeaponId | ModeId | ArenaId; s?: number }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">{P[n]}</svg>;
}
