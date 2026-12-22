import { useSyncExternalStore } from 'react'

/** Whether the last request reached the server. navigator.onLine only knows about the network cable. */
let reachable = true
let staleSince: string | null = null
const listeners = new Set<() => void>()

export function setReachable(value: boolean): void {
  if (value === reachable && !(value && staleSince)) return
  reachable = value
  if (value) staleSince = null
  listeners.forEach((l) => l())
}

/** A saved copy was shown instead of a live answer. */
export function markStale(updatedAt: string): void {
  if (staleSince && staleSince <= updatedAt) return
  staleSince = updatedAt
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const isReachable = () => reachable
export const useReachable = () => useSyncExternalStore(subscribe, () => reachable)
export const useStaleSince = () => useSyncExternalStore(subscribe, () => staleSince)
