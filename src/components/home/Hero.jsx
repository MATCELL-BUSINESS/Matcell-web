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

function normalizar(row) {
  return {
    desktop: row.imagen_desktop_url,
    mobile: row.imagen_mobile_url ?? row.imagen_desktop_url,
    alt: row.texto_alternativo ?? '',
    href: row.enlace ?? null,
    boton: row.texto_boton ?? null,
  }
}

const INTERVALO = 5000

export default function Hero() {
  const [banners, setBanners] = useState(BANNERS_FALLBACK)
  const [activo, setActivo] = useState(0)
  const timerRef = useRef(null)
  const touchStartX = useRef(null)

  useEffect(() => {
    supabase
      .from('banners')
      .select('imagen_desktop_url, imagen_mobile_url, texto_alternativo, enlace, texto_boton, orden')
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

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX
  }

  const handleTouchEnd = (e) => {
    if (touchStartX.current === null) return
    const diff = touchStartX.current - e.changedTouches[0].clientX
    if (Math.abs(diff) > 40) {
      setActivo((prev) =>
        diff > 0
          ? (prev + 1) % banners.length
          : (prev - 1 + banners.length) % banners.length
      )
      resetTimer()
    }
    touchStartX.current = null
  }

  const soloUno = banners.length === 1

  return (
    <section
      className="hero"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        className="hero-track"
        style={{ transform: `translateX(-${activo * 100}%)` }}
      >
        {banners.map((banner, i) => (
          <div key={i} className="hero-slide">
            <picture>
              <source media="(max-width: 767px)" srcSet={banner.mobile} />
              <img src={banner.desktop} alt={banner.alt} className="hero-img" />
            </picture>
            {banner.href && banner.boton && (
              <div className="hero-overlay">
                <Link to={banner.href} className="hero-cta-btn">
                  {banner.boton}
                </Link>
              </div>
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
