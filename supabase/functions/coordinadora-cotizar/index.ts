import { getCoordinadoraToken } from '../_shared/coordinadora-token.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  // Variables de entorno
  const HEKA_HOST    = Deno.env.get('HEKA_HOST')!
  const HEKA_API_KEY = Deno.env.get('HEKA_API_KEY')!
  const DANE_ORIGEN  = Deno.env.get('HEKA_CITY_ORIGIN') ?? '47001000'
  const NIT          = Deno.env.get('COORDINADORA_NIT')!
  const DIV          = Deno.env.get('COORDINADORA_DIV') ?? '00'
  const CUENTA       = Deno.env.get('COORDINADORA_CUENTA') ?? '1'
  const PRODUCTO     = Deno.env.get('COORDINADORA_PRODUCTO') ?? '0'

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Body inválido' }, 400)
  }

  const { city_name, city_dane, declared_value, accion, query } = body

  // ── Acción: buscar ciudades (usa Heka temporalmente; reemplazar por tabla local) ──
  if (accion === 'buscar') {
    const q = String(query ?? '').trim()
    if (q.length < 2) return json({ ciudades: [] })

    const res = await fetch(
      `${HEKA_HOST}/api/v1/geolocation/city?label=${encodeURIComponent(q)}`,
      { headers: { 'api-key': HEKA_API_KEY } },
    )
    if (!res.ok) return json({ ciudades: [] })

    const d = await res.json()
    const rows: Record<string, unknown>[] = d.response?.rows ?? []

    const DEPT: Record<string, string> = {
      '05': 'Antioquia',      '08': 'Atlántico',         '11': 'Bogotá D.C.',
      '13': 'Bolívar',        '15': 'Boyacá',            '17': 'Caldas',
      '18': 'Caquetá',        '19': 'Cauca',             '20': 'Cesar',
      '23': 'Córdoba',        '25': 'Cundinamarca',      '27': 'Chocó',
      '41': 'Huila',          '44': 'La Guajira',        '47': 'Magdalena',
      '50': 'Meta',           '52': 'Nariño',            '54': 'Norte de Santander',
      '63': 'Quindío',        '66': 'Risaralda',         '68': 'Santander',
      '70': 'Sucre',          '73': 'Tolima',            '76': 'Valle del Cauca',
      '81': 'Arauca',         '85': 'Casanare',          '86': 'Putumayo',
      '88': 'San Andrés',     '91': 'Amazonas',          '94': 'Guainía',
      '95': 'Guaviare',       '97': 'Vaupés',            '99': 'Vichada',
    }

    const ciudades = rows.slice(0, 10).map((r) => {
      const dane = String(r.dane ?? '')
      const depto = DEPT[dane.slice(0, 2)] ?? ''
      return {
        label: depto ? `${r.label} (${depto})` : String(r.label ?? ''),
        dane,
      }
    })

    return json({ ciudades })
  }

  // ── Acción: cotizar ─────────────────────────────────────────────────────────────
  // Validar entrada
  if (!city_dane && !city_name) {
    return json({ error: 'city_dane o city_name requerido' }, 400)
  }

  let cityDane: string
  if (city_dane) {
    cityDane = String(city_dane).trim()
    if (!/^\d{8}$/.test(cityDane)) {
      return json({ error: 'city_dane debe ser un código DANE de 8 dígitos' }, 400)
    }
  } else {
    // Resolver nombre → DANE vía Heka (temporal)
    const cityRes = await fetch(
      `${HEKA_HOST}/api/v1/geolocation/city?label=${encodeURIComponent(String(city_name))}`,
      { headers: { 'api-key': HEKA_API_KEY } },
    )
    if (!cityRes.ok) return json({ error: 'No se pudo resolver la ciudad' }, 502)
    const cityData = await cityRes.json()
    const rows: Record<string, unknown>[] = cityData.response?.rows ?? []
    if (rows.length === 0) return json({ error: 'Ciudad no encontrada' }, 404)
    cityDane = String(rows[0].dane)
  }

  // Obtener token (interno, no se expone en la respuesta)
  let token: string
  let baseUrl: string
  try {
    ;({ token, baseUrl } = await getCoordinadoraToken())
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return json({ error: 'Error de autenticación con la transportadora' }, 502)
  }

  // Llamar al cotizador de Coordinadora
  const cotRes = await fetch(`${baseUrl}/cotizador/nacional`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify({
      nit: NIT,
      div: DIV,
      cuenta: CUENTA,
      producto: PRODUCTO,
      origen: DANE_ORIGEN,
      destino: cityDane,
      valoracion: Number(declared_value ?? 0),
      nivel_servicio: '',
      codigo_postal_origen: '',
      codigo_postal_destino: '',
      detalle: [{
        ubl: '0',
        alto: '16',
        ancho: '11',
        largo: '22',
        peso: '1',
        unidades: '1',
      }],
    }),
  })

  const cotText = await cotRes.text()

  if (!cotRes.ok) {
    // Devolver error exacto de Coordinadora para depuración en sandbox
    return json({ error: `Coordinadora cotizador ${cotRes.status}`, detalle: cotText }, 502)
  }

  let cotData: Record<string, unknown>
  try {
    cotData = JSON.parse(cotText)
  } catch {
    return json({ error: 'Respuesta inesperada del cotizador', detalle: cotText }, 502)
  }

  const valorEnvio = (cotData?.data as Record<string, unknown>)?.valor_envio
  const diasEntrega = (cotData?.data as Record<string, unknown>)?.dias_entrega

  if (valorEnvio == null) {
    // Sin valor_envio: mostrar respuesta completa para depuración
    return json({ error: 'Coordinadora no devolvió valor_envio', detalle: cotData }, 502)
  }

  // Mismo formato de salida que heka-cotizar
  return json({
    cotizaciones: [{
      transportadora: 'coordinadora',
      precio: Number(valorEnvio),
      tiempo: String(diasEntrega ?? ''),
    }],
  })
})
