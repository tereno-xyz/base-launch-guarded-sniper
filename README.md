<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/banner-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="images/banner-light.png" />
  <img src="images/banner-dark.png" alt="Tereno — Base Launch Guarded Sniper Starter" width="100%" />
</picture>

<br/>
<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/lockup-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="images/lockup-light.png" />
  <img src="images/lockup-dark.png" alt="Tereno" width="220" />
</picture>

# base-launch-guarded-sniper

### Simulate buy/sell exit, sell taxes & deployer cabals before your bot swaps a Base launch.

**A minimal, non-custodial Base mainnet launch sniper & swap bot starter (`Node.js 20+`, single dependency: `viem`).**
Polls [Tereno's free live Base launches radar](https://www.tereno.xyz/api/v1/launches) (Uniswap V3/V4 & Clanker), drops honeypots and 99%-concentrated tokens automatically, quotes Uniswap V3 swaps for free, runs fresh block-level exit simulation (`token.launch.guard`) and optional Sybil cabal tracing (`token.holders.guard`) via x402 Base USDC, and signs guarded swap calldata locally on your machine.

<br/>

[![Base](https://img.shields.io/badge/Base-0052FF?style=for-the-badge&logo=coinbase&logoColor=white)](https://base.org)
[![Uniswap V3/V4](https://img.shields.io/badge/Uniswap-V3%20%26%20V4-FF007A?style=for-the-badge)](https://app.uniswap.org)
[![x402](https://img.shields.io/badge/x402%20%C2%B7%20USDC-2775CA?style=for-the-badge)](https://www.x402.org)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-tereno--xyz%2Fskills-8B5CF6?style=for-the-badge)](https://github.com/tereno-xyz/skills)

[![license](https://img.shields.io/badge/license-MIT-green?style=flat-square)](./LICENSE)
[![non-custodial](https://img.shields.io/badge/custody-100%25%20non--custodial-success?style=flat-square)](#-security-invariants)
[![zero-usdc dry-run](https://img.shields.io/badge/dry--run-0%20USDC%20%C2%B7%200%20keys-blue?style=flat-square)](#-30-second-quickstart-dry-run-0-usdc)
[![cache hit](https://img.shields.io/badge/cached%20audit-%240.01%20%C2%B7%2011ms-8B5CF6?style=flat-square)](#-shared-work-cache--20-reuse-dividends)

```bash
git clone https://github.com/tereno-xyz/base-launch-guarded-sniper.git
cd base-launch-guarded-sniper && npm install && npm start
```

</div>

---

## ⚡ Why this exists

Every day on Base, dozens of newly initialized Uniswap V4 / V3 / Clanker pools are **honeypots (`canSell: false`), hidden sell-tax traps, or 99%-concentrated deployer cabals**. Checking bytecode, simulating buy/sell exits, and tracing ETH funding graphs locally takes **8–12 sequential RPC calls** that stall serverless bots and burn archive RPC quotas.

`base-launch-guarded-sniper` wires a deterministic pre-swap firewall directly into your sniper loop:

```text
1. Poll live Base launches radar (Uniswap V3/V4 + Clanker)    [FREE · Zero RPC Keys]
2. Drop known honeypots & >40% top-10 concentration instantly [FREE · Radar Snapshot]
3. Quote live Uniswap V3 route & gas cost on Base             [FREE · swap.quote]
4. Run fresh block-level buy/sell exit audit via x402 USDC    [$0.01 cached / $0.04 cold · Base USDC]
5. Optional: trace deployer-funded Sybil cabal clusters       [token.holders.guard]
6. Prepare guarded swap calldata & sign locally on Base       [Non-Custodial · viem]
```

---

## 🚀 30-Second Quickstart (Dry-Run, 0 USDC)

Works immediately with **no `.env`, no Alchemy key, and no wallet**:

```bash
git clone https://github.com/tereno-xyz/base-launch-guarded-sniper.git
cd base-launch-guarded-sniper
npm install
npm start
```

Or target any specific Base ERC-20 token (e.g. `AERO`):

```bash
TARGET_TOKEN=0x940181a94A35A4569E4529A3CDfB74e38FD98631 npm start
```

### Example Live Output

```text
================================================================
[BASE-LAUNCH-GUARDED-SNIPER] 2026-12-28T17:39:12.540Z
Mode: DRY-RUN (no PRIVATE_KEY — 0 USDC spent)
================================================================
[1/4] Base 24h Radar (free): observed=80 | checked=72 | blocked=21 | honeypots(cannotSell)=6 | allow=32
[2/4] Pre-filtered 23 honeypot/high-risk launch(es): EUR (EXIT_SIMULATION_FAILED,EXCESSIVE_HOLDER_CONCENTRATION) | FREENET (...) | PEDOLON (...)
[2/4] 32 clean candidate launch(es) passed initial radar filter.

----------------------------------------------------------------
Token: RATTLE (0x794ac935592a7b4e3ee59d94fbc18db0a8e4d260) | signal=pool_created_launch
  Radar snapshot: verdict=allow | canSell=true | sellTaxBps=0 | top10=0% | block=76434314
  [Launch Firewall Probe] x402 cost: $0.040 Base USDC (cold_seeder_slot)
```

---

## 🔁 Shared-Work Cache & 20% Reuse Dividends

Every paid check sends your `x-agent-wallet` header to [Tereno](https://www.tereno.xyz):

| Cache State | Your Cost | What Happens |
|---|---:|---|
| **Cold Miss (Seeder)** | `$0.04` USDC | Your bot seeds the verified launch profile and earns **20% reuse credits** every time another sniper bot checks the same token. |
| **Warm Hit (Shared)** | `$0.01–$0.02` USDC | Sub-second cached verdict with EIP-712 receipt. Earned credits automatically discount future `402` challenges. |

---

## 🛡️ Safe Mode (Fresh Block-Level Audit + Swap Plan, No Broadcast)

1. Copy the config template:
   ```bash
   cp .env.example .env
   ```
2. Set `PRIVATE_KEY` (a Base wallet with a small USDC balance — `$1 USDC` covers up to 50–100 cached checks).
3. Keep `LIVE_SWAP=false` (default):

```bash
npm start          # single scan
npm run loop       # continuous sniper loop (default every 60s)
```

Set `LIVE_SWAP=true` ONLY when you are ready to sign and broadcast Base mainnet swaps (requires tiny Base ETH for L2 gas, `~$0.004/swap`).

---

## ⚙️ Configuration Reference

| Variable | Default | Description |
|---|---|---|
| `TARGET_TOKEN` | *(empty)* | Pin a specific Base ERC-20 address. Empty = scan live Base launches radar. |
| `TOKEN_IN` | Base USDC | Input token (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`). |
| `AMOUNT_IN_ATOMIC` | `100000` | Input amount in atomic units (`100000` = `$0.10 USDC`). |
| `MAX_SLIPPAGE_BPS` | `100` | Max slippage in basis points (`100` = 1%). |
| `MAX_SELL_TAX_BPS` | `500` | Block tokens with simulated sell tax above 5%. |
| `MAX_TOP10_CONCENTRATION_PCT` | `40` | Pre-filter launches where top 10 holders own >40%. |
| `CHECK_HOLDERS_CABAL` | `false` | Set `true` to also run `token.holders.guard` (deployer-funded Sybil clusters). |
| `ALLOW_REVIEW_VERDICT` | `false` | Strict by default: only `verdict === "allow"` passes the firewall. |
| `MAX_X402_PRICE_USD` | `0.05` | Hard per-call x402 budget cap (aborts before signing if exceeded). |
| `LIVE_SWAP` | `false` | Must be `true` to broadcast transactions on Base mainnet. |
| `LOOP_INTERVAL_MS` | `60000` | Polling interval for `npm run loop` (60 seconds). |

---

## 🔒 Security Invariants

- **Non-custodial by design:** `PRIVATE_KEY` never leaves your machine. All EIP-3009 payment signatures and Base swap transactions are signed locally with `viem`.
- **Hard pre-sign budget cap:** `src/x402.mjs` enforces `MAX_X402_PRICE_USD` *before* signing any EIP-3009 authorization.
- **Fail-closed exit simulation:** Any token where `canSell !== true`, `sellTaxBps > MAX_SELL_TAX_BPS`, or `verdict !== "allow"` is rejected before swap calldata is prepared.
- **Session deduplication:** Already-audited tokens are skipped in `--loop` mode to avoid redundant x402 spend.

---

## 🔗 Tereno Ecosystem

- **Sibling Starter (Polymarket):** [`tereno-xyz/polymarket-guarded-bot`](https://github.com/tereno-xyz/polymarket-guarded-bot) — Non-custodial Polymarket bot with UMA Oracle & 50-50 firewall
- **Live Base Launches Feed:** `GET https://www.tereno.xyz/api/v1/launches`
- **Agent Skills (`SKILL.md`):** `npx skills add tereno-xyz/skills`
- **MCP Server (Claude / Cursor / OpenClaw):** `npx -y tereno-mcp`
- **Docs:** [tereno.xyz/docs](https://www.tereno.xyz/docs)

## License

MIT
