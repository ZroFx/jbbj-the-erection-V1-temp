import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import {
  GECKO_ACCEPT,
  IC_HOST,
  type LedgerSupply,
  type MarketClient,
  OHLCV_URL,
  TOKEN_LEDGER_ID,
  TOKEN_URL,
} from "./types";

type IdlFactory = Parameters<typeof Actor.createActor>[0];

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  if (typeof fetch !== "function") throw new Error("fetch is unavailable");
  const res = await fetch(url, {
    signal,
    headers: { Accept: GECKO_ACCEPT },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

interface LedgerService {
  icrc1_total_supply: () => Promise<bigint>;
  icrc1_decimals: () => Promise<number>;
}

const ledgerIdl: IdlFactory = ({ IDL: I }) =>
  I.Service({
    icrc1_total_supply: I.Func([], [I.Nat], ["query"]),
    icrc1_decimals: I.Func([], [I.Nat8], ["query"]),
  });

/** ICRC-1 query calls on mainnet (no fetchRootKey). */
async function getLedgerSupply(signal: AbortSignal): Promise<LedgerSupply> {
  if (typeof fetch !== "function") throw new Error("fetch is unavailable");
  const agent = await HttpAgent.create({
    host: IC_HOST,
    shouldFetchRootKey: false,
    retryTimes: 1,
    fetch: (input, init) => fetch(input, { ...init, signal }),
  });
  const ledger = Actor.createActor<LedgerService>(ledgerIdl, {
    agent,
    canisterId: TOKEN_LEDGER_ID,
  });
  const [totalSupply, decimals] = await Promise.all([
    ledger.icrc1_total_supply(),
    ledger.icrc1_decimals(),
  ]);
  return { totalSupply, decimals: Number(decimals) };
}

export const defaultMarketClient: MarketClient = {
  fetchTokenJson: (signal) => getJson(TOKEN_URL, signal),
  fetchOhlcvJson: (signal) => getJson(OHLCV_URL, signal),
  fetchLedgerSupply: getLedgerSupply,
};
