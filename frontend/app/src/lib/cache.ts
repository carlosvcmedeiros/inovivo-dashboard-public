type CacheRecord<T> = { savedAt: number; ttlMs: number; value: T }

const memory = new Map<string, CacheRecord<any>>()
const pending = new Map<string, Promise<any>>()
const PREFIX = 'dashcache:'

function now(): number { return Date.now() }
function isValid<T>(rec: CacheRecord<T> | null | undefined): rec is CacheRecord<T> {
  return !!rec && now() - rec.savedAt < rec.ttlMs
}

function readLS<T>(key: string): CacheRecord<T> | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const obj = JSON.parse(raw) as CacheRecord<T>
    return obj || null
  } catch {
    return null
  }
}

function writeLS<T>(key: string, rec: CacheRecord<T>): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(PREFIX + key, JSON.stringify(rec))
  } catch {
    // Silencia quota errors
  }
}

export async function cachedFetch<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
  const k = key
  const mem = memory.get(k) as CacheRecord<T> | undefined
  if (isValid(mem)) return mem!.value

  const ls = readLS<T>(k)
  if (isValid(ls)) {
    memory.set(k, ls!)
    return ls!.value
  }

  const inflight = pending.get(k) as Promise<T> | undefined
  if (inflight) return inflight

  const p = (async () => {
    const value = await fetcher()
    const rec: CacheRecord<T> = { savedAt: now(), ttlMs, value }
    memory.set(k, rec)
    writeLS(k, rec)
    return value
  })().finally(() => {
    pending.delete(k)
  })
  pending.set(k, p)
  return p
}

export function invalidateCache(prefix?: string): void {
  const pref = String(prefix || '')
  for (const k of memory.keys()) {
    if (!pref || k.startsWith(pref)) memory.delete(k)
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const toRemove: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const full = localStorage.key(i)
        if (!full) continue
        if (!pref && full.startsWith(PREFIX)) toRemove.push(full)
        else if (pref && full.startsWith(PREFIX + pref)) toRemove.push(full)
      }
      for (const k of toRemove) localStorage.removeItem(k)
    }
  } catch {}
}

export function makeKey(base: string, params?: any): string {
  try {
    const p = params ? JSON.stringify(params) : ''
    return `${base}:${simpleHash(p)}`
  } catch {
    return base
  }
}

function simpleHash(s: string): string {
  let h1 = 0xdeadbeef ^ s.length, h2 = 0x41c6ce57 ^ s.length
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = (h1 ^ (h1 >>> 16)) >>> 0
  h2 = (h2 ^ (h2 >>> 16)) >>> 0
  return (h1.toString(16) + h2.toString(16)).padStart(16, '0')
}