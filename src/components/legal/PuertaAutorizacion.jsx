import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { GOOGLE_LOGIN_ENABLED } from '../../lib/config'
import AutorizacionDatos from './AutorizacionDatos'
import './PuertaAutorizacion.css'

// Pide la autorización a quien entra con Google, que no pasa por la casilla del registro
export default function PuertaAutorizacion({ children }) {
  const { user } = useAuth()
  const { pathname } = useLocation()

  const usaGoogle =
    user?.app_metadata?.provider === 'google' || user?.app_metadata?.providers?.includes('google')
  // En /politicas no se bloquea, para que se pueda leer antes de aceptar
  const pendiente =
    GOOGLE_LOGIN_ENABLED &&
    usaGoogle &&
    !user.user_metadata?.autorizacion_datos_en &&
    pathname !== '/politicas'

  return (
    <>
      <div style={{ display: 'contents' }} inert={pendiente}>
        {children}
      </div>
      {pendiente && <VentanaAutorizacion />}
    </>
  )
}

function VentanaAutorizacion() {
  const { aceptarPolitica, signOut } = useAuth()
  const [autorizado, setAutorizado] = useState(false)
  const [faltaAutorizar, setFaltaAutorizar] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!autorizado) return setFaltaAutorizar(true)
    setGuardando(true)
    setError(null)
    try {
      await aceptarPolitica()
    } catch {
      setError('No pudimos guardar tu autorización. Intenta de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="puerta-fondo">
      <form
        className="puerta-ventana"
        role="dialog"
        aria-modal="true"
        aria-labelledby="puerta-titulo"
        onSubmit={handleSubmit}
      >
        <h2 id="puerta-titulo">Antes de continuar</h2>
        <p>Para usar tu cuenta necesitamos tu autorización para tratar tus datos personales.</p>

        <AutorizacionDatos checked={autorizado} onChange={setAutorizado} mostrarError={faltaAutorizar} />

        {error && <p className="puerta-error">{error}</p>}

        <button type="submit" className="btn btn-primary" disabled={guardando}>
          {guardando ? 'Guardando...' : 'Continuar'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={signOut} disabled={guardando}>
          Cancelar y cerrar sesión
        </button>
      </form>
    </div>
  )
}
