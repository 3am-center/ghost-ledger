function toBufferSource(
  input: ArrayBuffer | ArrayBufferView | string,
): ArrayBuffer {
  if (typeof input === "string") {
    return new TextEncoder().encode(input).buffer;
  }
  if (input instanceof ArrayBuffer) {
    return input;
  }
  if (ArrayBuffer.isView(input)) {
    const { buffer, byteOffset, byteLength } = input;
    return buffer.slice(byteOffset, byteOffset + byteLength);
  }
  throw new TypeError("Unsupported input for sha256");
}

export async function sha256(
  input: ArrayBuffer | ArrayBufferView | string,
): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto subtle API is unavailable");
  }
  const digest = await subtle.digest("SHA-256", toBufferSource(input));
  return new Uint8Array(digest);
}
