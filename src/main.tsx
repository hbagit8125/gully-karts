import '@fontsource/shrikhand';
import '@fontsource-variable/anek-malayalam';
import { createRoot } from 'react-dom/client';
import { App, getGame } from './ui/app';
import './ui/style.css';

// The 3D signs and name tags draw text, so wait briefly for the lettering to arrive.
const fonts = Promise.all([document.fonts.load('40px Shrikhand'), document.fonts.load('700 40px "Anek Malayalam Variable"')]);
await Promise.race([fonts, new Promise((y) => setTimeout(y, 2500))]).catch(() => {});

const root = document.getElementById('ui')!;
try {
  const g = getGame();
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) (window as unknown as { gully: unknown }).gully = g;
  createRoot(root).render(<App />);
} catch {
  root.innerHTML = '<div class="veil"><section class="panel"><div class="panel-body"><p class="note">This browser cannot draw 3D graphics. Update it, or try Chrome or Safari.</p></div></section></div>';
}
