-- Contra entrega: descuento de stock al hacer el pedido y estado del aviso.
-- Ya ejecutado en Supabase. Usado por la función confirmar-contraentrega.

alter table public.pedidos
  add column stock_descontado_en timestamptz,
  add column aviso_intentado_en timestamptz,
  add column aviso_pendiente boolean not null default false,
  add column aviso_respuesta text;

-- Al crear el pedido: el cliente no puede rellenar estas marcas
create function public.preparar_pedido_contraentrega()
returns trigger language plpgsql as $$
begin
  new.stock_descontado_en := null;
  new.aviso_intentado_en := null;
  new.aviso_respuesta := null;
  new.aviso_pendiente := coalesce(new.metodo_pago = 'contraentrega', false);
  return new;
end $$;

create trigger pedidos_preparar_contraentrega
before insert on public.pedidos
for each row execute function public.preparar_pedido_contraentrega();

-- Descuenta stock y registra movimientos, una sola vez por pedido
create function public.descontar_stock_contraentrega(p_pedido_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  it record;
  v record;
  nuevo int;
begin
  update pedidos set stock_descontado_en = now()
  where id = p_pedido_id and metodo_pago = 'contraentrega' and stock_descontado_en is null;
  if not found then return false; end if;

  for it in
    select variante_id, cantidad, nombre_producto from pedido_items
    where pedido_id = p_pedido_id and variante_id is not null and cantidad > 0
  loop
    select stock, producto_id, almacenamiento, modelo_compatible, color into v
    from producto_variantes where id = it.variante_id for update;
    if found then
      nuevo := greatest(0, coalesce(v.stock, 0) - it.cantidad);
      update producto_variantes set stock = nuevo where id = it.variante_id;
      insert into inventario_movimientos (
        producto_id, variante_id, producto_nombre, variante_descripcion,
        stock_anterior, stock_nuevo, diferencia, motivo, origen, pedido_id)
      values (
        v.producto_id, it.variante_id, coalesce(it.nombre_producto, ''),
        coalesce(nullif(concat_ws(' · ', nullif(v.almacenamiento, ''),
          nullif(v.modelo_compatible, ''), nullif(v.color, '')), ''), 'Sin descripción'),
        coalesce(v.stock, 0), nuevo, nuevo - coalesce(v.stock, 0),
        'pedido contra entrega', 'venta_web', p_pedido_id);
    end if;
  end loop;
  return true;
end $$;

revoke execute on function public.descontar_stock_contraentrega(uuid) from public, anon, authenticated;
grant execute on function public.descontar_stock_contraentrega(uuid) to service_role;
