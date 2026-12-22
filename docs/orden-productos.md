# Orden de los productos en el sitio

Análisis del 21/12/2026 y criterio con el que se ordena el catálogo. El orden lo calcula y lo carga `scripts/orden-productos.mjs`; la lista resultante, producto por producto y con el motivo de cada lugar, está en [orden-productos-lista.md](orden-productos-lista.md).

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

## Criterio

**Dentro de cada subcategoría**, cada producto suma puntos:

| Factor | Puntos | Por qué |
|---|---|---|
| Marca líder (FV, Ferrum, Roca/Capea, San Lorenzo, Cerro Negro, Rotoplas, Rheem, Peirano, Klaukol) | +25 | Son las que empujan los competidores: la gente las conoce y compara |
| Marca conocida (Vasser, Scop, Delta, Vite, Tinacos, Saiar, Rowa…) | +12 | |
| Línea de alta búsqueda (Capea, Italiana, Andina, Bari, Mónaco, Arizona, Atlas, L20, Pampa, Kansas, Antinor, Portland…) | +15 | Aparecen en los combos y destacados de Easy, Hipercerámico y Victor Gullo |
| Stock relativo a la subcategoría | 0 a +20 | Lo que Samaco compra en volumen es lo que rota |
| Precio de entrada / medio / medio-alto / gama alta | +10 / +15 / +6 / 0 | Los competidores abren con precios de entrada y medios |
| Complemento (filtro, soporte, columna, tapa…) | −15 | Primero el producto principal |
| 2da calidad | −5 | Sirve como oferta, no para abrir la categoría |
| 2 unidades o menos, cuando otros tienen bastante más | −10 | No abrir con algo que se agota |

**Categorías que mezclan subcategorías** (Sanitarios, Griferías, Pisos, Instalaciones): se intercalan de a uno, así el primer scroll muestra variedad (inodoro, depósito, bidet, lavatorio…) en vez de 6 inodoros seguidos.

**Catálogo completo** (`/categorias`): se intercalan los grupos con este peso por vuelta: Sanitarios 2, Griferías 2, Pisos 2, Agua y calefacción 1, Cocina 1, Baño 1, Construcción 1. Tornillería va al final.

## Cómo se aplica

- `node scripts/orden-productos.mjs` solo calcula y regenera la lista. Con `--aplicar` lo carga en Shopify:
  - cada colección con productos activos pasa a **orden manual** y se reordena (antes estaban en "Más relevantes", el orden automático de Shopify);
  - cada producto activo recibe el metafield `samaco.orden` (1 = primero), que usa el sitio para el catálogo completo.
- **Correrlo de nuevo cuando se activen productos**: en una colección manual, lo nuevo queda al final.
- Para mover a mano un producto puntual se puede arrastrar en Shopify → Colecciones, pero la próxima corrida del script lo vuelve a poner donde corresponde por puntaje. Si hace falta fijar algo, mejor ajustar las listas de marcas y líneas del script.
- Volver atrás: en Shopify → Colecciones, en cada colección, Ordenar → "Más relevantes".
- El catálogo completo, las marcas y los destacados se ordenan por `samaco.orden` a medida que llegan las tandas de productos; las categorías usan el orden manual de su colección.
