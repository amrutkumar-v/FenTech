import type { ApiClient } from './contracts'
import { httpClient } from './http/adapter'

let client: ApiClient = httpClient

export function getApi(): ApiClient {
  return client
}

/** Test hook. */
export function __setApiForTests(c: ApiClient | null): void {
  client = c ?? httpClient
}
