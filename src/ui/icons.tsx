import type { WeaponId } from '../game/types';

const P: Record<string, React.ReactNode> = {
  rocket: <><path d="M14.5 3.5c3-1 5.200-.8 6-.5.3.8.5 3-.5 6l-7.500 7.500-5.500-5.500z" fill="currentColor" /><path d="M7 11 4 12l-1 3 4-.5M13 17l-1 3-3 1 .5-4M7 17l-4 4" /><circle cx="15.500" cy="8.500" r="1.700" fill="var(--ink)" stroke="none" /></>,
  mg: <><path d="M4 20c1-6 3-10 8-12s7-1 8-4" /><path d="m5 12 4 2M8 8.500l3 3M13 5.500l1.500 4M17.500 4l.8 4" strokeWidth="3.400" /></>,
  grenade: <><path d="M12 3.500a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17z" fill="currentColor" /><g fill="var(--ink)" stroke="none"><circle cx="9.500" cy="9" r="1.400" /><circle cx="14.500" cy="9" r="1.400" /><circle cx="12" cy="12.500" r="1.400" /></g></>,
  mine: <><circle cx="12" cy="12" r="5" fill="currentColor" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2.200 2.200M16.800 16.800 19 19M19 5l-2.200 2.200M7.200 16.800 5 19" /></>,
  decoy: <><path d="M7 7h10v13H7zM5.500 5v13M18.500 5v13M5.500 5h13" /><path d="M7 11.300h10M7 15.600h10" /><path d="m10 2 4 0" strokeWidth="3" /></>,
  overdrive: <path d="m12 2.500 2.900 6.100 6.600.9-4.800 4.600 1.200 6.600L12 17.500l-5.900 3.200 1.200-6.600L2.500 9.500l6.600-.9z" fill="currentColor" />,
  unstar: <path d="m12 2.500 2.900 6.100 6.600.9-4.800 4.600 1.200 6.600L12 17.500l-5.900 3.200 1.200-6.600L2.500 9.500l6.600-.9z" />,
  turret: <><path d="M12 21v-7M12 14 6.500 5M12 14l5.500-9" strokeWidth="2.800" /><path d="M6.500 5c3 4 8 4 11 0" /><circle cx="12" cy="7.600" r="1.900" fill="currentColor" stroke="none" /></>,
  cannon: <><circle cx="11" cy="14" r="7" fill="currentColor" /><path d="M15.500 8.500 18 6M18 6c.5-2 1.500-2.500 3-3M18.500 9l2 1M15 4.500l-.5-2" /></>,
  sticky: <><path d="M12 5.500c4 0 6.500 3.300 6.500 7.500S16 21 12 21s-6.500-3.800-6.500-8S8 5.500 12 5.500z" fill="currentColor" /><path d="M12 5.500V2.500M10 2.500h4" /><g stroke="var(--ink)" strokeWidth="1.500"><path d="m8.500 11 1.200 1.200M14.500 11l-1.200 1.200M8.800 16l1.200-1.200M14.800 16l-1.200-1.200M12 8.300v1.500M12 17.300v1.500" /></g></>,
  blades: <><circle cx="12" cy="12" r="4.200" fill="currentColor" />{[0, 72, 144, 216, 288].map((a) => <g key={a} transform={`rotate(${a} 12 12)`}><circle cx="12" cy="3.600" r="1.900" fill="currentColor" stroke="none" /></g>)}<g strokeWidth="1.600">{[36, 108, 180, 252, 324].map((a) => <path key={a} d="M12 7V4.500" transform={`rotate(${a} 12 12)`} />)}</g></>,
  cryo: <><path d="M5.500 10a6.500 6.500 0 0 1 13 0c0 3-2.500 5-6.500 5s-6.500-2-6.500-5z" fill="currentColor" /><path d="M12 15v7M12 5.800v5.400M9.700 7.200l4.600 2.700M14.300 7.200 9.700 9.900" /><path d="M12 5.800v5.400M9.700 7.200l4.600 2.700M14.300 7.200 9.700 9.900" stroke="var(--ink)" strokeWidth="1.500" /></>,
  drone: <><path d="M3 9c4-1 6 0 8 3 1-4 4-7 10-8-1 3-2 4-3.500 5 1.500 0 2.500.3 3.500 1-3 1-4 2-5 4-1.500 3-4 4.500-7 4.500L6 21v-3.500C4.500 16 4 14 4.500 11.800z" fill="currentColor" /><circle cx="7.300" cy="12" r="1" fill="var(--ink)" stroke="none" /></>,
  titan: <><circle cx="7" cy="15" r="5" fill="currentColor" /><path d="M12 15h4M13 11V5h7v7M16 8h4" /><circle cx="18" cy="17" r="3" /></>,
  cell: <><path d="M9 6.500c5-2 10 1 10 6.500 0 5-4 8-8 8s-6.500-3-6.500-7S6 7.500 9 6.500z" fill="currentColor" /><path d="M9.500 6.500 9 3c2-1 4-.8 5.500 0" /></>,
  scrap: <><circle cx="8" cy="15.500" r="5" fill="currentColor" /><circle cx="16" cy="15.500" r="5" fill="currentColor" /><circle cx="12" cy="8.500" r="5" fill="currentColor" /></>,
  key: <><circle cx="8" cy="8" r="4.500" /><path d="m11.500 11.500 8 8M16 16l3-3M19 19l2-2" /></>,
  flag: <><path d="M5 21V3" /><path d="M5 4c5-2.500 8 2.500 14 0v9c-6 2.500-9-2.500-14 0z" fill="currentColor" /></>,
  heart: <path d="M12 20.500S3.500 15 3.500 9A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8.500 2c0 6-8.500 11.500-8.500 11.500z" fill="currentColor" />,
  shuffle: <path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3" />,
  left: <path d="M15 5l-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
  eye: <><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" /><circle cx="12" cy="12" r="3" fill="currentColor" /></>,
  fall: <path d="M12 3v13M6 11l6 6 6-6M4 21h16" />,
  horn: <><path d="M3 10v4h3l8 5V5L6 10z" fill="currentColor" /><path d="M17 9a4 4 0 0 1 0 6M19.500 6.500a8 8 0 0 1 0 11" /></>,
  chat: <path d="M4 5h16v11H10l-5 4v-4H4z" />,
  mirror: <><rect x="2.500" y="7" width="19" height="8" rx="3" /><path d="M12 3v4M7 12.500l3-3M12 13l3.500-3.500" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  back: <path d="M15 5l-7 7 7 7" />,
  crown: <path d="M3 18 2 7l5.500 4L12 4l4.500 7L22 7l-1 11z" fill="currentColor" />,
  brake: <path d="M12 4v13M6 11l6 7 6-7" />,
  gas: <path d="M12 20V7M6 13l6-7 6 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  send: <path d="M4 12h15M13 6l6 6-6 6" />,
};
export type IconName = keyof typeof P;
export function Icon({ n, s = 24 }: { n: IconName | WeaponId; s?: number }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>;
}
