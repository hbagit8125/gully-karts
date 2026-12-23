// Draws the small arena pictures on the lobby cards. Run `npm run dev -- --port 5199` first, then `npm run arenas`.
// CHROME can point at a Chrome or Edge program if it isn't in the usual place.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

/** Where the camera stands and what it looks at: x, y, z, then x, y, z. */
const VIEWS = {
  gully: [-46, 27, 60, 4, 0, 0],
  terrace: [-52, 34, 62, 4, 2, 0],
  harbour: [-54, 28, 66, 6, 0, -2],
  maidan: [-34, 24, 52, 4, 1, -6],
  tea: [-56, 32, 60, 4, 2, 0],
  backwater: [-48, 28, 66, 4, 0, 2],
};
const only = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
await p.goto(process.env.URL ?? 'http://localhost:5199/');
await p.waitForFunction(() => window.gully?.stage);
for (const [id, v] of Object.entries(VIEWS)) {
  if (only.length && !only.includes(id)) continue;
  const data = await p.evaluate(([id, v]) => {
    const s = window.gully.stage, c = s.camera;
    s.setArena(id);
    c.clearViewOffset(); c.aspect = 16 / 9; c.fov = 48; c.position.set(v[0], v[1], v[2]); c.lookAt(v[3], v[4], v[5]); c.updateProjectionMatrix();
    s.sun.target.position.set(0, 0, 0); s.sun.shadow.needsUpdate = true;
    s.renderer.setScissorTest(false);
    for (let i = 0; i < 2; i++) s.renderer.render(s.scene, c);
    const small = Object.assign(document.createElement('canvas'), { width: 320, height: 180 }), g = small.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(s.renderer.domElement, 0, 0, 320, 180);
    return small.toDataURL('image/jpeg', 0.82);
  }, [id, v]);
  writeFileSync(new URL(`../src/ui/arenas/${id}.jpg`, import.meta.url), Buffer.from(data.split(',')[1], 'base64'));
  console.log(id);
}
await b.close();
