import { useState, useEffect, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import './Hero.css'

const BANNERS_FALLBACK = [
  {
    desktop: 'https://qdclzxubnanrbyutcngc.supabase.co/storage/v1/object/public/assets/hero-desktop.jpg.jpeg',
    mobile: 'https://qdclzxubnanrbyutcngc.supabase.co/storage/v1/object/public/assets/hero-mobile.jpg.jpeg',
    boton: 'Ver iPhones →',
    href: '/catalogo/iphone',
    alt: 'iPhone certificado — Mitad de precio, misma experiencia',
  },
  {
    desktop: 'https://qdclzxubnanrbyutcngc.supabase.co/storage/v1/object/public/assets/hero%20accesorios%20pc.png',
    mobile: 'https://qdclzxubnanrbyutcngc.supabase.co/storage/v1/object/public/assets/hero%20accesorios%20movil.png',
    boton: 'Ver accesorios →',
    href: '/catalogo/accesorios',
    alt: 'Accesorios para iPhone — Forros, cables y más',
  },
]

const HEX_RE = /^#[0-9A-Fa-f]{6}$/

function validarColor(valor, defecto) {
  return HEX_RE.test(valor ?? '') ? valor : defecto
}

function normalizar(row) {
  return {
    desktop: row.imagen_desktop_url,
    mobile: row.imagen_mobile_url ?? row.imagen_desktop_url,
    alt: row.texto_alternativo ?? '',
    href: row.enlace ?? null,
    boton: row.texto_boton ?? null,
    // posición desktop
    xd: row.boton_x_desktop ?? 4,
    yd: row.boton_y_desktop ?? 85,
    // posición mobile
    xm: row.boton_x_mobile ?? 50,
    ym: row.boton_y_mobile ?? 90,
    tamano: row.boton_tamano ?? 'mediano',
    colorFondo: validarColor(row.boton_color_fondo, '#FF2D00'),
    colorTexto: validarColor(row.boton_color_texto, '#FFFFFF'),
    desdeBD: true,
  }
}

const TAMANOS = {
  pequeno:  { fs: 13, fsMobile: 11, py: 8,  px: 16, pyM: 7,  pxM: 14 },
  mediano:  { fs: 16, fsMobile: 14, py: 14, px: 32, pyM: 12, pxM: 24 },
  grande:   { fs: 20, fsMobile: 18, py: 14, px: 30, pyM: 12, pxM: 22 },
}

function estiloBoton(banner, esMobile) {
  const t = TAMANOS[banner.tamano] ?? TAMANOS.mediano
  const py = esMobile ? t.pyM : t.py
  const px = esMobile ? t.pxM : t.px
  return {
    fontSize:  esMobile ? t.fsMobile : t.fs,
    padding:   `${py}px ${px}px`,
    background: banner.colorFondo,
    color:      banner.colorTexto,
  }
}

function estiloPosicion(banner, esMobile) {
  const x = esMobile ? (banner.xm ?? 50) : (banner.xd ?? 4)
  const y = esMobile ? (banner.ym ?? 90) : (banner.yd ?? 85)
  return {
    position: 'absolute',
    left:      `${x}%`,
    top:       `${y}%`,
    transform: `translate(-${x}%, -${y}%)`,
    zIndex:    20,
  }
}

const INTERVALO = 5000
const UMBRAL_SWIPE = 40

export default function Hero() {
  const [banners, setBanners] = useState(BANNERS_FALLBACK)
  const [activo, setActivo] = useState(0)
  const [esMobile, setEsMobile] = useState(() => window.matchMedia('(max-width: 767px)').matches)
  const timerRef = useRef(null)
  const touchStartX = useRef(null)
  const trackRef = useRef(null)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const handler = (e) => setEsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  useEffect(() => {
    supabase
      .from('banners')
      .select(`imagen_desktop_url, imagen_mobile_url, texto_alternativo, enlace, texto_boton, orden,
               boton_x_desktop, boton_y_desktop, boton_x_mobile, boton_y_mobile,
               boton_tamano, boton_color_fondo, boton_color_texto`)
      .eq('activo', true)
      .order('orden', { ascending: true })
      .then(({ data, error }) => {
        if (!error && data && data.length > 0) {
          setBanners(data.map(normalizar))
        }
      })
  }, [])

  const siguiente = useCallback(() => {
    setBanners((bs) => {
      // banners puede cambiar; capturamos la longitud actual
      return bs
    })
    setActivo((prev) => (prev + 1) % banners.length)
  }, [banners.length])

  const resetTimer = useCallback(() => {
    clearInterval(timerRef.current)
    timerRef.current = setInterval(siguiente, INTERVALO)
  }, [siguiente])

  useEffect(() => {
    if (banners.length <= 1) return
    timerRef.current = setInterval(siguiente, INTERVALO)
    return () => clearInterval(timerRef.current)
  }, [siguiente, banners.length])

  const handleDotClick = (idx) => {
    setActivo(idx)
    resetTimer()
  }

  // Restablece el track al offset exacto del slide activo (evita deriva tras swipe)
  const fijarOffset = useCallback((idx) => {
    if (!trackRef.current) return
    trackRef.current.style.transition = 'none'
    trackRef.current.style.transform = `translate3d(-${idx * 100}%, 0, 0)`
    // Fuerza reflow antes de re-activar la transición
    // eslint-disable-next-line no-unused-expressions
    trackRef.current.offsetWidth
    trackRef.current.style.transition = ''
  }, [])

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX
  }

  const handleTouchEnd = useCallback((e) => {
    if (touchStartX.current === null) return
    const diff = touchStartX.current - e.changedTouches[0].clientX
    if (Math.abs(diff) > UMBRAL_SWIPE) {
      setActivo((prev) => {
        const next = diff > 0
          ? (prev + 1) % banners.length
          : (prev - 1 + banners.length) % banners.length
        // Restablece inmediatamente al nuevo offset para evitar que quede a medio camino
        setTimeout(() => fijarOffset(next), 510) // tras finalizar la transición CSS (500ms)
        return next
      })
      resetTimer()
    } else {
      // Swipe corto: vuelve al slide actual sin animación residual
      fijarOffset(activo)
    }
    touchStartX.current = null
  }, [banners.length, activo, resetTimer, fijarOffset])

  const soloUno = banners.length === 1

  return (
    <section
      className="hero"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        ref={trackRef}
        className="hero-track"
        style={{ transform: `translate3d(-${activo * 100}%, 0, 0)` }}
      >
        {banners.map((banner, i) => (
          <div key={i} className="hero-slide">
            <picture>
              <source media="(max-width: 767px)" srcSet={banner.mobile} />
              <img src={banner.desktop} alt={banner.alt} className="hero-img" />
            </picture>
            {banner.href && banner.boton && (
              banner.desdeBD ? (
                <Link
                  to={banner.href}
                  className="hero-cta-btn hero-cta-btn--posicionado"
                  style={{ ...estiloPosicion(banner, esMobile), ...estiloBoton(banner, esMobile) }}
                >
                  {banner.boton}
                </Link>
              ) : (
                <div className="hero-overlay">
                  <Link to={banner.href} className="hero-cta-btn">
                    {banner.boton}
                  </Link>
                </div>
              )
            )}
          </div>
        ))}
      </div>

      {!soloUno && (
        <div className="hero-dots">
          {banners.map((_, i) => (
            <button
              key={i}
              className={`hero-dot ${i === activo ? 'active' : ''}`}
              onClick={() => handleDotClick(i)}
              aria-label={`Banner ${i + 1}`}
            />
          ))}
        </div>
      )}
    </section>
  )
}
