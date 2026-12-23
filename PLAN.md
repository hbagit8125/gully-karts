# Gully Karts plan

The reviewed plan with the reasoning is in the Claude doc "Gully Karts build plan". This file tracks what is decided and what is left.

## Decided on 23 December 2026

- Host from a phone browser and from a laptop. A small Android host app is the fallback if phones cannot link directly.
- Up to 12 players, with bots filling empty places.
- All personal features, plus chat and a rear-view mirror.
- Public repo.
- Later the same day: slower, heavier driving, bigger maps, smaller pickups, and every kind of option Smash Karts has. Shop, coins, ads, season passes, sign-in and server regions are left out on purpose.

- 23 December, evening: a full revamp. Bright sci-fi arenas, karts and weapons with no Indian theme, played mostly on laptops, with weightier hits, real impact areas and clear rules.

## What is in the game

| Part | Choices |
| --- | --- |
| Arenas | Skyline Plaza, Cloud Deck, Cargo Port, The Bowl, Canyon Base, Hydro Station |
| Modes | Free for all, Power cells, Capture the flag, Hold the core, Last kart standing, Weapon ladder, Titan, Scrap rush |
| Ends | 1, 3, 6 or 10 minutes, or a target. Level leaders get 30 seconds of extra time |
| Weapons | Rocket launcher, Machine gun, Auto turret, Grenade launcher, Sticky bomb, Siege cannon, Cryo gun, Blade ring, Overdrive, Proximity mines, Decoy crate, Attack drone |
| Twists | Tiny karts, Big karts, One hit, Super speed, Low gravity, Cloaked, Slippery |
| Room | 2 to 12 places, bots, teams, tournaments, saved matches, watching |

## Driving and hits

- Top speed 14.5 m/s, a full circle in about 2.6 seconds, a slide of about 29 degrees, 49 with the drift key. Holding a drift for 0.8 seconds earns a 0.6 second boost.
- Speed pads push only along their arrows, and do nothing to a kart that crosses them the other way. Before, they held it in a loop.
- A glancing wall turns the kart along it. A straight hit bounces it back.
- Crashes shove karts by weight, spin them and hop them. The numbers for weapons and impact areas are in `src/game/weapons.ts`.
- A smashed kart is thrown, tumbles and burns while the camera stays with it, then shows who did it.

Smash Karts was played to measure pace, hits and wrecks. Bumper Bay, a friend's private game, gave ideas for the throwing line, looking back, extra time, trying weapons in practice and a calmer screen. No code or art came from either.

## Stages

| Stage | State | Left to do |
| --- | --- | --- |
| 1. Connection test | Built into the room as Check connection | Run it on three real phones on a hotspot. Goal: typical ping under 20 ms, slowest 5% under 50 ms |
| 2. Drive | Built | Judge the feel and the frame rate on real phones |
| 3. Smash | Built: 12 weapons, 8 modes, 6 arenas | Balance weapons after real matches |
| 4. Play together | Built. 12 simulated phones pass 10 minutes; 4 browsers linked directly | A real match on a hotspot |
| 5. Make it yours | Faces, smash lines, recorded horn, rivalries, saved matches, tournament, chat and mirror are built | An arena based on a place the group knows |
| 6. Release | Laptop hosting and how-to-play are built | Older phones, one full match night |

## Tested on 24 December 2026, after the revamp

111 automated tests, every menu from 320 to 2560 px, every weapon and mode by eye, and all eight modes played to their results in one room of four browsers. With one browser drawing about 20 frames a second, the player's own kart needed no correction in 99% of updates. The earlier version was also played by a separate tester; the revamp was checked by its builder only. Real phones, a real hotspot, a real graphics card, iPhones, the public PeerJS server and the Vercel site are not tested yet.

## Known limits

- The match pauses while the host's phone is locked or on another app.
- Browsers may hide a phone's local address. The join screen offers a one-time microphone permission that can fix it. If that is not enough, build the Android host app.
- Rooms opened on the website depend on the free public PeerJS server to introduce phones.
