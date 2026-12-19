import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { GOOGLE_LOGIN_ENABLED, POLITICA_VERSION } from '../lib/config'

const AuthContext = createContext(null)

const datosAutorizacion = () => ({
  autorizacion_datos_en: new Date().toISOString(),
  politica_version: POLITICA_VERSION,
})

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  const cargarPerfil = async (userId) => {
    if (!userId) {
      setProfile(null)
      return
    }
    const { data } = await supabase
      .from('perfiles')
      .select('id, nombre, telefono, direccion, departamento, ciudad')
      .eq('id', userId)
      .maybeSingle()
    setProfile(data)
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      cargarPerfil(data.session?.user?.id).finally(() => setLoading(false))
    })

    const { data: listener } = supabase.auth.onAuthStateChange((event, nuevaSesion) => {
      setSession(nuevaSesion)
      cargarPerfil(nuevaSesion?.user?.id)
      // Si el usuario entra con Google, completa el nombre del perfil solo si está vacío
      if (GOOGLE_LOGIN_ENABLED && event === 'SIGNED_IN' && nuevaSesion?.user?.app_metadata?.provider === 'google') {
        const u = nuevaSesion.user
        const nombre = u.user_metadata?.full_name ?? u.user_metadata?.name ?? ''
        if (nombre) {
          // El .then() es necesario: sin él supabase-js no envía la petición
          supabase
            .from('perfiles')
            .update({ nombre })
            .eq('id', u.id)
            .or('nombre.is.null,nombre.eq.')
            .then(() => cargarPerfil(u.id))
        }
      }
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  const signUp = async ({ email, password, nombre }) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      // Solo se llega aquí con la casilla de autorización marcada
      options: { data: { nombre, ...datosAutorizacion() } },
    })
    if (error) throw error
    return data
  }

  const signIn = async ({ email, password }) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error

    const { data: perfil } = await supabase
      .from('perfiles')
      .select('suspendido')
      .eq('id', data.user.id)
      .maybeSingle()

    if (perfil?.suspendido) {
      await supabase.auth.signOut()
      const error = new Error(
        'Tu cuenta ha sido suspendida, contáctanos por WhatsApp para más información.'
      )
      error.code = 'cuenta_suspendida'
      throw error
    }
  }

  const signInWithGoogle = async (redirectTo) => {
    if (!GOOGLE_LOGIN_ENABLED) return
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: redirectTo ?? window.location.origin },
    })
    if (error) throw error
  }

  const aceptarPolitica = async () => {
    const { error } = await supabase.auth.updateUser({ data: datosAutorizacion() })
    if (error) throw error
  }

  const signOut = async () => {
    await supabase.auth.signOut()
  }

  const refreshProfile = () => cargarPerfil(session?.user?.id)

  const value = {
    session,
    user: session?.user ?? null,
    profile,
    loading,
    signUp,
    signIn,
    signInWithGoogle,
    aceptarPolitica,
    signOut,
    refreshProfile,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return context
}
