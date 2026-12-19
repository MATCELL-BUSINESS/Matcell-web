import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import AutorizacionDatos from '../components/legal/AutorizacionDatos'
import { GOOGLE_LOGIN_ENABLED } from '../lib/config'
import './AuthForm.css'

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.2l6.8-6.8C35.8 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.9 6.1C12.3 13.3 17.7 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17z"/>
      <path fill="#FBBC05" d="M10.5 28.6A14.6 14.6 0 0 1 9.5 24c0-1.6.3-3.2.8-4.6l-7.9-6.1A23.9 23.9 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.9-6.1z"/>
      <path fill="#34A853" d="M24 48c6.2 0 11.4-2 15.2-5.5l-7.5-5.8c-2 1.4-4.6 2.3-7.7 2.3-6.3 0-11.7-3.8-13.5-9.4l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/>
    </svg>
  )
}

export default function Registro() {
  const { signUp, signInWithGoogle } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const [registroExitoso, setRegistroExitoso] = useState(false)
  const [autorizado, setAutorizado] = useState(false)
  const [faltaAutorizar, setFaltaAutorizar] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!autorizado) return setFaltaAutorizar(true)
    setError(null)
    setEnviando(true)
    try {
      const data = await signUp({ email, password, nombre })
      if (data?.session) {
        const destino = location.state?.from ?? '/'
        navigate(destino, { replace: true })
      } else {
        setRegistroExitoso(true)
      }
    } catch (err) {
      if (err.message?.includes('already registered')) {
        setError('Ya existe una cuenta con ese correo. Intenta iniciar sesión.')
      } else if (err.message?.includes('Password')) {
        setError('La contraseña debe tener al menos 6 caracteres.')
      } else if (err.code === 'over_email_send_rate_limit') {
        setError('Se enviaron demasiados correos en poco tiempo. Espera unos minutos e intenta de nuevo.')
      } else if (err.code === 'unexpected_failure' || err.message?.includes('confirmation email')) {
        setError('Hubo un problema al crear tu cuenta. Intenta más tarde o contáctanos por WhatsApp.')
      } else {
        setError('No pudimos crear tu cuenta. Intenta de nuevo.')
      }
    } finally {
      setEnviando(false)
    }
  }

  if (registroExitoso) {
    return (
      <div className="auth-page">
        <div className="auth-form">
          <h1>¡Revisa tu correo!</h1>
          <p className="auth-subtext">
            Te enviamos un enlace de confirmación a <strong>{email}</strong>.
            Confírmalo para activar tu cuenta y poder iniciar sesión.
          </p>
          <Link to="/" className="btn btn-primary">
            Volver al inicio
          </Link>
        </div>
      </div>
    )
  }

  const handleGoogle = () => {
    const destino = location.state?.from ?? '/'
    const redirectTo = `${window.location.origin}${destino === '/' ? '' : destino}`
    signInWithGoogle(redirectTo).catch(() => {})
  }

  return (
    <div className="auth-page">
      <form className="auth-form" onSubmit={handleSubmit}>
        <h1>Crear cuenta</h1>
        <p className="auth-subtext">
          Crear una cuenta es opcional — podrás guardar tus pedidos y tu
          lista de deseos, pero siempre puedes comprar como invitado.
        </p>

        {GOOGLE_LOGIN_ENABLED && (
          <>
            <button type="button" className="btn-google" onClick={handleGoogle}>
              <GoogleIcon />
              Continuar con Google
            </button>

            <div className="auth-divider"><span>o</span></div>
          </>
        )}

        <label>
          Nombre completo
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} required />
        </label>
        <label>
          Correo electrónico
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />
        </label>

        <AutorizacionDatos checked={autorizado} onChange={setAutorizado} mostrarError={faltaAutorizar} />

        {error && <p className="auth-error">{error}</p>}

        <button type="submit" className="btn btn-primary" disabled={enviando}>
          {enviando ? 'Creando cuenta...' : 'Crear cuenta'}
        </button>

        <p className="auth-switch">
          ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
        </p>
      </form>
    </div>
  )
}
