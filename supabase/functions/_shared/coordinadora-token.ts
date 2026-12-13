import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

function getConfig() {
  const env = Deno.env.get('COORDINADORA_ENV') ?? 'sandbox'
  const isSandbox = env !== 'prod'
  const clientId = isSandbox
    ? Deno.env.get('COORDINADORA_CLIENT_ID_SANDBOX')!
    : Deno.env.get('COORDINADORA_CLIENT_ID_PROD')!
  const clientSecret = isSandbox
    ? Deno.env.get('COORDINADORA_CLIENT_SECRET_SANDBOX')!
    : Deno.env.get('COORDINADORA_CLIENT_SECRET_PROD')!
  const authUrl = isSandbox
    ? 'https://api-test.coordinadora.tech/oauth/token'
    : 'https://api.coordinadora.tech/oauth/token'
  const baseUrl = isSandbox
    ? 'https://api-test.coordinadora.tech'
    : 'https://api.coordinadora.tech'
  const cacheId = isSandbox ? 1 : 2   // fila distinta por ambiente
  return { clientId, clientSecret, authUrl, baseUrl, cacheId }
}

/** Devuelve un JWT válido (desde caché o renovado). Solo para uso interno de otras Edge Functions. */
export async function getCoordinadoraToken(): Promise<{ token: string; baseUrl: string }> {
  const { clientId, clientSecret, authUrl, baseUrl, cacheId } = getConfig()

  // Verificar caché (renueva si quedan menos de 5 min)
  const { data: cached } = await sb
    .from('coordinadora_token')
    .select('token, expires_at')
    .eq('id', cacheId)
    .maybeSingle()

  if (cached && new Date(cached.expires_at) > new Date(Date.now() + 5 * 60_000)) {
    return { token: cached.token, baseUrl }
  }

  // Obtener token nuevo
  const credentials = btoa(`${clientId}:${clientSecret}`)
  const res = await fetch(authUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`Coordinadora auth ${res.status}: ${errText}`)
  }

  const data = await res.json()
  const token: string = data.access_token
  if (!token) throw new Error(`Coordinadora no devolvió access_token`)

  const expiresIn: number = data.expires_in ?? 3600
  const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString()

  await sb.from('coordinadora_token').upsert({ id: cacheId, token, expires_at: expiresAt })
  return { token, baseUrl }
}
