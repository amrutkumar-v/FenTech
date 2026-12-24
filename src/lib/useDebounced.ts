import { useEffect, useState } from 'react'

/** The value once typing has paused, so a search asks the server once and not for every letter. */
export function useDebounced<T>(value: T, ms = 220): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(value), ms)
    return () => window.clearTimeout(id)
  }, [value, ms])
  return settled
}
