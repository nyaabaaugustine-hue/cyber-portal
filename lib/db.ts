import { Pool } from 'pg'

const globalForDb = globalThis as unknown as { cyberPool?: Pool }

export function db(): Pool {
  if (!globalForDb.cyberPool) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    globalForDb.cyberPool = new Pool({
      connectionString: url,
      ssl: url.includes('localhost') || url.includes('127.0.0.1') ? false : { rejectUnauthorized: false }
    })
  }
  return globalForDb.cyberPool
}

export async function query<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const result = await db().query(text, params)
  return result.rows as T[]
}
