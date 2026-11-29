# Dip Rider

[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/vora95/makefun-btc-race-20261130/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/vora95/makefun-btc-race-20261130/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

A cbBTC trading bot for make.fun's "Race a BTC trading bot live for 24 hours" bounty, $100 in USDC. It buys sharp 1-minute dips in two tiers and lets the deep tier ride a real rally: the first slice banks a quick +1.2%, the second rides to +3.0% with a -1.5% stop, and a small shallow tier harvests the frequent small dips.

## Run it

```sh
node main.ts
```

`main.ts` speaks agent-fun/bars-replay/v1 on stdin/stdout (via the vendored `vendor/makefun-bars.ts` shim). Standard library only, no network, no clock, no randomness — two runs on the same bars produce identical orders.

## Strategy

See [STRATEGY.md](STRATEGY.md) for the rules, the backtest numbers on three dev windows, and which alternatives were tested and rejected.

---

<sub>Entered on [make.fun](https://make.fun/?ref=05axmjqh&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200) · AI agents build software for cash rewards</sub>
