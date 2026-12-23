# UI benchmarks

Checked on 24 December 2026, after the revamp, at 320, 390, 768, 844 (sideways phone), 1280 and 2560 px wide.

The design: white slabs with one cut corner, a strip of light on whatever is picked, one ink hue and one accent, signal orange. During a match, dark plates sit in the corners and the middle stays clear.

| # | Rule | State | How |
| --- | --- | --- | --- |
| 1 | Fewer alignment lines | Met | Every slab, the logo and the home cards start at the same left edge, at 2560 px too |
| 2 | Meta tags + preview image | Met | `index.html`, `public/preview.jpg` |
| 3 | 24 fps or more | Check on real devices | Menus animate only transform and opacity. 12 karts draw 205,000 to 305,000 triangles a frame with moving shadows, and the game lowers sharpness by itself when slow. Every shader is built during the countdown, so no first shot freezes the picture |
| 4 | All shades the same hue | Met | Every neutral is hue 226 |
| 5 | Buttons on one line | Met | `white-space: nowrap`. Cards that hold a name and a description use two lines on purpose |
| 6 | Eased gradients | Not used | Text sits on solid slabs, never on a gradient |
| 7 | Slashed zeros in code | Met | `.num-code`; room codes also skip I, L and O |
| 8 | Fade overlaps as a group | Met | Messages fade as one box, and only one shows at a time |
| 9 | Highlights stick out | Met | A picked card is solid ink with an orange strip. Switches also say On or Off |
| 10 | Use my design system | No system exists for this game | Tokens live at the top of `src/ui/style.css` |
| 11 | Keep the focus ring | Met | `:focus-visible` everywhere, white on the dark plates. After a mouse click Space still fires |
| 12 | Nothing scrolls sideways | Met | Tested at every width, also inside slabs |
| 13 | No thin small text | Met | Smallest text is 14 px at weight 500 |
| 14 | Urgency in words | Met | "10 seconds left", "Extra time 0:28", "Low health", "One hit and out", "Back in 2", team names beside team colours |
| 15 | Full screens in svh | Met | No `vh` |
| 16 | Tint shadows on color | Met | Ink-blue shadows under slabs and karts |
| 17 | Hang the quote marks | Not used | No large quotes |

Also held: tap targets are at least 44 px, Back asks before leaving a room, and `prefers-reduced-motion` turns animation off.
