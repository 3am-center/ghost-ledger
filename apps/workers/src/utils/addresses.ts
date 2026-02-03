import { deriveBip44Path } from "@ghost-ledger/core";

function toBase58(bytes: Uint8Array): string {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let digits = [0];
  for (const byte of bytes) {
    let carry = byte;
    for (let j = 0; j < digits.length; j++) {
      const value = digits[j] * 256 + carry;
      digits[j] = value % 58;
      carry = Math.floor(value / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  return digits
    .reverse()
    .map((digit) => alphabet[digit])
    .join("");
}

export async function deriveDemoAddress(
  xpub: string,
  licenseId: string,
  timestamp: number,
  index = 0,
) {
  const path = deriveBip44Path(licenseId, timestamp, index);
  const data = new TextEncoder().encode(`${xpub}:${path}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashBytes = new Uint8Array(hashBuffer);
  return `r${toBase58(hashBytes).slice(0, 33)}`;
}
