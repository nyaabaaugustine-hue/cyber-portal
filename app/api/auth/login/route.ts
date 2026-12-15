import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { verifyPassword } from '@/lib/crypto'
import { createSession } from '@/lib/auth'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  let body: { email?: string; password?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const email = (body.email ?? '').trim().toLowerCase()
  const rows = await query<{ id: string; password_hash: string }>(
    'select id, password_hash from users where email = $1 limit 1',
    [email]
  )
  const user = rows[0]
  if (!user || !verifyPassword(body.password ?? '', user.password_hash)) {
    return NextResponse.json({ error: 'invalid_credentials' }, { status: 401 })
  }
  await createSession(user.id)
  return NextResponse.json({ ok: true })
}
