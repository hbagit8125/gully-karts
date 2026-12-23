# Gully Karts plan

The reviewed plan with the reasoning is in the Claude doc "Gully Karts build plan". This file tracks what is decided and what is left.

## Decided on 23 December 2026

- Host from a phone browser and from a laptop. A small Android host app is the fallback if phones cannot link directly.
- Up to 12 players, with bots filling empty places.
- All personal features, plus chat and a rear-view mirror.
- Public repo.
- Later the same day: slower, heavier driving, bigger maps, smaller pickups, and every kind of option Smash Karts has. Shop, coins, ads, season passes, sign-in and server regions are left out on purpose.

## What is in the game

| Part | Choices |
| --- | --- |
| Arenas | Gully Street, Terrace, Harbour, Pooram Ground, Tea Hills, Backwaters |
| Modes | Free for all, Mango hunt, Flag run, Keep the crown, Last kart rolling, Weapon ladder, Road roller, Laddu rush |
| Ends | 1, 3, 6 or 10 minutes, or a target. Level leaders get 30 seconds of extra time |
| Weapons | Rockets, Crackers, Auto catapult, Coconuts, Jackfruit bomb, Gundu, Ice gola, Rambutan ring, Star power, Chakri mines, Fake tiffin, Angry crow |
| Twists | Tiny karts, Big karts, One hit, Super speed, Moon jumps, Shadows, Slippery |
| Room | 2 to 12 places, bots, teams, tournaments, house rules, watching |

## Driving

Measured from Smash Karts by playing it: 8 to 9 kart widths a second, about two seconds to get there, a full circle in about 2.7 seconds with a wide slide. Ours: top speed 14.5 m/s (it was 21), a full circle in 2.6 seconds. Maps are about 1.4 times longer each way.

Bumper Bay, a friend's private game, gave the ideas for the dotted throwing line, looking back, extra time and trying weapons in practice. No code or art came from it.

## Stages

| Stage | State | Left to do |
| --- | --- | --- |
| 1. Connection test | Built into the room as Check connection | Run it on three real phones on a hotspot. Goal: typical ping under 20 ms, slowest 5% under 50 ms |
| 2. Drive | Built | Judge the feel and the frame rate on real phones |
| 3. Smash | Built: 12 weapons, 8 modes, 6 arenas | Balance weapons after real matches |
| 4. Play together | Built. 12 simulated phones pass 10 minutes; 4 browsers linked directly | A real match on a hotspot |
| 5. Make it yours | Faces, smash lines, recorded horn, rivalries, house rules, tournament, chat and mirror are built | An arena based on a place the group knows |
| 6. Release | Laptop hosting and how-to-play are built | Older phones, one full match night |

## Tested on 23 December 2026

A separate tester played six versions in real browsers: phone rooms, laptop rooms, solo, every mode, arena and weapon, tournaments, photos, horns, coming back to a seat, and screens from 320 to 2560 px. All confirmed bugs are fixed. The bigger version after that was checked by its builder only: 102 automated tests, and every mode played to its results in a room of four browsers. Real phones, a real hotspot, iPhones, the public PeerJS server and the Vercel site are not tested yet.

## Known limits

- The match pauses while the host's phone is locked or on another app.
- Browsers may hide a phone's local address. The join screen offers a one-time microphone permission that can fix it. If that is not enough, build the Android host app.
- Rooms opened on the website depend on the free public PeerJS server to introduce phones.
