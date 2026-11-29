# Dip Rider — strategy notes

## Rules

All decisions use integer math on 1-minute closes only (bigint, no floats,
no clock, no randomness). Prices are compared cross-multiplied in basis
points, so there is no rounding drift.

- **Deep tier, 80% of equity.** Buy when the close is at or below 98.8% of
  the close 30 bars ago. The buy is split into two lots:
  - `d1` (70% of the deep amount) sells at +1.2% over its fill price.
  - `d2` (30% of the deep amount) sells at +3.0% over its fill price, or
    stops out at -1.5% under it.
- **Shallow tier, 20% of equity.** Buy when the close is at or below 99.2%
  of the close 20 bars ago. Sells at +1.2% over its fill price.
- A tier re-arms once its lot is sold. A rejected buy leaves no lot behind.
- Sizing is sequential against the cash actually held: the buys of one reply
  can never spend more than the cash on hand. `max_slippage_bps` is 300.

## Backtest

Local simulator replicating the RULES.txt fill model (4 bps fee, 2 bps
slippage, constant-product impact on the bar's open depth, fill at the next
bar's open, final flatten at the last close). Three frozen 24-hour dev
windows (this edition's plus the two previous editions'):

| window | net PnL | trades | max DD |
| --- | --- | --- | --- |
| 30 Nov 2026 (this edition) | +15.58 USDC | 7 | 1.0% |
| 17 Nov 2026 | +10.20 USDC | 7 | 0.9% |
| 15 Nov 2026 | +9.91 USDC | 13 | 3.0% |

Neighbourhood check: 243 nearby parameter combinations were swept; 174 of
them (72%) stay profitable on all three windows with a dev PnL above +10.20,
so the chosen point sits on a broad plateau, not a cliff.

## What was tested and rejected

- **Pure trend/momentum** (Donchian breakout, EMA 8/21 and 12/26 crosses,
  N-bar return with trailing stops, ATR-filtered momentum): best dev-window
  numbers (+22 to +23) all came from riding a single rally and went negative
  on the other windows (worst -16 to -80). Rejected.
- **Trailing exits on dip entries**: whipsawed in the chop; fixed
  take-profits won on every window tested. Rejected.
- **Single-tier dip with a +2% take-profit**: +15.00 on this dev window but
  -0.52 / -13.68 on the other two. Rejected as a single-rally artifact.
- **Scale-out without a stop on the rider**: the rider lot rode a grinding
  downtrend to the final flatten and erased the banked gains. The -1.5% stop
  on `d2` is what makes the rider survivable.
