import { existsSync } from "node:fs";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { invokeX402, probeX402Price } from "./x402.mjs";

if (existsSync(".env") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Ignore malformed .env lines
  }
}

const args = new Set(process.argv.slice(2));
const LOOP_MODE = args.has("--loop");
const SCAN_ONLY = args.has("--scan-only");

const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const FALLBACK_DRYRUN_WALLET = "0x000000000000000000000000000000000000dEaD";

const CONFIG = {
  terenoBaseUrl: (process.env.TERENO_BASE_URL || "https://www.tereno.xyz").replace(/\/+$/, ""),
  via: "base-sniper-starter",
  targetToken: (process.env.TARGET_TOKEN || "").trim(),
  tokenIn: (process.env.TOKEN_IN || BASE_USDC).trim(),
  amountInAtomic: (process.env.AMOUNT_IN_ATOMIC || "100000").trim(),
  maxSlippageBps: Number(process.env.MAX_SLIPPAGE_BPS || "100"),
  maxSellTaxBps: Number(process.env.MAX_SELL_TAX_BPS || "500"),
  maxTop10Pct: Number(process.env.MAX_TOP10_CONCENTRATION_PCT || "40"),
  checkHoldersCabal: process.env.CHECK_HOLDERS_CABAL === "true",
  allowReviewVerdict: process.env.ALLOW_REVIEW_VERDICT === "true",
  maxX402PriceUsd: Number(process.env.MAX_X402_PRICE_USD || "0.05"),
  privateKey: (process.env.PRIVATE_KEY || "").trim(),
  baseRpcUrl: (process.env.BASE_RPC_URL || "https://mainnet.base.org").trim(),
  liveSwap: process.env.LIVE_SWAP === "true",
  loopIntervalMs: Number(process.env.LOOP_INTERVAL_MS || "60000"),
};

const seenTokens = new Set();

function terenoUrl(path) {
  const sep = path.includes("?") ? "&" : "?";
  return `${CONFIG.terenoBaseUrl}${path}${sep}via=${encodeURIComponent(CONFIG.via)}`;
}

async function fetchJson(url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "base-launch-guarded-sniper/0.1.0",
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

function evaluateLaunchFirewall(auditPayload) {
  const result = auditPayload?.result || auditPayload || {};
  const verdict = String(result.verdict || auditPayload?.verdict || "unknown").toLowerCase();
  const canSell = result.exitSimulation?.canSell ?? result.canSell ?? null;
  const sellTaxBps = result.exitSimulation?.sellTaxBps ?? result.sellTaxBps ?? null;
  const reasonCodes = Array.isArray(result.reasonCodes) ? result.reasonCodes : [];

  const verdictOk = verdict === "allow" || (CONFIG.allowReviewVerdict && verdict === "review");
  const exitOk = canSell === true && (sellTaxBps === null || Number(sellTaxBps) <= CONFIG.maxSellTaxBps);

  return {
    passed: verdictOk && exitOk,
    verdict,
    canSell,
    sellTaxBps,
    reasonCodes,
    receiptUrl: auditPayload?.receiptUrl ? `${CONFIG.terenoBaseUrl}${auditPayload.receiptUrl}` : null,
  };
}

async function runCycle() {
  const account = CONFIG.privateKey ? privateKeyToAccount(CONFIG.privateKey) : null;
  const walletAddress = account ? account.address : FALLBACK_DRYRUN_WALLET;
  const modeLabel = !account
    ? "DRY-RUN (no PRIVATE_KEY — 0 USDC spent)"
    : CONFIG.liveSwap
      ? "LIVE GUARDED SWAP (Honeypot Firewall + Base Mainnet Broadcast)"
      : "GUARDED AUDIT & PREPARE (Honeypot Firewall + Swap Plan, no broadcast)";

  console.log(`\n================================================================`);
  console.log(`[BASE-LAUNCH-GUARDED-SNIPER] ${new Date().toISOString()}`);
  console.log(`Mode: ${modeLabel}`);
  if (account) console.log(`Wallet: ${account.address} | Chain: Base (8453)`);
  console.log(`================================================================`);

  let candidates = [];

  if (CONFIG.targetToken) {
    console.log(`[1/4] Using pinned TARGET_TOKEN: ${CONFIG.targetToken}`);
    candidates = [{ address: CONFIG.targetToken, symbol: "CUSTOM", signal: "manual_target", check: null }];
  } else {
    const radarRes = await fetchJson(terenoUrl("/api/v1/launches?limit=15"));
    if (!radarRes.ok || !Array.isArray(radarRes.data?.launches)) {
      throw new Error(`Failed to fetch Base launches radar: HTTP ${radarRes.status}`);
    }
    const r = radarRes.data;
    console.log(
      `[1/4] Base 24h Radar (free): observed=${r.observed} | checked=${r.checked} | blocked=${r.verdicts?.block ?? 0} | honeypots(cannotSell)=${r.cannotSell ?? 0} | allow=${r.verdicts?.allow ?? 0}`,
    );

    const blocked = [];
    for (const item of r.launches) {
      const c = item.check || {};
      if (c.verdict === "block" || c.canSell === false) {
        blocked.push(`${c.symbol || item.address.slice(0, 8)} (${(c.reasonCodes || []).slice(0, 2).join(",")})`);
        continue;
      }
      if (typeof c.top10ConcentrationPct === "number" && c.top10ConcentrationPct > CONFIG.maxTop10Pct) {
        blocked.push(`${c.symbol || item.address.slice(0, 8)} (top10=${c.top10ConcentrationPct}%)`);
        continue;
      }
      if (c.verdict === "allow" || (CONFIG.allowReviewVerdict && c.verdict === "review")) {
        candidates.push({
          address: item.address,
          symbol: c.symbol || item.address.slice(0, 10),
          signal: item.signal,
          check: c,
        });
      }
    }

    if (blocked.length > 0) {
      console.log(`[2/4] Pre-filtered ${blocked.length} honeypot/high-risk launch(es): ${blocked.slice(0, 4).join(" | ")}`);
    }
    console.log(`[2/4] ${candidates.length} clean candidate launch(es) passed initial radar filter.`);
  }

  if (candidates.length === 0) {
    console.log("  -> No clean Base launches in this window. Waiting for next cycle.");
    return;
  }

  for (const cand of candidates.slice(0, 3)) {
    const addr = cand.address;
    console.log(`\n----------------------------------------------------------------`);
    console.log(`Token: ${cand.symbol} (${addr}) | signal=${cand.signal}`);
    if (cand.check) {
      console.log(
        `  Radar snapshot: verdict=${cand.check.verdict} | canSell=${cand.check.canSell} | sellTaxBps=${cand.check.sellTaxBps} | top10=${cand.check.top10ConcentrationPct}% | block=${cand.check.computedAtBlock}`,
      );
    }

    // Step 3: Free Guarded Swap Quote (tests Uniswap V3 route + liquidity + gas)
    const quoteRes = await fetchJson(terenoUrl("/api/v1/execution/swap/quote"), {
      method: "POST",
      body: JSON.stringify({
        chainId: 8453,
        walletAddress,
        tokenIn: CONFIG.tokenIn,
        tokenOut: addr,
        amountIn: CONFIG.amountInAtomic,
        maxSlippageBps: CONFIG.maxSlippageBps,
      }),
    });

    if (quoteRes.ok && quoteRes.data?.plan) {
      const p = quoteRes.data.plan;
      console.log(
        `  [Swap Quote (free)] executionId=${p.executionId} | route=${p.protocol} | expectedOut=${p.expectedAmountOutAtomic} | gasUsd=$${p.estimatedGasCostUsd}`,
      );
    } else {
      console.log(
        `  [Swap Quote (free)] No direct V3 USDC route yet (${quoteRes.data?.error || `HTTP ${quoteRes.status}`}) — token may be V4/WETH-paired.`,
      );
    }

    const launchGuardUrl = terenoUrl("/api/v1/capabilities/token.launch.guard/invoke");
    const launchGuardBody = { address: addr, chain: "base" };

    if (!account || SCAN_ONLY) {
      const probe = await probeX402Price({
        url: launchGuardUrl,
        body: launchGuardBody,
      });
      console.log(
        `  [Launch Firewall Probe] x402 cost: $${probe.priceUsd?.toFixed(3) ?? "?"} Base USDC (${probe.cacheHint})`,
      );
      console.log(`  [Next Step] Set PRIVATE_KEY in .env to run fresh block-level audit & guarded swap execution.`);
      continue;
    }

    if (seenTokens.has(addr.toLowerCase())) {
      console.log(`  [Skip] Already audited in this session.`);
      continue;
    }

    // Step 4: Fresh block-level Honeypot / Exit Simulation Firewall via x402 Base USDC
    console.log(`  [3/4] Running fresh block-level token.launch.guard via x402 (Base USDC)...`);
    const audit = await invokeX402({
      url: launchGuardUrl,
      body: launchGuardBody,
      privateKey: CONFIG.privateKey,
      maxPriceUsd: CONFIG.maxX402PriceUsd,
    });

    if (!audit.ok) {
      console.log(`  [Audit Error] HTTP ${audit.status}: ${JSON.stringify(audit.data).slice(0, 200)}`);
      continue;
    }

    seenTokens.add(addr.toLowerCase());
    const fw = evaluateLaunchFirewall(audit.data);
    console.log(
      `  [Launch Firewall] verdict=${fw.verdict.toUpperCase()} | canSell=${fw.canSell} | sellTaxBps=${fw.sellTaxBps} | paid=$${audit.paidUsd.toFixed(3)}`,
    );
    if (fw.receiptUrl) console.log(`  [EIP-712 Receipt] ${fw.receiptUrl}`);

    if (!fw.passed) {
      console.log(`  [BLOCKED BY FIREWALL] Aborting swap. Reasons: ${fw.reasonCodes.join(", ")}`);
      continue;
    }

    // Optional Cabal / Sybil Holder Graph check
    if (CONFIG.checkHoldersCabal) {
      const holders = await invokeX402({
        url: terenoUrl("/api/v1/capabilities/token.holders.guard/invoke"),
        body: { address: addr, chain: "base" },
        privateKey: CONFIG.privateKey,
        maxPriceUsd: CONFIG.maxX402PriceUsd,
      });
      const hVerdict = String(holders.data?.result?.verdict || holders.data?.verdict || "unknown").toLowerCase();
      console.log(`  [Holders Cabal Check] verdict=${hVerdict.toUpperCase()} | paid=$${holders.paidUsd.toFixed(3)}`);
      if (hVerdict === "block") {
        console.log(`  [BLOCKED BY CABAL FIREWALL] Deployer-funded Sybil cluster detected. Aborting swap.`);
        continue;
      }
    }

    if (!quoteRes.ok || !quoteRes.data?.plan) {
      console.log(`  [Info] Token passed firewall, but no direct USDC->token V3 swap plan was quoted.`);
      continue;
    }

    // Prepare executable calldata via swap.execute (x402 Base USDC)
    console.log(`  [4/4] Preparing guarded swap calldata via swap.execute/invoke...`);
    const execRes = await invokeX402({
      url: terenoUrl("/api/v1/capabilities/swap.execute/invoke"),
      body: {
        executionId: quoteRes.data.plan.executionId,
        planHash: quoteRes.data.plan.planHash,
      },
      privateKey: CONFIG.privateKey,
      maxPriceUsd: CONFIG.maxX402PriceUsd,
    });

    if (!execRes.ok) {
      console.log(`  [Swap Prepare Error] HTTP ${execRes.status}: ${JSON.stringify(execRes.data).slice(0, 220)}`);
      continue;
    }

    console.log(`  [Swap Calldata Ready] status=${execRes.data?.status} | paid=$${execRes.paidUsd.toFixed(3)}`);

    if (!CONFIG.liveSwap) {
      console.log(`  [Safe Mode] LIVE_SWAP=false — swap calldata verified, NOT broadcast to Base.`);
      continue;
    }

    const txs = execRes.data?.transactions || execRes.data?.authorization?.transactions || [];
    if (!Array.isArray(txs) || txs.length === 0) {
      console.log(`  [Broadcast Skip] No raw transactions returned in payload.`);
      continue;
    }

    const walletClient = createWalletClient({
      account,
      chain: base,
      transport: http(CONFIG.baseRpcUrl),
    });
    const publicClient = createPublicClient({
      chain: base,
      transport: http(CONFIG.baseRpcUrl),
    });

    for (const tx of txs) {
      const hash = await walletClient.sendTransaction({
        to: tx.to,
        data: tx.data,
        value: tx.value ? BigInt(tx.value) : 0n,
      });
      console.log(`  [Broadcast] tx=${hash} — waiting for Base L2 confirmation...`);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      console.log(`  [Confirmed] block=${receipt.blockNumber} | status=${receipt.status}`);
    }
  }
}

async function main() {
  do {
    try {
      await runCycle();
    } catch (err) {
      console.error("[Cycle Error]", err instanceof Error ? err.message : err);
    }
    if (LOOP_MODE) {
      console.log(`\n[Loop] Sleeping ${Math.round(CONFIG.loopIntervalMs / 1000)}s until next scan...`);
      await new Promise((r) => setTimeout(r, CONFIG.loopIntervalMs));
    }
  } while (LOOP_MODE);
}

main();
