export type Provenance = {
  provider: string
  sourceUrl: string
  fetchedAt: string
}

const CACHE = new Map<string, { at: number; value: unknown }>()

export async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  const hit = CACHE.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T
  const value = await loader()
  CACHE.set(key, { at: Date.now(), value })
  return value
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000,
): Promise<Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'User-Agent': 'RUseen/1.0 (travel planner; contact@ruseen.ru)',
      Accept: 'application/json',
      ...(init.headers ?? {}),
    },
  })
}

export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 12_000): Promise<T> {
  const response = await fetchWithTimeout(url, init, timeoutMs)
  if (!response.ok) {
    throw new Error(`${url} -> HTTP ${response.status}`)
  }
  return response.json() as Promise<T>
}
