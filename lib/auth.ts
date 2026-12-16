import { cookies } from 'next/headers'
import { query } from './db'
import { randomToken, sha256 } from './crypto'

export const SESSION_COOKIE = 'cyber_session'
const SESSION_DAYS = 30

export type SessionUser = {
  id: string
  email: string
  name: string
  is_admin: boolean
  platform_role: string
}

export type Membership = {
  organisation_id: string
  organisation_name: string
  role: string
}

export async function createSession(userId: string): Promise<string> {
  const token = randomToken(32)
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)
  await query(
    'insert into sessions (user_id, token_hash, expires_at) values ($1, $2, $3)',
    [userId, sha256(token), expires]
  )
  const store = await cookies()
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires
  })
  return token
}

export async function destroySession(): Promise<void> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (token) await query('delete from sessions where token_hash = $1', [sha256(token)])
  store.delete(SESSION_COOKIE)
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (!token) return null
  const rows = await query<SessionUser>(
    `select u.id, u.email, u.name, u.platform_role,
            (u.is_admin or u.platform_role in ('admin','super_admin')) as is_admin
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()
      limit 1`,
    [sha256(token)]
  )
  return rows[0] ?? null
}

export async function getMembership(userId: string): Promise<Membership | null> {
  const rows = await query<Membership>(
    `select m.organisation_id, o.name as organisation_name, m.role
       from memberships m join organisations o on o.id = m.organisation_id
      where m.user_id = $1
      order by m.created_at asc
      limit 1`,
    [userId]
  )
  return rows[0] ?? null
}
