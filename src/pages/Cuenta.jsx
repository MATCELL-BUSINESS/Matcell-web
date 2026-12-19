import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import './Cuenta.css'

export default function Cuenta() {
  const { user, profile, loading, refreshProfile } = useAuth()

  const [form, setForm] = useState({
    nombre: '',
    telefono: '',
    direccion: '',
    departamento: '',
    ciudad: '',
  })
  const [guardando, setGuardando] = useState(false)
  const [guardado, setGuardado] = useState(false)
  const [errorGuardado, setErrorGuardado] = useState(null)

  useEffect(() => {
    if (!user) return
    const meta = user.user_metadata ?? {}
    setForm({
      nombre: profile?.nombre || meta.nombre || meta.full_name || meta.name || '',
      telefono: profile?.telefono ?? '',
      direccion: profile?.direccion ?? '',
      departamento: profile?.departamento ?? '',
      ciudad: profile?.ciudad ?? '',
    })
  }, [profile, user])

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  const setCampo = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setGuardando(true)
    setGuardado(false)
    setErrorGuardado(null)
    let { data, error } = await supabase.from('perfiles').update(form).eq('id', user.id).select('id')
    // Si el usuario todavía no tiene perfil, se crea
    if (!error && data.length === 0) {
      ;({ error } = await supabase.from('perfiles').insert({ id: user.id, email: user.email, ...form }))
    }
    await refreshProfile()
    setGuardando(false)
    if (error) {
      setErrorGuardado('No se pudo guardar. Intenta de nuevo o contáctanos por WhatsApp.')
    } else {
      setGuardado(true)
    }
  }

  return (
    <div className="cuenta-page">
      <h1>Mi cuenta</h1>

      <form className="cuenta-form" onSubmit={handleSubmit}>
        <label>
          Correo electrónico
          <input type="email" value={user.email ?? ''} disabled />
        </label>
        <label>
          Nombre completo
          <input value={form.nombre} onChange={setCampo('nombre')} />
        </label>
        <label>
          Teléfono
          <input value={form.telefono} onChange={setCampo('telefono')} />
        </label>
        <label>
          Dirección
          <input value={form.direccion} onChange={setCampo('direccion')} />
        </label>
        <div className="cuenta-form-row">
          <label>
            Departamento
            <input value={form.departamento} onChange={setCampo('departamento')} />
          </label>
          <label>
            Ciudad
            <input value={form.ciudad} onChange={setCampo('ciudad')} />
          </label>
        </div>

        {guardado && <p className="cuenta-guardado">Cambios guardados.</p>}
        {errorGuardado && <p className="cuenta-error">{errorGuardado}</p>}

        <button type="submit" className="btn btn-primary" disabled={guardando}>
          {guardando ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </form>
    </div>
  )
}
