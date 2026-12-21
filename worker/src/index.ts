export interface Env {
  TURNSTILE_SECRET_KEY: string
  CONTACT_EMAIL: string
  CONTACT_PHONE?: string
  /** Origines autorisées séparées par des virgules (ex: https://tunsay.github.io,http://localhost:3000) */
  ALLOWED_ORIGINS?: string
}

interface TurnstileVerifyResponse {
  success: boolean
  'error-codes'?: string[]
  hostname?: string
}

const DEFAULT_ORIGINS = ['https://tunsay.github.io']

function getCorsOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('Origin')
  if (!origin) return null
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
  const list = allowed.length > 0 ? allowed : DEFAULT_ORIGINS
  return list.includes(origin) ? origin : null
}

function corsHeaders(allowedOrigin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin
  }
  return headers
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  allowedOrigin: string | null
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(allowedOrigin),
    },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const allowedOrigin = getCorsOrigin(request, env)

    if (request.method === 'OPTIONS') {
      if (!allowedOrigin) {
        return new Response(null, { status: 403 })
      }
      return new Response(null, {
        status: 204,
        headers: corsHeaders(allowedOrigin),
      })
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405, allowedOrigin)
    }

    if (!allowedOrigin) {
      return jsonResponse({ error: 'Origin not allowed' }, 403, null)
    }

    let token: unknown
    try {
      const data = (await request.json()) as { token?: unknown }
      token = data.token
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400, allowedOrigin)
    }

    if (typeof token !== 'string' || token.trim().length === 0) {
      return jsonResponse({ error: 'Missing Turnstile token' }, 400, allowedOrigin)
    }

    const formData = new FormData()
    formData.append('secret', env.TURNSTILE_SECRET_KEY)
    formData.append('response', token)
    const ip = request.headers.get('CF-Connecting-IP')
    if (ip) formData.append('remoteip', ip)

    let verification: TurnstileVerifyResponse
    try {
      const res = await fetch(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        { method: 'POST', body: formData }
      )
      verification = (await res.json()) as TurnstileVerifyResponse
    } catch {
      return jsonResponse(
        { error: 'Unable to reach Turnstile verification service' },
        502,
        allowedOrigin
      )
    }

    if (!verification.success) {
      return jsonResponse(
        {
          error: 'Turnstile verification failed',
          codes: verification['error-codes'] ?? [],
        },
        403,
        allowedOrigin
      )
    }

    return jsonResponse(
      {
        email: env.CONTACT_EMAIL,
        ...(env.CONTACT_PHONE ? { phone: env.CONTACT_PHONE } : {}),
      },
      200,
      allowedOrigin
    )
  },
}
