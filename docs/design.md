# Visual identity

One look for every screen, whoever writes it. The shared components live in `frontend/src/ui/` and the tokens in `frontend/src/index.css`. [design-preview.html](design-preview.html) is a static mock of the ride screens, including the road that #28 wires to real vouchers.

## The idea

The fare is a road with twenty dashes. Each dash turns yellow when the passenger's app signs one more tranche. This road is the one strong element of the app: it appears on the passenger's and the driver's ride screens and nowhere else as decoration.

The passenger space is daylight (light), the driver space is a dashboard at night (dark, less glare in a car). The role is visible at a glance.

## Colours

Use the tokens, never a raw hex value in a component.

| Token | Passenger | Driver | Used for |
|---|---|---|---|
| `--bg` | Paper `#FBFCFA` | Asphalt `#16202B` | page background |
| `--surface` | Mist `#EEF1EC` | `#1F2C3A` | quiet blocks, inputs |
| `--text` | Asphalt `#16202B` | `#F3F5F2` | text |
| `--muted` | Slate `#5E6B76` | `#A7B2BC` | secondary text |
| `--rule` | `#D9DED8` | `#3A4756` | hairlines, borders |
| `--go` | Lane `#0F6B4F` | `#45C596` | the main action, money received |
| `--marking` | `#F2C230` | same | signed tranches, time running, with Asphalt text |
| `--danger` | Stop `#C2362B` | `#FF8A7A` | errors, costly actions, destroyed money |

Yellow is never text on a light background. Green is for one thing per screen: the action that moves the ride forward.

## Type

Overpass, the open typeface drawn from road signs, for everything. Self-hosted (`@fontsource/overpass`) so the demo works offline. Numbers use `font-variant-numeric: tabular-nums`.

| Role | Size / weight |
|---|---|
| Amount | 40 / 800 |
| Status | 28 / 800 |
| Title | 21 / 800 |
| Body | 17 / 400 |
| Detail | 15 / 400 |
| Small | 13 / 600 |

Sentence case everywhere. No all caps.

## Layout

Phone first: one column, 360 px wide, 16 px side margins, centred and capped at 30 rem on a laptop. Spacing steps: 4, 8, 12, 16, 24, 32, 48 px.

Every ride screen answers three questions, in this order:

```
Fairway                  0x7099...79C8
[ Passenger ] [ Driver ]

On the ride                  1. what is happening
Started at 14:32.

[==============------]       the road (during a ride)

14.00 of 20.00 USDC paid     2. what it costs
Still locked       6.00 USDC

[ I've arrived, pay the full fare ]   3. what I can do
          Stop paying
```

- One main button per screen, at the bottom, within thumb reach, at least 52 px high.
- Costly or irreversible actions are red text buttons and say their price: "Cancel ride, costs 7.20 USDC".
- No cards inside cards and no shadows: space and one hairline separate things.
- Corners: 12 px for buttons, inputs and blocks, full round for status chips.
- Three spaces, one tab each: Passenger, Driver, History. Contract details and past rides live in History, not on the ride screens.

## Status chips

| Chip | Statuses |
|---|---|
| Marking (yellow) | waiting for someone: looking for a driver, driver on the way, driver waiting |
| Asphalt (dark) | on the ride |
| Lane (green) | paid |
| Mist (grey) | cancelled, expired |
| Stop (red) | something went wrong: driver late, contested no-show |

## Motion

Only one: a dash of the road fills when a voucher is signed (200 ms). Transaction spinners stay. Everything respects `prefers-reduced-motion`.

## Words

- Say what is happening in the user's words: "Driver on the way", not "Accepted".
- A button says what it does and what it moves: "Get paid 12.60 USDC", "Order ride".
- Amounts always with two decimals and the unit: `18.00 USDC`.
- An error says what happened and what to do next. No "reverted", no "tx".
- Burned money is "destroyed": "goes to no one".
- Addresses are shortened (`0x7099...79C8`) and link to the explorer.

## Accessibility

Text contrast at least 4.5:1, visible keyboard focus, labels on every input, no information by colour alone (chips carry words).
