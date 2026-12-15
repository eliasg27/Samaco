# Pedidos del checkout de Samaco — datos para el connector

Los pedidos web los crea el checkout propio de Samaco en Shopify por Admin API (`orderCreate`). Ya no pasan por el checkout de Shopify, así que cambian las etiquetas y los datos adicionales.

## Cómo reconocerlos

- `source_name` = `checkout-propio`
- `source_identifier` = referencia única del pedido
- `test` = `true`: pedido de prueba. **No importar a PalJet.**

## Etiquetas (`tags`)

| Etiqueta | Cuándo aparece |
|---|---|
| `checkout-propio` | Siempre |
| `mobbex` | Pagó con tarjeta. El pedido nace **pagado** |
| `transferencia` | Eligió transferencia. Nace **pendiente de pago** |
| `efectivo` | Paga en la sucursal al retirar. Nace **pendiente de pago** |
| `mbx-<referencia>` | Solo tarjeta. Identificador interno: no borrar |
| `ref-<referencia>` | Solo transferencia y efectivo. Identificador interno: no borrar |
| `sin-stock` | Se cobró, pero el stock se agotó durante el pago. Resolver a mano |
| `revisar-contacto` | Se cobró, pero Shopify rechazó el mail o la dirección. El dato está en los datos adicionales |

Para facturar, usar el estado de pago del pedido (`financial_status`), no la etiqueta: `paid` = cobrado, `pending` = todavía no. Samaco marca a mano como pagados los de transferencia y efectivo.

## Datos adicionales (`note_attributes`)

### Siempre

| Nombre | Valor |
|---|---|
| `tipo_factura` | `B - Consumidor final` o `A` |
| `medio_pago` | `Tarjeta (Mobbex)`, `Transferencia (15% OFF)` o `Efectivo en sucursal (15% OFF)` |
| `contacto` | Nombre y apellido |
| `email` | Mail del cliente |
| `telefono` | Teléfono del cliente |
| `entrega` | `Retiro en sucursal` o `Envío a domicilio (<tipo de envío>)` |

### Según el caso

| Nombre | Cuándo |
|---|---|
| `dni` | Consumidor final. Solo números |
| `cuit` | Factura A. 11 números, sin guiones |
| `razon_social`, `domicilio_fiscal`, `localidad`, `provincia`, `codigo_postal` | Factura A. Es el domicilio **fiscal**, no el de entrega |
| `sucursal_retiro` | Retiro: `Casa Central`, `Luján de Cuyo` o `Samaco Instalaciones` |
| `direccion_entrega` | Envío: la dirección en una línea. También va en `shipping_address` |
| `mobbex_operacion` | Tarjeta: número de operación en Mobbex |
| `mobbex_cuotas` | Tarjeta: cantidad de cuotas |

## Precios

- **Transferencia y efectivo:** el 15% ya está aplicado en el precio de cada producto. No aparece como descuento.
- **Tarjeta con descuento** (ej. 1 pago): los productos van a precio de lista y la diferencia es un descuento del pedido, con código `Descuento <plan>`.
- **Tarjeta con interés:** se agrega un renglón `Financiación <plan>`, **sin SKU ni producto asociado**. El connector lo tiene que contemplar.
- **Envío:** va en `shipping_lines`, no como producto.
- Los precios incluyen IVA.

## Cerámicos y porcelanatos (se venden por caja)

PalJet los maneja por m², pero el sitio vende cajas enteras. En esos renglones:

- `quantity` = **cajas**, y el precio es el de **la caja** (precio por m² × m² de la caja).
- El renglón trae estos datos (`properties`): `Cajas`, `m2_por_caja` y `m2_total`.
- **Para PalJet hay que usar `m2_total` como cantidad** y el precio dividido por `m2_por_caja`. Los productos sin esos datos siguen igual que antes.
- Al crear el pedido, Shopify descuenta del stock la cantidad de cajas, no los m². El stock correcto vuelve con la próxima actualización desde PalJet.

## Comprobante de transferencia

Si el cliente lo sube, el pedido suma la etiqueta `comprobante` y el metafield `samaco.comprobante` (lista de archivos de Shopify). `samaco.comprobante_fecha` es la fecha de la última carga.

## Qué ya no se usa

`_scaladiscount` (app Scala Discounts) no aparece en los pedidos nuevos.
