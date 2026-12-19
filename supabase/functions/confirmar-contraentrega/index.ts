// supabase/functions/confirmar-contraentrega/index.ts
//
// La tienda la llama después de guardar un pedido contra entrega y sus productos.
// Descuenta el stock, registra los movimientos y avisa por WhatsApp, una sola
// vez por pedido. No recibe texto libre: el mensaje se arma con datos de la base.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Solo se confirman pedidos recién creados
const VENTANA_MS = 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERO = /^MC-\d{1,10}$/;

function responder(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Envía el mensaje y devuelve un estado corto, sin datos sensibles
async function enviarWhatsapp(texto: string): Promise<string> {
  const apiKey = Deno.env.get("CALLMEBOT_API_KEY");
  const numero = Deno.env.get("MATCELL_WHATSAPP");
  if (!apiKey || !numero) return "sin_config";

  try {
    const res = await fetch(
      `https://api.callmebot.com/whatsapp.php?phone=${numero}&text=${encodeURIComponent(texto)}&apikey=${apiKey}`,
      { signal: AbortSignal.timeout(15000) },
    );

    // CallMeBot repite el mensaje en su respuesta: se quita para no guardar
    // datos del cliente en los registros
    const limpio = (await res.text())
      .replace(/<[^>]*>/g, " ")
      .replace(/Text to send:[\s\S]*?(?=Message queued|$)/i, "")
      .replaceAll(apiKey, "***")
      .replace(/\+?\d{7,}/g, "***")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 300);
    console.log(`CallMeBot ${res.status}: ${limpio}`);

    if (res.status !== 200) return `http_${res.status}`;
    return /message queued/i.test(limpio) ? "ok" : "respuesta_no_reconocida";
  } catch (e) {
    console.error("CallMeBot sin conexión:", (e as Error).name);
    return "sin_conexion";
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return responder({ error: "Método no permitido" }, 405);

  try {
    const { pedidoId, numeroPedido } = await req.json().catch(() => ({}));
    if (!UUID.test(String(pedidoId)) || !NUMERO.test(String(numeroPedido))) {
      return responder({ error: "Datos inválidos" }, 400);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: pedido, error: errorPedido } = await supabase
      .from("pedidos")
      .select(
        "id, numero_pedido, total, cliente_nombre, cliente_telefono, direccion, ciudad, transportadora_elegida, creado_en, stock_descontado_en, aviso_pendiente",
      )
      .eq("id", pedidoId)
      .eq("numero_pedido", numeroPedido)
      .eq("metodo_pago", "contraentrega")
      .maybeSingle();
    if (errorPedido) throw errorPedido;
    if (!pedido) return responder({ error: "Pedido no encontrado" }, 404);

    // Los pedidos anteriores a esta función no tienen ninguna de las dos marcas
    const sinMarcas = !pedido.aviso_pendiente && !pedido.stock_descontado_en;
    if (sinMarcas || Date.now() - Date.parse(pedido.creado_en) > VENTANA_MS) {
      return responder({ error: "El pedido no admite confirmación" }, 409);
    }

    const { data: items, error: errorItems } = await supabase
      .from("pedido_items")
      .select("nombre_producto, cantidad")
      .eq("pedido_id", pedido.id);
    if (errorItems) throw errorItems;
    // Sin productos no se marca nada, para poder reintentar
    if (!items?.length) return responder({ error: "El pedido no tiene productos" }, 409);

    const { error: errorStock } = await supabase.rpc("descontar_stock_contraentrega", {
      p_pedido_id: pedido.id,
    });
    if (errorStock) console.error("Error descontando stock:", errorStock.message);

    // Reserva el aviso: solo la primera llamada lo envía
    const { data: reserva, error: errorReserva } = await supabase
      .from("pedidos")
      .update({ aviso_intentado_en: new Date().toISOString() })
      .eq("id", pedido.id)
      .eq("aviso_pendiente", true)
      .is("aviso_intentado_en", null)
      .select("id")
      .maybeSingle();
    if (errorReserva) throw errorReserva;
    if (!reserva) return responder({ repetido: true, stock: !errorStock });

    const total = new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    }).format(pedido.total);

    const lineas = items
      .map((i: { nombre_producto: string; cantidad: number }) => `  • ${i.nombre_producto} x${i.cantidad}`)
      .join("\n");

    const aviso = await enviarWhatsapp(
      `🛍️ Nuevo pedido MatCell — CONTRAENTREGA\n\n` +
        `📦 Pedido: ${pedido.numero_pedido}\n` +
        `👤 Cliente: ${pedido.cliente_nombre ?? ""}\n` +
        `📱 Teléfono: ${pedido.cliente_telefono ?? ""}\n` +
        `📍 Dirección: ${pedido.direccion ?? ""}, ${pedido.ciudad ?? ""}\n` +
        `🛒 Productos:\n${lineas}\n` +
        `💰 Total a recaudar: ${total}\n` +
        `🚚 Transportadora: ${pedido.transportadora_elegida ?? "Por definir"}\n\n` +
        `⚠️ Este pedido es CONTRAENTREGA — el cliente paga al recibir.` +
        (errorStock ? `\n\n⚠️ No se pudo descontar el stock: revísalo en el admin.` : ""),
    );

    const { error: errorMarca } = await supabase
      .from("pedidos")
      .update({ aviso_respuesta: aviso, aviso_pendiente: aviso !== "ok" })
      .eq("id", pedido.id);
    if (errorMarca) console.error("Error guardando el estado del aviso:", errorMarca.message);

    return responder({ aviso, stock: !errorStock });
  } catch (err) {
    console.error("Error confirmando contra entrega:", (err as Error).message);
    return responder({ error: "Error interno" }, 500);
  }
});
