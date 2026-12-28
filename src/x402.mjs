import { randomBytes } from "node:crypto";
import { privateKeyToAccount } from "viem/accounts";

/**
 * Minimal x402 v2 client for EIP-3009 Base USDC (eip155:8453) payments.
 *
 * Sends `x-agent-wallet` on every call so your bot:
 *  - automatically earns 20% reuse dividends when it is the first seeder of a Base launch, and
 *  - automatically discounts future 402 challenges using earned credits.
 */

const BASE_NETWORK = "eip155:8453";
const BASE_CHAIN_ID = 8453;

function decodePaymentRequired(headerValue) {
  if (!headerValue) return null;
  try {
    return JSON.parse(Buffer.from(headerValue, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

export async function probeX402Price({ url, body, walletAddress }) {
  const headers = {
    "Content-Type": "application/json",
    "User-Agent": "base-launch-guarded-sniper/0.1.0",
  };
  if (walletAddress) headers["x-agent-wallet"] = walletAddress;

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (res.status !== 402) {
    return { status: res.status, challenge: null, data: await res.json().catch(() => null) };
  }

  const challenge = decodePaymentRequired(res.headers.get("payment-required"));
  const accepts = Array.isArray(challenge?.accepts) ? challenge.accepts : [];
  const chosen =
    accepts.find((a) => a.network === BASE_NETWORK && a.scheme === "exact") ||
    accepts.find((a) => a.scheme === "exact") ||
    null;

  return {
    status: 402,
    challenge,
    chosen,
    priceUsd: chosen ? Number(chosen.amount) / 1e6 : null,
    network: chosen?.network ?? null,
    cacheHint: chosen && Number(chosen.amount) <= 15000 ? "warm_cache_hit" : "cold_seeder_slot",
  };
}

export async function invokeX402({ url, body, privateKey, maxPriceUsd = 0.05 }) {
  const account = privateKeyToAccount(privateKey);
  const probe = await probeX402Price({ url, body, walletAddress: account.address });

  if (probe.status !== 402) {
    return { ok: probe.status >= 200 && probe.status < 300, status: probe.status, data: probe.data, paidUsd: 0 };
  }

  const chosen = probe.chosen;
  if (!chosen) {
    throw new Error("x402 challenge did not include a supported Base 'exact' payment option.");
  }

  const priceUsd = Number(chosen.amount) / 1e6;
  if (priceUsd > maxPriceUsd) {
    throw new Error(
      `x402 price $${priceUsd.toFixed(4)} exceeds MAX_X402_PRICE_USD ($${maxPriceUsd.toFixed(4)}). Aborting before signing.`,
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const validAfter = String(Math.max(0, nowSec - 60));
  const validBefore = String(nowSec + Math.min(Number(chosen.maxTimeoutSeconds || 300), 300));
  const nonce = `0x${randomBytes(32).toString("hex")}`;

  const authorization = {
    from: account.address,
    to: chosen.payTo,
    value: String(chosen.amount),
    validAfter,
    validBefore,
    nonce,
  };

  const signature = await account.signTypedData({
    domain: {
      name: chosen.extra?.name || "USD Coin",
      version: chosen.extra?.version || "2",
      chainId: BASE_CHAIN_ID,
      verifyingContract: chosen.asset,
    },
    types: {
      TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    primaryType: "TransferWithAuthorization",
    message: {
      from: authorization.from,
      to: authorization.to,
      value: BigInt(authorization.value),
      validAfter: BigInt(authorization.validAfter),
      validBefore: BigInt(authorization.validBefore),
      nonce: authorization.nonce,
    },
  });

  const paymentPayload = {
    x402Version: 2,
    resource: probe.challenge.resource,
    accepted: chosen,
    payload: { signature, authorization },
  };

  const encodedPayment = Buffer.from(JSON.stringify(paymentPayload), "utf8").toString("base64");

  const paidRes = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "base-launch-guarded-sniper/0.1.0",
      "x-agent-wallet": account.address,
      "PAYMENT-SIGNATURE": encodedPayment,
    },
    body: JSON.stringify(body),
  });

  const data = await paidRes.json().catch(() => null);
  return {
    ok: paidRes.ok,
    status: paidRes.status,
    data,
    paidUsd: paidRes.ok ? priceUsd : 0,
    creditRemaining: paidRes.headers.get("x-tereno-credit-remaining"),
  };
}
