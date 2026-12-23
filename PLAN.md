# Gully Karts plan

The reviewed plan with the reasoning is in the Claude doc "Gully Karts build plan". This file tracks what is decided and what is left.

## Decided on 23 December 2026

- Host from a phone browser and from a laptop. A small Android host app is the fallback if phones cannot link directly.
- Up to 12 players, with bots filling empty places.
- All personal features, plus chat and a rear-view mirror.
- Public repo.

## Stages

| Stage | State | Left to do |
| --- | --- | --- |
| 1. Connection test | Built into the room as Check connection | Run it on three real phones on a hotspot. Goal: typical ping under 20 ms, slowest 5% under 50 ms |
| 2. Drive | Built | Judge the feel and the frame rate on real phones |
| 3. Smash | Built | Balance weapons after real matches |
| 4. Play together | Built. 12 simulated phones pass 10 minutes; 4 browsers linked directly | A real match on a hotspot |
| 5. Make it yours | Faces, smash lines, recorded horn, rivalries, house rules, tournament, chat and mirror are built | An arena based on a place the group knows |
| 6. Release | Laptop hosting and how-to-play are built | Older phones, one full match night |

## Tested on 23 December 2026

A separate tester played six versions in real browsers: phone rooms, laptop rooms, solo, every mode, arena and weapon, tournaments, photos, horns, coming back to a seat, and screens from 320 to 2560 px. All confirmed bugs are fixed. Real phones, a real hotspot, iPhones, the public PeerJS server and the Vercel site are not tested yet.

## Known limits

- The match pauses while the host's phone is locked or on another app.
- Browsers may hide a phone's local address. The join screen offers a one-time microphone permission that can fix it. If that is not enough, build the Android host app.
- Rooms opened on the website depend on the free public PeerJS server to introduce phones.
