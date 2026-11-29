// Dip Rider — a cbBTC trading bot for make.fun btc-race-24h-20261130-0200.
//
// Idea, in one paragraph: BTC's 1-minute bars are mostly noise with
// occasional sharp dips that bounce. This bot buys the dip in two tiers and
// lets the deep tier ride a real rally: the first slice banks a quick
// +1.2%, the second slice rides to +3.0% with a -1.5% stop so a failed rally
// costs little, and a small shallow tier harvests the frequent small dips.
// Every decision is integer math on closes only — no clock, no randomness,
// no network — so two runs on the same bars produce identical orders.
//
// Backtest (local simulator replicating the RULES.txt fill model: 4 bps fee,
// 2 bps slippage, constant-product impact on the bar's open depth, fill at
// the next bar's open) on the kit's frozen dev window and the two previous
// editions' dev windows:
//
//   window    net PnL   trades   max DD
//   dev 30 Nov  +15.58   7        1.0%
//   dev 17 Nov  +10.20   7        0.9%
//   dev 15 Nov  +9.91    13       3.0%
//
// Pure trend/momentum variants (Donchian breakout, EMA cross, N-bar return
// with trailing stops, ATR-filtered momentum) were tested on the same three
// windows and rejected: their best dev-window numbers (+22 to +23) all came
// from riding one rally and went negative on the other windows (worst -16
// to -80). Fixed take-profits beat trailing exits everywhere tested.
//
// Parameters (all in basis points of the decision close):
//   DEEP:   buy when close <= 98.8% of the close 30 bars ago, 80% of equity
//           d1 = 70% of the deep amount, sell at +1.2%
//           d2 = 30% of the deep amount, sell at +3.0% or stop at -1.5%
//   SHALLOW: buy when close <= 99.2% of the close 20 bars ago, 20% of equity
//           sell at +1.2%
//   A tier re-arms after its lot is sold; a buy that is rejected leaves no
//   lot behind, so the tier simply tries again on the next dip.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const MAX_SLIPPAGE_BPS = 300;
// USDC raw units (6 decimals) per USDC; the minimum buy notional is $1.
const MIN_NOTIONAL = 1_000_000n;
const BPS = 10_000n;

// Deep tier: 30-bar dip of 1.2%, 80% of equity, split 70/30.
const DEEP_LOOKBACK = 30;
const DEEP_DIP_BPS = 120; // buy at or below 98.8% of the close 30 bars ago
const DEEP_SHARE_BPS = 8000; // 80% of equity
const DEEP_FIRST_SHARE_BPS = 7000; // d1 = 70% of the deep amount
const DEEP_TP1_BPS = 120; // d1 sells at +1.2% over its fill price
const DEEP_TP2_BPS = 300; // d2 sells at +3.0% over its fill price
const DEEP_SL_BPS = 150; // d2 stops at -1.5% under its fill price

// Shallow tier: 20-bar dip of 0.8%, 20% of equity.
const SHAL_LOOKBACK = 20;
const SHAL_DIP_BPS = 80; // buy at or below 99.2% of the close 20 bars ago
const SHAL_SHARE_BPS = 2000; // 20% of equity
const SHAL_TP_BPS = 120; // sells at +1.2% over its fill price

type LotLabel = 'd1' | 'd2' | 'shal';

interface Lot {
  label: LotLabel;
  qty: bigint;
  cost: bigint; // fill price, raw price units
}

const closes: bigint[] = [];
const lots = new Map<LotLabel, Lot>();
// client_id -> label for buys whose fill has not arrived yet.
const pendingBuys = new Map<string, LotLabel>();
// client_id -> label for sells whose fill has not arrived yet.
const pendingSells = new Map<string, LotLabel>();

function atOrBelow(price: bigint, ref: bigint, dipBps: number): boolean {
  // price <= ref * (10000 - dipBps) / 10000, cross-multiplied, no division.
  return price * BPS <= ref * (BPS - BigInt(dipBps));
}

function atOrAbove(price: bigint, ref: bigint, gainBps: number): boolean {
  return price * BPS >= ref * (BPS + BigInt(gainBps));
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    // First, fold in the fills of the orders decided on the previous batch.
    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL) continue;
      if (fill.side === 'buy' && fill.status === 'filled') {
        const label = pendingBuys.get(fill.client_id);
        pendingBuys.delete(fill.client_id);
        if (label !== undefined) {
          lots.set(label, { label, qty: BigInt(fill.qty), cost: BigInt(fill.price) });
        }
      } else if (fill.side === 'buy') {
        pendingBuys.delete(fill.client_id); // rejected: no lot, tier re-arms
      } else if (fill.side === 'sell' && fill.status === 'filled') {
        const label = pendingSells.get(fill.client_id);
        pendingSells.delete(fill.client_id);
        if (label !== undefined) lots.delete(label);
      }
      // A rejected sell leaves its lot in place; the exit is retried next bar.
    }

    const close = state.close(SYMBOL);
    if (close === null || state.warmingUp) return [];
    closes.push(close);
    const i = closes.length - 1;

    const orders: OrderInput[] = [];
    let cashLeft = state.cash;

    const buy = (label: LotLabel, amount: bigint): void => {
      if (amount < MIN_NOTIONAL || cashLeft < MIN_NOTIONAL) return;
      const spend = amount <= cashLeft ? amount : cashLeft;
      if (spend < MIN_NOTIONAL) return;
      const id = state.clientId();
      pendingBuys.set(id, label);
      orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: id });
      cashLeft -= spend;
    };

    const sell = (lot: Lot): void => {
      const id = state.clientId();
      pendingSells.set(id, lot.label);
      orders.push({ side: 'sell', symbol: SYMBOL, qty: lot.qty, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: id });
    };

    const deepQty = (lots.get('d1')?.qty ?? 0n) + (lots.get('d2')?.qty ?? 0n);
    const deepVal = state.value(SYMBOL, deepQty, close);
    const shalVal = state.value(SYMBOL, lots.get('shal')?.qty ?? 0n, close);
    const deepOpen = lots.has('d1') || lots.has('d2') || [...pendingBuys.values()].some((l) => l === 'd1' || l === 'd2');
    const shalOpen = lots.has('shal') || [...pendingBuys.values()].some((l) => l === 'shal');

    // Entries. Each tier buys only when it holds nothing (lot or in-flight).
    if (!deepOpen && i >= DEEP_LOOKBACK && atOrBelow(close, closes[i - DEEP_LOOKBACK], DEEP_DIP_BPS)) {
      const deepAmt = (state.equity * BigInt(DEEP_SHARE_BPS)) / BPS - deepVal;
      if (deepAmt >= MIN_NOTIONAL) {
        const firstAmt = (deepAmt * BigInt(DEEP_FIRST_SHARE_BPS)) / BPS;
        buy('d1', firstAmt);
        buy('d2', deepAmt - firstAmt);
      }
    }
    if (!shalOpen && i >= SHAL_LOOKBACK && atOrBelow(close, closes[i - SHAL_LOOKBACK], SHAL_DIP_BPS)) {
      const shalAmt = (state.equity * BigInt(SHAL_SHARE_BPS)) / BPS - shalVal;
      if (shalAmt >= MIN_NOTIONAL) buy('shal', shalAmt);
    }

    // Exits, measured against each lot's own fill price.
    const d1 = lots.get('d1');
    if (d1 !== undefined && atOrAbove(close, d1.cost, DEEP_TP1_BPS)) sell(d1);
    const d2 = lots.get('d2');
    if (d2 !== undefined) {
      if (atOrAbove(close, d2.cost, DEEP_TP2_BPS) || atOrBelow(close, d2.cost, DEEP_SL_BPS)) sell(d2);
    }
    const shal = lots.get('shal');
    if (shal !== undefined && atOrAbove(close, shal.cost, SHAL_TP_BPS)) sell(shal);

    return orders;
  },
});
