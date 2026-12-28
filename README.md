# Base Launch Guarded Sniper Starter (Honeypot & Cabal Firewall)

A minimal, non-custodial Base mainnet launch sniper & swap bot starter (`Node.js 20+`, single dependency: `viem`) that **simulates buy/sell exit, checks sell taxes, and screens holder concentration/cabals before signing any swap on Base**.

Most Base launch snipers ape blind into honeypots, hidden sell taxes, and deployer-funded Sybil cabals. This starter puts a deterministic onchain firewall inside your sniper loop:

```text
1. Poll live Base launches radar (Uniswap V3/V4 + Clanker)   [FREE]
2. Drop known honeypots & excessive concentration instantly   [FREE]
3. Quote live Uniswap V3 route & gas cost on Base             [FREE]
4. Run fresh block-level buy/sell exit audit via x402 USDC    [$0.01 cached / $0.04 cold · Base USDC]
5. Optional: trace deployer-funded Sybil cabal clusters       [token.holders.guard]
6. Prepare guarded calldata & sign locally on Base            [Non-Custodial]
```

## Why Use This Starter?

- **Zero custody:** Your Base private key **never leaves your machine**. Approvals and swaps are signed locally via `viem`.
- **Free live Base launch radar:** Polls `GET https://www.tereno.xyz/api/v1/launches` with zero RPC setup or Alchemy API keys required.
- **Fresh block-level exit simulation:** Runs `token.launch.guard` via [x402](https://www.tereno.xyz) in Base USDC (`eip155:8453`) right before swapping — aborts automatically if `canSell !== true` or `sellTaxBps > MAX_SELL_TAX_BPS`.
- **Shared-work cache & 20% reuse dividends:** Sends `x-agent-wallet` on every audit — if your bot is the first to audit a hot Base launch, it earns **20% reuse credits** every time other bots query the same token. Cached checks cost **$0.01** (~11ms).
- **Zero-USDC Dry-Run out of the box:** Run `npm start` immediately with no `.env` and no wallet to see live Base launches, blocked honeypots, and swap quotes.

---

## 30-Second Quickstart (Dry-Run, 0 USDC)

```bash
git clone https://github.com/tereno-xyz/base-launch-guarded-sniper.git
cd base-launch-guarded-sniper
npm install
npm start
```

You can also target any specific Base ERC-20 token directly:

```bash
TARGET_TOKEN=0x940181a94A35A4569E4529A3CDfB74e38FD98631 npm start
```

---

## Running with Fresh Paid Audits & Continuous Loop

1. Copy the config template:
   ```bash
   cp .env.example .env
   ```
2. Set `PRIVATE_KEY` (a Base wallet with a small USDC balance for x402 audits + tiny ETH for gas if broadcasting swaps).
3. Keep `LIVE_SWAP=false` (default safe mode) to verify fresh firewall audits and swap plans without broadcasting transactions.

```bash
npm start          # single scan
npm run loop       # continuous loop (default every 60s)
```

Set `LIVE_SWAP=true` ONLY when you are ready to broadcast signed Base mainnet swaps.

---

## Configuration Reference

| Variable | Default | Description |
|---|---|---|
| `TARGET_TOKEN` | *(empty)* | Pin a specific Base ERC-20 address. Empty = scan live Base launches radar. |
| `TOKEN_IN` | Base USDC | Input token address (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`). |
| `AMOUNT_IN_ATOMIC` | `100000` | Input amount in atomic units (`100000` = `$0.10 USDC`). |
| `MAX_SLIPPAGE_BPS` | `100` | Max slippage in basis points (`100` = 1%). |
| `MAX_SELL_TAX_BPS` | `500` | Block tokens with simulated sell tax above 5%. |
| `MAX_TOP10_CONCENTRATION_PCT` | `40` | Pre-filter launches where top 10 holders own >40%. |
| `CHECK_HOLDERS_CABAL` | `false` | Set `true` to also run `token.holders.guard` (deployer-funded Sybil cluster graph). |
| `MAX_X402_PRICE_USD` | `0.05` | Hard budget cap per x402 call (aborts before signing if exceeded). |
| `LIVE_SWAP` | `false` | Must be `true` to broadcast transactions on Base mainnet. |
| `LOOP_INTERVAL_MS` | `60000` | Polling interval for `npm run loop` (60 seconds). |

---

## Links

- Live Base Launches Feed: `GET https://www.tereno.xyz/api/v1/launches`
- Guarded Swap Docs: [tereno.xyz](https://www.tereno.xyz)
- MCP Server (Claude / Cursor / OpenClaw): `npx tereno-mcp`

## License

MIT
