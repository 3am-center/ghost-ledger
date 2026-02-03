export function json(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    ...init,
  });
}

export function badRequest(message: string): Response {
  return json({ error: message }, { status: 400 });
}

export function serverError(error: unknown): Response {
  console.error(error);
  return json({ error: 'internal_error' }, { status: 500 });
}
