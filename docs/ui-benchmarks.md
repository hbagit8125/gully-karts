# UI benchmarks

Checked again on 23 December 2026, after the bigger maps, new modes, garage, options and stats, at 320, 390, 768, 844 (sideways phone), 1280 and 2560 px wide.

| # | Rule | State | How |
| --- | --- | --- | --- |
| 1 | Fewer alignment lines | Met | One left edge per panel; two in the room and on the practice screen from 760 px |
| 2 | Meta tags + preview image | Met | `index.html`, `public/preview.jpg` |
| 3 | 24 fps or more | Check on phones | Menus animate only transform and opacity; the 3D view lowers sharpness when slow. 12 karts with the mirror on draw 140,000 to 280,000 triangles a frame. Options has a 30-a-second setting |
| 4 | All shades the same hue | Met | Every neutral is hue 286 to 290 |
| 5 | Buttons on one line | Met | `white-space: nowrap` |
| 6 | Eased gradients | Met | Home screen uses 7 to 8 stops |
| 7 | Slashed zeros in code | Met | `.num-code`; room codes also skip I, L and O |
| 8 | Fade overlaps as a group | Met | Banners fade as one box, and only one message shows in the middle at a time |
| 9 | Highlights stick out | Met | Picked chips are solid, toggles also get a tick, the picked arena gets a gold frame and a gold name |
| 10 | Use my design system | No system exists for this game | Tokens live at the top of `src/ui/style.css` |
| 11 | Keep the focus ring | Met | `:focus-visible` everywhere. Tab then Enter or Space presses a button during a match; after a mouse click Space still fires |
| 12 | Nothing scrolls sideways | Met | Tested at every width, also inside panels: result tables, Rivalries and garage tabs fit at 320 with long names |
| 13 | No thin small text | Met | Smallest text is 14 px at weight 500. Smash lines drop to 22 px on upright phones so long ones fit without broken words |
| 14 | Urgency in words | Met | "10 seconds left", "Extra time 0:28", "Low health, 24", "One hit and you are out", team names beside team colours |
| 15 | Full screens in svh | Met | No `vh` |
| 16 | Tint shadows on color | Met | Plum shadows, under the karts too |
| 17 | Hang the quote marks | Not used | No large quotes |

Also held: tap targets are at least 44 px (tabs 48 px at 320), Back asks before leaving a room, and `prefers-reduced-motion` turns animation off.
