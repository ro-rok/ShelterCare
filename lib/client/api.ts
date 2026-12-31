/** JSON request. Throws with the server's message; an expired session goes to sign-in. */
export function redirectToLogin() {
  window.location.assign('/login')
}

export async function request<T = Record<string, unknown>>(
  url: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<T> {
  const { method = 'GET', body, headers } = options
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 401) redirectToLogin()
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.message || 'Request failed')
  return json as T
}

/** One per intended transfer; reuse it when retrying so the server can recognise the repeat. */
export function newIdempotencyKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}
