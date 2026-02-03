export type LicenseUsageLog = {
  licenseId: string;
  licenserId: string;
  deviceTimestamp: number;
  seconds: number;
};

export type CanonicalWindow = {
  label: string;
  windowSeconds: number;
  startedAt: number;
};

export function getCanonicalWindow(
  epochSeconds: number,
  windowSeconds: number,
): CanonicalWindow {
  if (!Number.isFinite(epochSeconds)) {
    throw new Error("epochSeconds must be finite");
  }
  const aligned = Math.floor(epochSeconds / windowSeconds) * windowSeconds;
  const date = new Date(aligned * 1000);
  const label = date.toISOString().replace(/\.\d{3}Z$/, "Z");
  return { label, windowSeconds, startedAt: aligned };
}

export function deriveBip44Path(
  licenseId: string,
  timestamp: number,
  index: number,
): string {
  return `m/44'/144'/${licenseId}'/${timestamp}/${index}`;
}

export function memoFromLicenser(licenserId: string, address: string): string {
  return `${licenserId}:${address}`;
}

export function parseMemo(memo: string): {
  licenserId: string;
  address: string;
} {
  const [licenserId, address] = memo.split(":");
  if (!licenserId || !address) {
    throw new Error("invalid memo payload");
  }
  return { licenserId, address };
}
