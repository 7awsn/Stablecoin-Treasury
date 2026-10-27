/**
 * Currencies the platform can hold or quote.
 *
 * A "currency" here is either a stablecoin (held on-chain) or a fiat currency
 * (used only as the source/target of on/off-ramp operations). Every currency
 * declares its canonical number of decimal places, which the Money value
 * object uses as its fixed-point scale. Stablecoins settle at 6 decimals on
 * the networks we target (USDC/USDT native precision); fiat uses 2.
 */

export const STABLECOINS = ["USDC", "USDT"] as const;
export type Stablecoin = (typeof STABLECOINS)[number];

export const FIAT = ["USD", "BRL", "EUR"] as const;
export type Fiat = (typeof FIAT)[number];

export type CurrencyCode = Stablecoin | Fiat;

export interface CurrencyMeta {
  code: CurrencyCode;
  /** Fixed-point scale: number of minor-unit decimals. */
  decimals: number;
  kind: "stablecoin" | "fiat";
  symbol: string;
  name: string;
  /** CoinGecko id, when the currency is a tradable asset with market data. */
  coingeckoId?: string;
  /** DefiLlama stablecoin id, used for per-chain supply distribution. */
  defillamaId?: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  USDC: {
    code: "USDC",
    decimals: 6,
    kind: "stablecoin",
    symbol: "USDC",
    name: "USD Coin",
    coingeckoId: "usd-coin",
    defillamaId: "2",
  },
  USDT: {
    code: "USDT",
    decimals: 6,
    kind: "stablecoin",
    symbol: "USDT",
    name: "Tether USD",
    coingeckoId: "tether",
    defillamaId: "1",
  },
  USD: { code: "USD", decimals: 2, kind: "fiat", symbol: "$", name: "US Dollar" },
  BRL: { code: "BRL", decimals: 2, kind: "fiat", symbol: "R$", name: "Brazilian Real" },
  EUR: { code: "EUR", decimals: 2, kind: "fiat", symbol: "€", name: "Euro" },
};

export function isStablecoin(code: string): code is Stablecoin {
  return (STABLECOINS as readonly string[]).includes(code);
}

export function currencyMeta(code: CurrencyCode): CurrencyMeta {
  return CURRENCIES[code];
}
