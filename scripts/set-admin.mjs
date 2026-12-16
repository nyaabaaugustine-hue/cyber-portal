// Promote or demote a portal user.
// Usage: node scripts/set-admin.mjs <email> [user|admin|super_admin]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envPath = path.join(root, '.env.local')
const env = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : ''
const url = process.env.DATABASE_URL || env.match(/^DATABASE_URL=(.*)$/m)?.[1]?.trim()
if (!url) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}

const email = (process.argv[2] || '').trim().toLowerCase()
const role = process.argv[3] || 'super_admin'
if (!email) {
  console.error('Usage: node scripts/set-admin.mjs <email> [user|admin|super_admin]')
  process.exit(1)
}
if (!['user', 'admin', 'super_admin'].includes(role)) {
  console.error('Role must be user, admin or super_admin')
  process.exit(1)
}

const client = new pg.Client({
  connectionString: url,
  ssl: url.includes('localhost') ? false : { rejectUnauthorized: false }
})
await client.connect()
try {
  const res = await client.query(
    `update users
        set is_admin = $2, platform_role = $3, updated_at = now()
      where email = $1
      returning id, email, is_admin, platform_role`,
    [email, role !== 'user', role]
  )
  if (res.rowCount === 0) {
    console.error(`No user found with email ${email}`)
    process.exitCode = 1
  } else {
    console.log(JSON.stringify(res.rows[0]))
  }
} finally {
  await client.end()
}
