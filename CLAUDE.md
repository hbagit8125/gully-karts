# Gully Karts

- `src/game` must stay free of browser and graphics code: phones, the laptop server and tests all run it.
- Prediction and the host must step karts with the same code (`stepKart`) and the same rounded controls (`roundInput`).
- Change a message in `src/net` and raise `VERSION` in `protocol.ts`.
- Run `npm test` and `npm run build` before pushing.
- For any UI change, check `docs/ui-benchmarks.md` and update it.
- All art, names and sounds are original. Do not copy from other kart games.
