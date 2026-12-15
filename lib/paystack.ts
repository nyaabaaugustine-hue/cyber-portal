import { createHmac, timingSafeEqual } from 'node:crypto'

const PAYSTACK_API = 'https://api.paystack.co'

function secretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY
  if (!key) throw new Error('PAYSTACK_SECRET_KEY is not set')
  return key
}

export type PaystackTransaction = {
  status: boolean
  message: string
  data?: {
    id: number
    reference: string
    status: string
    amount: number
    currency: string
    customer?: { email?: string }
    metadata?: Record<string, unknown> | string
  }
}

export async function initializeTransaction(input: {
  email: string
  amountMinor: number
  currency: string
  reference: string
  callbackUrl: string
  metadata?: Record<string, unknown>
}): Promise<{ authorizationUrl: string; reference: string }> {
  const res = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secretKey()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: input.email,
      amount: input.amountMinor,
      currency: input.currency,
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: input.metadata ?? {}
    })
  })
  const json = (await res.json()) as {
    status: boolean
    message: string
    data?: { authorization_url?: string; reference?: string }
  }
  if (!res.ok || !json.status || !json.data?.authorization_url) {
    throw new Error(`Paystack checkout failed: ${json.message || res.status}`)
  }
  return { authorizationUrl: json.data.authorization_url, reference: json.data.reference ?? input.reference }
}

export async function verifyTransaction(reference: string): Promise<PaystackTransaction> {
  const res = await fetch(`${PAYSTACK_API}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secretKey()}` }
  })
  const json = (await res.json()) as PaystackTransaction
  if (!res.ok) throw new Error(`Paystack verify failed: ${json.message || res.status}`)
  return json
}

export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  if (!signature) return false
  const expected = createHmac('sha512', secretKey()).update(rawBody).digest('hex')
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}
