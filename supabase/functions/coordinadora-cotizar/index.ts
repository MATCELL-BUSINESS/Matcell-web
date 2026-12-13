import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getCoordinadoraToken } from '../_shared/coordinadora-token.ts'

const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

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

  // ── Acción: buscar ciudades (tabla local ciudades_colombia) ──────────────────────
  if (accion === 'buscar') {
    const q = String(query ?? '').trim()
    if (q.length < 2) return json({ ciudades: [] })

    // Normalizar término: sin tildes, minúsculas
    const termino = q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

    // Coincidencias al inicio del nombre_busqueda primero, luego internas, máx 10
    const { data: exact } = await sb
      .from('ciudades_colombia')
      .select('codigo_dane, nombre, departamento')
      .like('nombre_busqueda', `${termino}%`)
      .limit(10)

    const exactCodes = new Set((exact ?? []).map((r: Record<string, string>) => r.codigo_dane))
    let resto: { codigo_dane: string; nombre: string; departamento: string }[] = []

    if ((exact ?? []).length < 10) {
      const { data: contains } = await sb
        .from('ciudades_colombia')
        .select('codigo_dane, nombre, departamento')
        .like('nombre_busqueda', `%${termino}%`)
        .limit(20)
      resto = (contains ?? []).filter((r: Record<string, string>) => !exactCodes.has(r.codigo_dane))
    }

    const combined = [...(exact ?? []), ...resto].slice(0, 10)
    const ciudades = combined.map((r) => ({
      label: `${r.nombre} (${r.departamento})`,
      dane: r.codigo_dane,
    }))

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
    // Resolver nombre → DANE vía tabla local
    const termino = String(city_name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    const { data: found } = await sb
      .from('ciudades_colombia')
      .select('codigo_dane')
      .like('nombre_busqueda', `${termino}%`)
      .limit(1)
    if (!found || found.length === 0) return json({ error: 'Ciudad no encontrada' }, 404)
    cityDane = String((found[0] as Record<string, string>).codigo_dane)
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
