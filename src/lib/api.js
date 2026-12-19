import { supabase } from './supabaseClient'
import { POLITICA_VERSION } from './config'

export async function getTiendaConfig() {
  const { data, error } = await supabase
    .from('tienda_config')
    .select(
      'nombre_tienda, whatsapp, instagram_url, facebook_url, tiktok_url, descripcion_footer, mensaje_barra_superior'
    )
    .maybeSingle()

  if (error) throw error
  return data
}

export async function getContraentregaConfig() {
  const { data, error } = await supabase
    .from('tienda_config')
    .select(
      'contraentrega_activa, contraentrega_rango_1_hasta, contraentrega_rango_1_tarifa, contraentrega_rango_2_hasta, contraentrega_rango_2_tarifa, contraentrega_rango_3_hasta, contraentrega_rango_3_tarifa, contraentrega_rango_4_tarifa, proveedor_envio'
    )
    .maybeSingle()

  if (error) throw error
  return data
}

export function calcularRecargoContraentrega(subtotal, config) {
  if (!config?.contraentrega_activa) return 0
  if (subtotal <= config.contraentrega_rango_1_hasta) return Number(config.contraentrega_rango_1_tarifa) || 0
  if (subtotal <= config.contraentrega_rango_2_hasta) return Number(config.contraentrega_rango_2_tarifa) || 0
  if (subtotal <= config.contraentrega_rango_3_hasta) return Number(config.contraentrega_rango_3_tarifa) || 0
  return Number(config.contraentrega_rango_4_tarifa) || 0
}

export async function getCategoriasActivas() {
  const { data, error } = await supabase
    .from('categorias')
    .select('id, nombre, slug, activa, orden')
    .eq('activa', true)
    .order('orden', { ascending: true })

  if (error) throw error
  return data
}

// Si las variantes de un producto tienen precios distintos entre sí, el
// catálogo/home debe mostrar "Desde $[el más bajo]" en vez de un precio fijo.
function conPrecioDesde(producto) {
  const preciosEfectivos = (producto.producto_variantes ?? []).map(
    (v) => v.precio ?? producto.precio
  )
  const distintos = new Set(preciosEfectivos)

  return {
    ...producto,
    precioDesde: distintos.size > 1 ? Math.min(...preciosEfectivos) : null,
  }
}

export async function getProductosDestacados(limit = 8) {
  const { data, error } = await supabase
    .from('productos')
    .select(
      `id, nombre, precio, precio_anterior, en_oferta, estado, activo, destacado,
       producto_fotos ( url, orden ),
       producto_variantes ( precio )`
    )
    .eq('activo', true)
    .eq('destacado', true)
    .order('creado_en', { ascending: false })
    .limit(limit)

  if (error) throw error

  return (data ?? []).map((producto) => ({
    ...conPrecioDesde(producto),
    foto_portada:
      [...(producto.producto_fotos ?? [])].sort((a, b) => a.orden - b.orden)[0]
        ?.url ?? null,
  }))
}

export async function getCategoriaBySlug(slug) {
  const { data, error } = await supabase
    .from('categorias')
    .select('id, nombre, slug')
    .eq('slug', slug)
    .eq('activa', true)
    .maybeSingle()

  if (error) throw error
  return data
}

export async function getSubcategorias(categoriaId) {
  if (!categoriaId) return []

  const { data, error } = await supabase
    .from('subcategorias')
    .select('id, nombre, slug')
    .eq('categoria_id', categoriaId)
    .order('nombre', { ascending: true })

  if (error) throw error
  return data
}

export async function getProductosCatalogo({
  categoriaSlug,
  categoriaId,
  subcategoriaId,
  estado,
  precioMin,
  precioMax,
  orden,
} = {}) {
  let query = supabase
    .from('productos')
    .select(
      `id, nombre, precio, precio_anterior, en_oferta, estado, stock,
       categoria_id, subcategoria_id, destacado, creado_en,
       producto_fotos ( url, orden ),
       producto_variantes ( precio, modelo_compatible, stock )`
    )
    .eq('activo', true)

  if (categoriaSlug === 'ofertas') {
    query = query.eq('en_oferta', true)
  } else if (categoriaId) {
    query = query.eq('categoria_id', categoriaId)
  }

  if (subcategoriaId) query = query.eq('subcategoria_id', subcategoriaId)
  if (estado) query = query.eq('estado', estado)
  if (precioMin != null) query = query.gte('precio', precioMin)
  if (precioMax != null) query = query.lte('precio', precioMax)

  if (orden === 'precio_asc') {
    query = query.order('precio', { ascending: true })
  } else if (orden === 'precio_desc') {
    query = query.order('precio', { ascending: false })
  } else {
    query = query
      .order('destacado', { ascending: false })
      .order('creado_en', { ascending: false })
  }

  const { data, error } = await query
  if (error) throw error

  return (data ?? []).map((producto) => ({
    ...conPrecioDesde(producto),
    foto_portada:
      [...(producto.producto_fotos ?? [])].sort((a, b) => a.orden - b.orden)[0]
        ?.url ?? null,
  }))
}

const CAMPOS_CATALOGO = `id, nombre, precio, precio_anterior, en_oferta, estado, stock,
       categoria_id, subcategoria_id, destacado, creado_en,
       producto_fotos ( url, orden ),
       producto_variantes ( precio, modelo_compatible, stock )`

const mapProducto = (p) => ({
  ...conPrecioDesde(p),
  foto_portada: [...(p.producto_fotos ?? [])].sort((a, b) => a.orden - b.orden)[0]?.url ?? null,
  producto_variantes: p.producto_variantes ?? [],
})

export async function buscarProductos(q) {
  if (!q || q.trim().length < 2) return []
  const termino = q.trim()

  // IDs de productos con variante compatible que tiene stock
  const { data: variantesMatch } = await supabase
    .from('producto_variantes')
    .select('producto_id')
    .ilike('modelo_compatible', `%${termino}%`)
    .gt('stock', 0)

  const idsPorCompat = [...new Set((variantesMatch ?? []).map((v) => v.producto_id))]

  const [{ data: porNombre }, { data: porCompat }] = await Promise.all([
    supabase.from('productos').select(CAMPOS_CATALOGO).eq('activo', true).ilike('nombre', `%${termino}%`),
    idsPorCompat.length > 0
      ? supabase.from('productos').select(CAMPOS_CATALOGO).eq('activo', true).in('id', idsPorCompat)
      : Promise.resolve({ data: [] }),
  ])

  const vistos = new Set()
  return [...(porNombre ?? []), ...(porCompat ?? [])]
    .filter((p) => { if (vistos.has(p.id)) return false; vistos.add(p.id); return true })
    .map(mapProducto)
}

export async function getProductoById(id) {
  const { data, error } = await supabase
    .from('productos')
    .select(
      `id, nombre, descripcion, precio, precio_anterior, en_oferta, estado,
       stock, incluye_regalo, caracteristicas,
       almacenamiento, pantalla, procesador, camara, material,
       categoria_id, subcategoria_id,
       categorias ( nombre, slug ),
       subcategorias ( nombre ),
       producto_fotos ( url, orden, color ),
       producto_variantes ( id, color, color_hex, stock, modelo_compatible, almacenamiento, precio )`
    )
    .eq('activo', true)
    .eq('id', id)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  return {
    ...data,
    fotos: [...(data.producto_fotos ?? [])].sort((a, b) => a.orden - b.orden),
  }
}

export async function getResenasProducto(productoId) {
  const { data, error } = await supabase
    .from('resenas')
    .select('id, nombre_cliente, ciudad, calificacion, comentario, foto_url, creado_en, producto_id')
    .eq('estado', 'aprobada')
    .order('creado_en', { ascending: false })

  if (error) throw error

  const todas = data ?? []
  const especificas = todas.filter((r) => r.producto_id === productoId)
  const otras = todas.filter((r) => r.producto_id !== productoId)

  return {
    resenas: [...especificas, ...otras],
    esEspecifica: especificas.length > 0,
  }
}

export async function getProductosActivos() {
  const { data, error } = await supabase
    .from('productos')
    .select('id, nombre')
    .eq('activo', true)
    .order('nombre', { ascending: true })

  if (error) throw error
  return data ?? []
}

export async function getAccesoriosSugeridos(excludeIds, limit = 4) {
  const idsAExcluir = Array.isArray(excludeIds) ? excludeIds : [excludeIds].filter(Boolean)

  const categoriaAccesorios = await getCategoriaBySlug('accesorios')
  if (!categoriaAccesorios) return []

  const query = supabase
    .from('productos')
    .select(
      `id, nombre, precio, precio_anterior, en_oferta, estado, stock,
       producto_fotos ( url, orden ),
       producto_variantes ( precio )`
    )
    .eq('activo', true)
    .eq('categoria_id', categoriaAccesorios.id)
    .limit(limit + idsAExcluir.length)

  const { data, error } = await query
  if (error) throw error

  return (data ?? [])
    .filter((producto) => !idsAExcluir.includes(producto.id))
    .slice(0, limit)
    .map((producto) => ({
      ...conPrecioDesde(producto),
      foto_portada:
        [...(producto.producto_fotos ?? [])].sort((a, b) => a.orden - b.orden)[0]
          ?.url ?? null,
    }))
}

export async function getCategoriaBundle(categoriaId) {
  const { data, error } = await supabase
    .from('categorias')
    .select('id, nombre, bundle_descuento_x2, bundle_descuento_x3')
    .eq('id', categoriaId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function getCategoriasBundleParaCarrito(categoriaIds) {
  if (!categoriaIds.length) return {}
  const { data, error } = await supabase
    .from('categorias')
    .select('id, nombre, bundle_descuento_x2, bundle_descuento_x3')
    .in('id', categoriaIds)
  if (error) throw error
  const mapa = {}
  for (const c of data ?? []) mapa[c.id] = c
  return mapa
}

export async function getSubcategoriaBundle(subcategoriaId) {
  if (!subcategoriaId) return null
  const { data, error } = await supabase
    .from('subcategorias')
    .select('id, nombre, bundle_descuento_x2, bundle_descuento_x3')
    .eq('id', subcategoriaId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function getSubcategoriasBundleParaCarrito(subcategoriaIds) {
  if (!subcategoriaIds.length) return {}
  const { data, error } = await supabase
    .from('subcategorias')
    .select('id, nombre, bundle_descuento_x2, bundle_descuento_x3')
    .in('id', subcategoriaIds)
  if (error) throw error
  const mapa = {}
  for (const s of data ?? []) mapa[s.id] = s
  return mapa
}

export async function getBundleProducto(productoId) {
  const { data, error } = await supabase
    .from('bundles')
    .select(
      'bundle_2_activo, bundle_2_tipo, bundle_2_descuento, bundle_3_activo, bundle_3_tipo, bundle_3_descuento'
    )
    .eq('producto_id', productoId)
    .eq('activo', true)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function getBundlesParaCarrito(productoIds) {
  if (!productoIds.length) return {}
  const { data, error } = await supabase
    .from('bundles')
    .select(
      'producto_id, bundle_2_activo, bundle_2_tipo, bundle_2_descuento, bundle_3_activo, bundle_3_tipo, bundle_3_descuento'
    )
    .in('producto_id', productoIds)
    .eq('activo', true)
  if (error) throw error
  const mapa = {}
  for (const b of data ?? []) mapa[b.producto_id] = b
  return mapa
}

export async function getEnvioNacional() {
  const { data, error } = await supabase
    .from('config_envios')
    .select('zona, gratis_desde_monto, dias_min, dias_max, costo')
    .eq('zona', 'nacional')
    .maybeSingle()

  if (error) throw error
  return data
}

export async function getRecogidaLocal() {
  const { data, error } = await supabase
    .from('config_envios')
    .select('zona, gratis_desde_monto, dias_min, dias_max, costo')
    .eq('zona', 'recogida_local')
    .maybeSingle()

  if (error) throw error
  return data
}

export async function getInstagramPosts(limit = 8) {
  const { data, error } = await supabase
    .from('instagram_posts')
    .select('id, ig_media_id, caption, media_type, media_url, thumbnail_url, permalink, orden')
    .order('orden', { ascending: true })
    .limit(limit)

  if (error) throw error
  return data
}

export async function getResenasAprobadas(limit = 20) {
  const { data, error } = await supabase
    .from('resenas')
    .select('id, nombre_cliente, ciudad, calificacion, comentario, foto_url, creado_en')
    .eq('estado', 'aprobada')
    .order('creado_en', { ascending: false })
    .limit(limit)

  if (error) throw error
  return data
}

export async function crearResena({ productoId, nombre, ciudad, calificacion, comentario, fotoUrl }) {
  const { error } = await supabase.from('resenas').insert({
    producto_id: productoId ?? null,
    nombre_cliente: nombre,
    ciudad: ciudad || null,
    calificacion,
    comentario,
    foto_url: fotoUrl ?? null,
    estado: 'pendiente',
    aprobada: false,
  })

  if (error) throw error
}

function generarNumeroPedido() {
  const numero = Math.floor(10000 + Math.random() * 90000)
  return `MC-${numero}`
}

export async function crearPedido({
  datosCliente,
  envio,
  items,
  subtotal,
  costoEnvio,
  transportadoraElegida,
  ciudadDane,
  usuarioId,
  metodoPago = 'wompi',
  recargoContraentrega = 0,
  estadoPago = 'pendiente',
  proveedorCotizacion = 'heka',
  autorizacionDatosEn,
}) {
  if (!autorizacionDatosEn) throw new Error('Falta la autorización de datos personales')

  // Verificar stock de variantes antes de crear el pedido
  const varianteIds = [...new Set(items.map((i) => i.varianteId).filter(Boolean))]
  if (varianteIds.length > 0) {
    const { data: variantes } = await supabase
      .from('producto_variantes')
      .select('id, color, modelo_compatible, stock')
      .in('id', varianteIds)

    if (variantes) {
      for (const item of items) {
        if (!item.varianteId) continue
        const v = variantes.find((vv) => vv.id === item.varianteId)
        if (!v) continue
        const stockV = v.stock ?? Infinity
        if (item.cantidad > stockV) {
          const nombre = [v.modelo_compatible, v.color].filter(Boolean).join(' ')
          const err = new Error(
            `Stock insuficiente para ${nombre || 'una variante'}. Solo ${stockV === 1 ? 'queda 1 unidad' : `quedan ${stockV} unidades`} disponibles.`
          )
          err.stockInsuficiente = true
          throw err
        }
      }
    }
  }

  // El rol público solo tiene permiso de INSERT (nunca SELECT) sobre pedidos,
  // así que no podemos usar .select() después del insert para recuperar el id
  // generado por la base — lo generamos aquí mismo y lo insertamos explícito.
  const pedidoId = crypto.randomUUID()
  const numero_pedido = generarNumeroPedido()
  const total = subtotal + costoEnvio + recargoContraentrega

  const { error: errorPedido } = await supabase.from('pedidos').insert({
    id: pedidoId,
    usuario_id: usuarioId ?? null,
    numero_pedido,
    cliente_nombre: datosCliente.nombre,
    cliente_telefono: datosCliente.telefono,
    cliente_email: datosCliente.email || null,
    direccion: datosCliente.direccion,
    departamento: datosCliente.departamento,
    ciudad: datosCliente.ciudad,
    ciudad_dane: ciudadDane ?? null,
    metodo_envio: envio.metodo,
    costo_envio: costoEnvio,
    transportadora_elegida: transportadoraElegida ?? null,
    proveedor_cotizacion: proveedorCotizacion,
    subtotal,
    total,
    metodo_pago: metodoPago,
    recargo_contraentrega: recargoContraentrega,
    estado_pedido: 'confirmado',
    estado_pago: estadoPago,
    // La base reemplaza esta fecha por la hora del servidor
    autorizacion_datos_en: autorizacionDatosEn,
    politica_version: POLITICA_VERSION,
  })

  if (errorPedido) throw errorPedido

  const filasItems = items.map((item) => ({
    pedido_id: pedidoId,
    producto_id: item.productoId,
    variante_id: item.varianteId ?? null,
    nombre_producto: item.color ? `${item.nombre} (${item.color})` : item.nombre,
    cantidad: item.cantidad,
    precio_unitario: item.precio,
    es_bundle: item.esBundle ?? false,
    bundle_descripcion: item.bundleDescripcion ?? null,
  }))

  const { error: errorItems } = await supabase.from('pedido_items').insert(filasItems)
  if (errorItems) throw errorItems

  return { id: pedidoId, numero_pedido, total, subtotal, costoEnvio }
}

export async function getMisPedidos(usuarioId) {
  const { data, error } = await supabase
    .from('pedidos')
    .select(
      `id, numero_pedido, total, subtotal, costo_envio, metodo_envio,
       estado_pedido, estado_pago, creado_en,
       numero_guia, heka_guide_number, transportadora_elegida, proveedor_cotizacion,
       pedido_items ( id, nombre_producto, cantidad, precio_unitario )`
    )
    .eq('usuario_id', usuarioId)
    .order('creado_en', { ascending: false })

  if (error) throw error
  return data
}

export async function getConfirmacionPedido(numeroPedido) {
  const { data, error } = await supabase.rpc('obtener_confirmacion_pedido', {
    p_numero_pedido: numeroPedido,
  })

  if (error) throw error
  return data?.[0] ?? null
}

export async function getWishlistIds(usuarioId) {
  const { data, error } = await supabase
    .from('lista_deseos')
    .select('producto_id')
    .eq('usuario_id', usuarioId)

  if (error) throw error
  return (data ?? []).map((row) => row.producto_id)
}

export async function getWishlistProductos(usuarioId) {
  const { data, error } = await supabase
    .from('lista_deseos')
    .select(
      `producto_id,
       productos ( id, nombre, precio, precio_anterior, en_oferta, estado, stock, activo,
         producto_fotos ( url, orden ), producto_variantes ( precio ) )`
    )
    .eq('usuario_id', usuarioId)
    .order('creado_en', { ascending: false })

  if (error) throw error

  return (data ?? [])
    .map((row) => row.productos)
    .filter((producto) => producto?.activo)
    .map((producto) => ({
      ...conPrecioDesde(producto),
      foto_portada:
        [...(producto.producto_fotos ?? [])].sort((a, b) => a.orden - b.orden)[0]
          ?.url ?? null,
    }))
}

export async function agregarAWishlist(usuarioId, productoId) {
  const { error } = await supabase
    .from('lista_deseos')
    .insert({ usuario_id: usuarioId, producto_id: productoId })

  if (error) throw error
}

export async function quitarDeWishlist(usuarioId, productoId) {
  const { error } = await supabase
    .from('lista_deseos')
    .delete()
    .eq('usuario_id', usuarioId)
    .eq('producto_id', productoId)

  if (error) throw error
}
