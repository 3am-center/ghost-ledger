export type UsageEventPayload = {
  licenseId: string;
  licenserId: string;
  canonicalHour: string;
  derivedAddress: string;
  seconds: number;
  timestamp?: number;
};

export type XrplJobPayload = {
  canonicalHour: string;
  derivedAddress: string;
  licenseId: string;
  licenserId: string;
  totalSeconds: number;
  memo: string;
  channelId?: string;
  tokenSymbol?: string;
  tokenIssuer?: string;
};

export type StreamEvent<TPayload> = {
  type: string;
  payload: TPayload;
  at: number;
};

export function toStreamEvent<TPayload>(
  type: string,
  payload: TPayload,
): StreamEvent<TPayload> {
  return { type, payload, at: Date.now() };
}
