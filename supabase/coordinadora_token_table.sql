-- Tabla de caché del token JWT de Coordinadora
-- Ejecutar en Supabase SQL Editor antes de deployar las funciones

CREATE TABLE IF NOT EXISTS public.coordinadora_token (
  id          int PRIMARY KEY,
  token       text        NOT NULL,
  expires_at  timestamptz NOT NULL
);

-- Solo las Edge Functions (service_role) pueden leer/escribir
ALTER TABLE public.coordinadora_token ENABLE ROW LEVEL SECURITY;

-- Sin políticas de acceso público: solo service_role (Edge Functions) tiene acceso
