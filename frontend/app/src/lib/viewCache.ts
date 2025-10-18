import { makeKey } from './cache'

// Cache de sessão em memória para dados de visualização (por página/filtros)
// Mantém dados enquanto a aplicação estiver aberta, sobrevivendo a trocas de rota.
const store = new Map<string, { value: any; expiresAt: number }>()
const DEFAULT_TTL = 60 * 60 * 1000 // 1 hora

export function getViewCache<T>(key: string): T | undefined {
  const entry = store.get(key)
  if (!entry) return undefined
  if (entry.expiresAt < Date.now()) {
    store.delete(key)
    return undefined
  }
  return entry.value as T
}

export function setViewCache<T>(key: string, value: T, ttlMs: number = DEFAULT_TTL) {
  store.set(key, { value, expiresAt: Date.now() + ttlMs })
}

export function makeViewKey(name: string, payload: Record<string, any>): string {
  return makeKey(name, payload)
}