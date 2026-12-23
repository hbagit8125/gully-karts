# Gully Karts

3D kart battles for up to 12 friends on one hotspot. Drive, grab a tiffin, smash your friends.

Six arenas, eight modes, twelve weapons, seven twists, teams, tournaments, bots and a garage where nothing is locked.

![Gully Karts](public/preview.jpg)

## Play with friends

**From a phone.** Whoever shares the hotspot opens the site and taps **Host a match**. Everyone else connects to that hotspot and scans the QR code. Joining uses a little mobile data; after that the match stays on the hotspot.

**From a laptop, with no internet at all.** Install [Node 22](https://nodejs.org) once, connect the laptop to the hotspot, then:

```
npm install
npm run lan
```

It prints an address and a QR code. Friends on the same hotspot open it in their browser.

## Work on it

```
npm run dev      # http://localhost:5173, with the game on window.gully
npm test         # rules, bots, and 12 simulated phones on good and poor Wi-Fi
npm run build
npm run arenas   # redraws the arena pictures in the room, with the dev server on port 5199
```

| Folder | What is in it |
| --- | --- |
| `src/game` | Rules, driving, weapons, arenas, bots. No graphics, no browser |
| `src/net` | Rooms, messages, the host's session, prediction on each phone |
| `src/view` | Three.js arenas, karts, effects, chase camera, mirror. All art is drawn in code |
| `src/ui` | React menus, in-match screen, controls, sound, saved data |
| `server` | Laptop hosting |
| `tests` | Vitest |

## Settings for deployment

Vercel needs no settings. Optional environment variables:

| Name | Use |
| --- | --- |
| `VITE_SITE_URL` | Full site address for link previews, if it is not the Vercel production address |
| `VITE_SIGNAL_URL` | Your own [PeerJS server](https://github.com/peers/peerjs-server), such as `wss://example.com/peerjs`. The default is the free public one |

## Privacy

Faces and recorded horns stay on your phone and go only to phones in your room. There are no accounts, ads or tracking.
