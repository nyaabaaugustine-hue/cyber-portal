import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}
const sql = fs.readFileSync(path.join(root, 'db', 'schema.sql'), 'utf8')
const client = new pg.Client({ connectionString: url, ssl: url.includes('localhost') ? false : { rejectUnauthorized: false } })
await client.connect()
try {
  await client.query(sql)
  console.log('Schema applied.')
} finally {
  await client.end()
}
