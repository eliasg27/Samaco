# Orden de los productos en el sitio

Análisis del 21/12/2026, actualizado el 29/12/2026, y criterio con el que se ordena el catálogo. El orden lo calcula y lo carga `scripts/orden-productos.mjs`; la lista resultante, producto por producto y con el motivo de cada lugar, está en [orden-productos-lista.md](orden-productos-lista.md).

## Competidores relevados

| | Victor Gullo | Hipercerámico | Easy | Blaisten | Casapick |
|---|---|---|---|---|---|
| Base | Mendoza (Dorrego) | Mendoza (showroom 3.800 m²) | Nacional | Nacional | Online, todo el país |
| Abre con | Outlet (28-58% OFF), promo de temporada, combos | "Selección de Oportunidades": combos de baño y porcelanatos | "Hasta 40% en Sanitarios y Griferías" | Griferías, Pisos, Sanitarios | Lo más vendido (todo bombas) |
| Marcas que empuja | Deca/Piazza, Cerro Negro, Roca, Peirano | Roca, Ferrum, FV, Piazza, San Lorenzo, Cerro Negro, Portobello, Ilva | Líneas Italiana, Mónaco, Bari, Andina | Ferrum, Roca, Peirano, Cerro Negro, Klaukol | Rowa, FV, Roca |
| Precio de entrada visto | Monocomando bidet ~$80.600; porcelanato ~$24-27.000/m² | Monocomando lavatorio desde ~$60.000; combo Ferrum Andina ~$230.700; 2da calidad ~$10-13.000/m² | — | — | Monocomando cocina FV Puelo $139.900 |
| Pago | 6 cuotas sin interés, precio transferencia | 10% OFF transferencia o débito | 3, 12 y 24 cuotas | Descuentos bancarios | 3 cuotas, precio transferencia |
| Entrega | Envío sin cargo Gran Mendoza, retiro | Envío sin cargo Gran Mendoza (48-72 h), retiro | Retiro al día siguiente | Envío a domicilio | Envío gratis al país |
| Tanques y termotanques online | Solo termotanques en outlet | No aparecen | — | — | Bombas sí |

Manduca no tiene una tienda online que se pueda encontrar (el dominio `manduca.com.ar` no existe). Lo que no se pudo leer de cada sitio está marcado con "—".

## Lo que eso dice de Samaco

- **Pelea en el mismo terreno que Hipercerámico y Victor Gullo**: baño (sanitarios + grifería) y pisos, con las mismas marcas (Ferrum, Roca/Capea, FV, San Lorenzo, Cerro Negro). Lo que decide ahí es mostrar arriba las líneas que la gente ya busca por nombre (Capea Italiana, Andina, Bari, Mónaco, Arizona, Atlas) a un precio razonable.
- **Ventaja propia**: tanques Rotoplas/Tinacos, termotanques Rheem/Saiar y bombas Rowa. Los dos competidores locales casi no los venden online. Por eso aparecen temprano en el catálogo completo aunque sean pocos.
- **15% OFF por transferencia** (Samaco) contra 10% (Hipercerámico) y precio transferencia de Victor Gullo: conviene que lo primero que se ve sean productos donde esa diferencia pesa (ticket medio-alto).
- **Tornillería y perfilería** no son productos que se elijan desde el catálogo: van al final.

## Relevamiento del 29/12/2026

Segunda pasada, con los listados reales de Victor Gullo, Hipercerámico y Zárate (este último parece de Córdoba: pesa poco).

- **Qué ponen primero:** Victor Gullo abre inodoros con Ferrum Andina y Capea Italiana; sus combos más repetidos son Bari, Andina, Italiana y Mónaco; grifería abre con FV Pampa y Arizona. En "Más vendidos" de Hipercerámico, 5 de los primeros 10 son adhesivos (Weber).
- **Precio de transferencia** (Samaco 15% OFF contra 10% de los otros), en productos equivalentes:

| Producto | Samaco contra la competencia |
|---|---|
| Inodoro Capea Italiana corto | 10% más barato (Victor Gullo) |
| Bidets monocomando Roca L20 / Atlas / Coral | 9% / 9% / 35% más barato (Hipercerámico) |
| Inodoro Ferrum Andina corto | 6% más caro (Victor Gullo) |
| Grifería FV Arizona-Plus | 13% más caro (Victor Gullo) |
| Cerámicas San Lorenzo Portland / Scop Plátano | 11% / 5% más caro |

- **Decisión de Samaco:** donde Samaco sale más caro al contado no se baja el producto, porque tiene la mejor financiación del mercado. El precio solo suma donde Samaco es más barato (Roca/Capea).

## Datos usados y supuestos

| Dato | Estado |
|---|---|
| Ventas del sitio (pedidos de Shopify) | Se usa. Al 29/12 hay 5 pedidos reales: casi no pesa todavía. |
| Ventas y margen de PalJet | **Falta.** Es lo que más cambiaría el orden: cuando esté, sumarlo al puntaje. |
| GA4, Search Console | Sin acceso desde los scripts. |
| Meta Ads | Sin campañas activas desde febrero 2026. |
| Mercado Libre, Google Trends | No se pudieron leer (bloquean la lectura automática). |
| Demanda | **Supuesto:** sale de lo que los competidores ponen primero, no de ventas del mercado. |
| Temporada | **Supuesto:** tanques y bombas pesan más de diciembre a marzo. |

## Criterio

**Dentro de cada subcategoría**, cada producto suma puntos (de mayor a menor peso):

| Factor | Puntos | Por qué |
|---|---|---|
| Vendido en el sitio | +25 | Venta real |
| Demanda alta (Andina, Bari, Italiana/Capea, Mónaco, Arizona, Pampa, Newport, Portland, Plátano, adhesivos) / media (Coral, L20, Atlas, Victoria, Kansas, Puelo, Antinor, tanques multicapa/tricapa, presurizadores…) | +20 / +12 | Lo que los competidores ponen primero |
| Más barato que la competencia (Roca/Capea) | +10 | Donde el precio de Samaco gana |
| Stock relativo a la subcategoría | 0 a +15 | Lo que Samaco compra en volumen es lo que rota |
| Precio de entrada / medio / medio-alto / gama alta | +8 / +12 / +5 / 0 | Los competidores abren con precios de entrada y medios |
| Marca líder (FV, Ferrum, Roca/Capea, San Lorenzo, Cerro Negro, Rotoplas, Rheem, Peirano, Klaukol, Holcim) / conocida | +8 / +4 | |
| Complemento (filtro, soporte, columna, tapa…) | −15 | Primero el producto principal |
| 2da calidad | −5 | Sirve como oferta, no para abrir la categoría |
| 2 unidades o menos, cuando otros tienen bastante más | −10 | No abrir con algo que se agota |

**Mezcla de subcategorías** (en las categorías y en el catálogo completo): manda el puntaje, pero cada producto pierde 12 puntos por cada uno anterior de su misma subcategoría, así el primer scroll muestra variedad sin subir productos flojos.

**Catálogo completo** (`/categorias`): Sanitarios, Griferías y Pisos suman +6; Agua y calefacción también en verano; el resto +4. Grupos: Sanitarios, Griferías, Pisos y revestimientos, Agua y calefacción, Colocación (adhesivos, pastinas, impermeabilizantes: se compran con el piso), Cocina, Baño, Construcción. Tornillería va al final.

## Cómo se aplica

- `node scripts/orden-productos.mjs` solo calcula y regenera la lista. Con `--aplicar` lo carga en Shopify:
  - cada colección con productos activos pasa a **orden manual** y se reordena (antes estaban en "Más relevantes", el orden automático de Shopify);
  - cada producto activo recibe el metafield `samaco.orden` (1 = primero), que usa el sitio para el catálogo completo.
- **Correrlo de nuevo cuando se activen productos**: en una colección manual, lo nuevo queda al final.
- Para mover a mano un producto puntual se puede arrastrar en Shopify → Colecciones, pero la próxima corrida del script lo vuelve a poner donde corresponde por puntaje. Si hace falta fijar algo, mejor ajustar las listas de marcas y líneas del script.
- Volver atrás: en Shopify → Colecciones, en cada colección, Ordenar → "Más relevantes".
- El catálogo completo, las marcas y los destacados se ordenan por `samaco.orden` a medida que llegan las tandas de productos; las categorías usan el orden manual de su colección.
