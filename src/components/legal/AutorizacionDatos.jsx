import { useId } from 'react'
import './AutorizacionDatos.css'

export const ERROR_AUTORIZACION = 'Debes aceptar la política de privacidad para continuar'

export default function AutorizacionDatos({ checked, onChange, mostrarError }) {
  const id = useId()
  const error = mostrarError && !checked

  return (
    <div className="autorizacion-datos">
      <div className="autorizacion-fila">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-required="true"
          aria-invalid={error}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <label htmlFor={id}>
          He leído y acepto la{' '}
          <a href="/politicas#privacidad" target="_blank" rel="noopener noreferrer">
            Política de privacidad
          </a>{' '}
          y autorizo a MatCell el tratamiento de mis datos personales para las finalidades allí descritas.
        </label>
      </div>
      {error && (
        <p id={`${id}-error`} className="autorizacion-error" role="alert">
          {ERROR_AUTORIZACION}
        </p>
      )}
    </div>
  )
}
