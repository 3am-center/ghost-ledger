export type IssuedCurrencyValue = {
  currency: string;
  issuer: string;
  value: string;
};

export function normalizeTokenSymbol(symbol: string) {
  const uppercase = symbol.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(uppercase)) {
    throw new Error("Token symbol must be exactly three alphabetic characters (e.g., LIC).");
  }
  return uppercase;
}

export function buildIssuedCurrency(amount: string, symbol?: string, issuer?: string) {
  if (!symbol || !issuer) {
    return undefined;
  }
  return {
    currency: normalizeTokenSymbol(symbol),
    issuer,
    value: amount,
  } as IssuedCurrencyValue;
}
