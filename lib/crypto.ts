import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual
} from 'node:crypto'

export function newId(): string {
  return randomBytes(16).toString('hex')
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `scrypt$${salt}$${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt' || !salt || !hash) return false
  const candidate = scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  return candidate.length === expected.length && timingSafeEqual(candidate, expected)
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

// Human-friendly licence key: CYBR-XXXX-XXXX-XXXX-XXXX
export function generateLicenceKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = randomBytes(16)
  let body = ''
  for (let i = 0; i < 16; i++) {
    if (i > 0 && i % 4 === 0) body += '-'
    body += alphabet[bytes[i] % alphabet.length]
  }
  return `CYBR-${body}`
}

export function normalizeLicenceKey(key: string): string {
  return key.trim().toUpperCase().replace(/\s+/g, '')
}

function licenceSecret(): Buffer {
  const raw = process.env.LICENCE_TOKEN_SECRET
  if (!raw || raw.length < 16) throw new Error('LICENCE_TOKEN_SECRET is not set')
  return Buffer.from(raw, 'base64')
}

export function encryptSecret(plain: string): string {
  const key = createHash('sha256').update(licenceSecret()).digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `v1.${iv.toString('base64url')}.${data.toString('base64url')}.${tag.toString('base64url')}`
}

export function decryptSecret(payload: string): string | null {
  try {
    const [v, ivPart, dataPart, tagPart] = payload.split('.')
    if (v !== 'v1' || !ivPart || !dataPart || !tagPart) return null
    const key = createHash('sha256').update(licenceSecret()).digest()
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'))
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(dataPart, 'base64url')), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

export type SignedTokenPayload = {
  typ: 'access' | 'lease'
  lic: string
  org: string
  inst: string
  plan: string
  exp: number
}

export function signToken(payload: SignedTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = createHmac('sha256', licenceSecret()).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function verifyToken(token: string): SignedTokenPayload | null {
  try {
    const [body, sig] = token.split('.')
    if (!body || !sig) return null
    const expected = createHmac('sha256', licenceSecret()).update(body).digest('base64url')
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SignedTokenPayload
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}
