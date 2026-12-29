import { QueryClient } from '@tanstack/react-query'
import type { Meta, Question } from './domain'
export const client = new QueryClient({
  defaultOptions: {
    queries: { networkMode: 'always', staleTime: Infinity, retry: 1 },
  },
})
async function read<T>(name: string): Promise<T> {
  const url = '/bank/' + name
  for (const cache of ['default', 'reload'] as const) {
    const response = await fetch(url, { cache })
    if (response.ok) {
      try {
        const rows = await response.json()
        if (Array.isArray(rows)) return rows as T
      } catch {
        /* A stale asset can contain the HTML shell. */
      }
    }
  }
  throw Error('문항 파일을 불러올 수 없습니다.')
}
export const catalogue = () => read<Meta[]>('index.json')
export async function question(m: Meta) {
  const rows = await client.fetchQuery({
    queryKey: ['chunk', m.chunk],
    queryFn: () => read<Question[]>(m.chunk),
  })
  const q = rows.find((x) => x.id === m.id)
  if (!q) throw Error('문항을 찾을 수 없습니다.')
  return q
}
