import type { WeaponId } from '../game/types';

const P: Record<string, React.ReactNode> = {
  rocket: <><path d="M14.5 3.5c3-1 5.200-.8 6-.5.3.8.5 3-.5 6l-7.500 7.500-5.500-5.500z" fill="currentColor" /><path d="M7 11 4 12l-1 3 4-.5M13 17l-1 3-3 1 .5-4M7 17l-4 4" /><circle cx="15.500" cy="8.500" r="1.700" fill="var(--ink)" stroke="none" /></>,
  rapid: <><path d="M4 20c1-6 3-10 8-12s7-1 8-4" /><path d="m5 12 4 2M8 8.500l3 3M13 5.500l1.500 4M17.500 4l.8 4" strokeWidth="3.400" /></>,
  coconut: <><path d="M12 3.500a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17z" fill="currentColor" /><g fill="var(--ink)" stroke="none"><circle cx="9.500" cy="9" r="1.400" /><circle cx="14.500" cy="9" r="1.400" /><circle cx="12" cy="12.500" r="1.400" /></g></>,
  mine: <><circle cx="12" cy="12" r="5" fill="currentColor" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2.200 2.200M16.800 16.800 19 19M19 5l-2.200 2.200M7.200 16.800 5 19" /></>,
  fake: <><path d="M7 7h10v13H7zM5.500 5v13M18.500 5v13M5.500 5h13" /><path d="M7 11.300h10M7 15.600h10" /><path d="m10 2 4 0" strokeWidth="3" /></>,
  star: <path d="m12 2.500 2.900 6.100 6.600.9-4.800 4.600 1.200 6.600L12 17.500l-5.900 3.200 1.200-6.600L2.500 9.500l6.600-.9z" fill="currentColor" />,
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
