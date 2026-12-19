import { useEffect, useState } from 'react'
import { Navigate, Link } from 'react-router-dom'
import { FiChevronDown, FiPackage, FiCopy, FiExternalLink } from 'react-icons/fi'
import { useAuth } from '../context/AuthContext'
import { getMisPedidos } from '../lib/api'
import { formatCOP } from '../lib/format'
import './MisPedidos.css'

// Cambiar a URL directa cuando se confirme el enlace con número de guía
const URL_RASTREO_COORDINADORA = 'https://www.coordinadora.com/'

const STORAGE_KEY_GUIAS_VISTAS = 'matcell_guias_vistas'

function getGuiasVistas() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY_GUIAS_VISTAS) ?? '[]') } catch { return [] }
}
function marcarGuiaVista(pedidoId) {
  const vistas = getGuiasVistas()
  if (!vistas.includes(pedidoId)) {
    localStorage.setItem(STORAGE_KEY_GUIAS_VISTAS, JSON.stringify([...vistas, pedidoId]))
  }
}

const ESTADO_LABELS = {
  confirmado: 'Confirmado',
  preparando: 'Preparando',
  enviado: 'Enviado',
  en_camino: 'En camino',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  devuelto: 'Devuelto',
}

const PAGO_LABELS = {
  pendiente: 'Pago pendiente',
  aprobado: 'Pago aprobado',
  rechazado: 'Pago rechazado',
  pagado: 'Pago aprobado',
  fallido: 'Pago fallido',
  pendiente_contraentrega: 'Pago contra entrega',
}

function BloqueGuia({ pedido }) {
  const [copiado, setCopiado] = useState(false)
  const guia = pedido.numero_guia || pedido.heka_guide_number
  if (!guia) return null

  const transportadora = pedido.transportadora_elegida?.toLowerCase() ?? pedido.proveedor_cotizacion ?? ''
  const esCoordinadora = transportadora.includes('coordinadora')

  const copiar = () => {
    navigator.clipboard.writeText(guia).then(() => {
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    })
  }

  return (
    <div className="pedido-guia-bloque">
      <p className="pedido-guia-titulo">Tu pedido ya tiene número de guía</p>
      <div className="pedido-guia-numero-row">
        <span className="pedido-guia-numero">{guia}</span>
        <button className="pedido-guia-copiar" onClick={copiar} title="Copiar número de guía">
          <FiCopy size={14} />
          {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      {transportadora && (
        <p className="pedido-guia-transportadora">
          Transportadora: <strong style={{ textTransform: 'capitalize' }}>{pedido.transportadora_elegida ?? transportadora}</strong>
        </p>
      )}
      {esCoordinadora && (
        <a
          href={URL_RASTREO_COORDINADORA}
          target="_blank"
          rel="noopener noreferrer"
          className="pedido-guia-seguimiento"
        >
          <FiExternalLink size={14} />
          Hacer seguimiento
          <span className="pedido-guia-nota">· Ingresa tu número de guía en "Rastrea tu envío"</span>
        </a>
      )}
    </div>
  )
}

function PedidoCard({ pedido, onAbrir }) {
  const [abierto, setAbierto] = useState(false)

  const toggleAbierto = () => {
    const nuevoEstado = !abierto
    setAbierto(nuevoEstado)
    if (nuevoEstado) onAbrir(pedido.id)
  }

  return (
    <div className={`pedido-card ${abierto ? 'open' : ''}`}>
      <button className="pedido-card-header" onClick={toggleAbierto}>
        <div className="pedido-card-info">
          <p className="pedido-numero">{pedido.numero_pedido}</p>
          <p className="pedido-fecha">
            {new Date(pedido.creado_en).toLocaleDateString('es-CO', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </div>

        <div className="pedido-card-estados">
          <span className={`pedido-badge estado-${pedido.estado_pedido}`}>
            {ESTADO_LABELS[pedido.estado_pedido] ?? pedido.estado_pedido}
          </span>
          <span className={`pedido-badge pago-${pedido.estado_pago}`}>
            {PAGO_LABELS[pedido.estado_pago] ?? pedido.estado_pago}
          </span>
        </div>

        <p className="pedido-total">{formatCOP(pedido.total)}</p>
        <FiChevronDown className="pedido-chevron" />
      </button>

      <div className="pedido-detalle">
        {(pedido.pedido_items ?? []).map((item) => (
          <div key={item.id} className="pedido-item-row">
            <span>
              {item.cantidad}x {item.nombre_producto}
            </span>
            <span>{formatCOP(item.precio_unitario * item.cantidad)}</span>
          </div>
        ))}
        <div className="pedido-item-row total">
          <span>Envío</span>
          <span>{pedido.costo_envio === 0 ? 'Gratis' : formatCOP(pedido.costo_envio)}</span>
        </div>
        <div className="pedido-item-row total">
          <span>Total</span>
          <span>{formatCOP(pedido.total)}</span>
        </div>
        <BloqueGuia pedido={pedido} />
      </div>
    </div>
  )
}

export default function MisPedidos() {
  const { user, loading } = useAuth()
  const [pedidos, setPedidos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [guiasVistas, setGuiasVistas] = useState(() => getGuiasVistas())

  useEffect(() => {
    if (!user) return
    getMisPedidos(user.id)
      .then(setPedidos)
      .catch(console.error)
      .finally(() => setCargando(false))
  }, [user])

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  const pedidosConGuiaNueva = pedidos.filter((p) => {
    const guia = p.numero_guia || p.heka_guide_number
    return guia && !guiasVistas.includes(p.id)
  })

  const handleAbrirPedido = (pedidoId) => {
    marcarGuiaVista(pedidoId)
    setGuiasVistas(getGuiasVistas())
  }

  return (
    <div className="mis-pedidos-page">
      <h1>Mis pedidos</h1>

      {pedidosConGuiaNueva.length > 0 && (
        <div className="mis-pedidos-banner-guia">
          Tienes {pedidosConGuiaNueva.length === 1
            ? '1 pedido con número de guía listo para rastrear.'
            : `${pedidosConGuiaNueva.length} pedidos con número de guía listos para rastrear.`}
        </div>
      )}

      {cargando && <p className="mis-pedidos-vacio">Cargando tus pedidos...</p>}

      {!cargando && pedidos.length === 0 && (
        <div className="mis-pedidos-vacio">
          <FiPackage size={40} />
          <p>Todavía no tienes pedidos.</p>
          <Link to="/" className="btn btn-primary">
            Ir al catálogo
          </Link>
        </div>
      )}

      <div className="mis-pedidos-lista">
        {pedidos.map((pedido) => (
          <PedidoCard key={pedido.id} pedido={pedido} onAbrir={handleAbrirPedido} />
        ))}
      </div>
    </div>
  )
}
