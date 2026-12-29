# Samaco — Front e-commerce

Front de la tienda online de Samaco (materiales de construcción, Mendoza). React 19 + Vite + Tailwind 4 + Motion.

**Dominio (lanzamiento 17/12/2026):** `www.samaco.com.ar` es el principal (proyecto Vercel `samaco`). `samaco.com.ar`, `samacoonline.com.ar` (la web vieja de WordPress) y sus `www` redirigen ahí; `tienda.samaco.com.ar` también debería redirigir. DNS en Vitanet: solo cambiaron el A de `@` y el `www`; el mail (`mail.*`, MX, TXT) no se toca. `samacoonline.com.ar` usa los DNS `ns5`/`ns6.vitanet.com.ar` (158.69.52.77): hasta el 18/12 NIC publicaba una IP vieja de `ns5` que no respondía, Vercel no veía el dominio y no daba el certificado. Ya está resuelto y el certificado se renueva solo. Si vuelve a fallar el https, revisar primero la delegación de `vitanet.com.ar` en NIC. Los avisos de stock de Shopify van a `www.samaco.com.ar/api/checkout/webhook` (Shopify no sigue redirecciones: si cambia el dominio, correr `scripts/stock-setup.mjs --aplicar` y borrar los viejos).

## Arquitectura objetivo

**Shopify headless.** Decidido el 2026-10-14.

```
Paljet (ERP)  ──sync (API)──▶  Shopify (productos, precios, stock)
                                    │ Storefront API
                                    ▼
                         este front (React, Vercel)
                                    │ Cart API → cart.checkoutUrl
                                    ▼
                         Shopify Checkout (pasarela de pago)
```

- El front **lee solo de Shopify** (Storefront API). No habla con Paljet directo: una integración aparte sincroniza Paljet → Shopify.
- El carrito se arma con la Cart API de Shopify y "Ir a pagar" redirige a `cart.checkoutUrl`.

- **El checkout y la pasarela de pago son de Shopify y NO se modifican.** No construir checkout, cobros ni integraciones de pago propias. El carrito termina redirigiendo al checkout de Shopify.
- **Todo lo previo al checkout es nuestro:** home, catálogo, búsqueda, ficha de producto, carrito, calculadora de materiales, kits, comparador, sucursales, WhatsApp.
- **Los datos vienen de Paljet** (ERP de Samaco) a través de una API. Paljet es la fuente de verdad de productos, precios y stock.

## Capa de datos (`src/services/`)

| Archivo | Qué es |
|---|---|
| `commerce.ts` | Contrato `CommerceService` (categorías, productos, búsqueda, `createCheckout`). |
| `index.ts` | Exporta `commerce`: Shopify si hay `VITE_SHOPIFY_STORE_DOMAIN` + `VITE_SHOPIFY_STOREFRONT_TOKEN`, si no mock. |
| `mock.ts` + `mock-data.ts` | Datos locales de desarrollo. |
| `shopify.ts` | Storefront API. Las convenciones de datos (metafields `samaco.*`, tags, menú) están documentadas arriba del archivo. |

**Categorías en Shopify:** en la home se ven como "Categorías destacadas" (círculos con la imagen de la colección; queda mejor un PNG del producto con fondo transparente). Son colecciones enlazadas en el menú **"Categorías sitio"** (handle `categorias-sitio`; si no existe se usa `main-menu`). Elementos anidados del menú = subcategorías (desplegable del header, `/categorias/:handle`). El tipo de producto de cada producto debe coincidir con su categoría (lo carga la sync de Paljet).
| `hooks.ts` | `useCategories`, `useProducts`, `useProductsByIds`, `useProductsBySkus`, `useProductSearch` (con cache en memoria). |

Variables en `.env.example`. `npm run lint` (tsc) tiene que pasar limpio.

## URLs (`src/routes.ts`)

React Router (`BrowserRouter`) + `vercel.json` con rewrite a `index.html`. Todas las URLs y el parseo están en `routes.ts`; para navegar usar `paths.*` o `navigateTo(view, …)`, nunca strings sueltos.

| Página | URL |
|---|---|
| Home | `/` |
| Catálogo / categoría | `/categorias` · `/categorias/:handle` (filtros en query: `?orden=menor-precio&marca=a,b&min=&max=`) |
| Marcas · una marca | `/marcas` · `/marcas/:id` |
| Producto | `/productos/:handle` |
| Búsqueda | `/buscar?q=` |
| Calculadora · Sucursales | `/calculadora` · `/sucursales` |
| Financiación | `/financiacion` (con `#id` del medio de pago, p. ej. `#visa-mastercard`) |
| Favoritos | `/favoritos` (los productos marcados con el corazón, guardados en la cuenta del cliente; `noindex`) |
| Ayuda / arrepentimiento | `/ayuda` · `/arrepentimiento` |
| Mi cuenta | `/cuenta` (ingreso con código por mail y "Mis compras"; `noindex`) |
| Privacidad · Términos | `/privacidad` · `/terminos` (textos en `src/legal/textos.ts`, con los datos del legajo impositivo de Samaco S.A.; borrador del 21/12/2026, pendiente de aprobación de Samaco) |
| Círculo de Profesionales | `/CPS` · `/CPS/ingresar` · `/CPS/registro` · `/CPS/panel[/eventos|descuentos|red|perfil]` · `/CPS/eventos/:id` |

- **SEO:** `vercel.json` manda toda URL que no sea archivo ni `/api` a `api/html.ts`, que devuelve el `index.html` del build con título, descripción, canonical, Open Graph y JSON-LD (Product, Organization/WebSite) según la ruta, leyendo Shopify o el mock con el mismo criterio que el front. Rutas inexistentes → 404; búsqueda, ingreso y panel → `noindex`. Si se agrega una ruta en `routes.ts`, sumarla en `metaDe()`.
- **`/sitemap.xml` y `/robots.txt`** los arman `api/sitemap.ts` y `api/robots.ts` (rewrites en `vercel.json`, antes del catch-all) con el dominio del pedido: páginas fijas, categorías del menú y todos los productos (Shopify o mock). Si se agrega una página indexable, sumarla en `FIJAS` del sitemap.
- **Links reales:** la navegación usa `<Enlace ir={[vista, producto?, categoría?]}>` (`App.tsx`), que pone el `href` real (lo ven Google y Ctrl+clic) y al clic navega sin recargar. Para navegar desde un botón nuevo usar `Enlace`, no `<button onClick={navigateTo}>`.
- Los handles son los de Shopify (en el mock se derivan del nombre con `lib/slug.ts`).
- `/cps` en cualquier combinación de mayúsculas redirige a `/CPS`.
- Cada vista dentro de `<AnimatePresence>` tiene que tener como raíz un `motion.div`, incluso en estados de carga o vacíos; si no, la transición queda colgada.

- **URLs de la web vieja (WooCommerce):** `/producto/<slug>/`, `/categoria-producto/…`, `/tienda`, `/mi-cuenta`, etc. redirigen con 301 (`api/_lib/urls-viejas.ts`, llamado al principio de `api/html.ts`). La tabla `urls-viejas-datos.ts` sale de `cruce-wordpress.xlsx` (slug viejo → código de PalJet) y no se edita a mano. Con el código va a la ficha si el producto está publicado; si no, a su categoría; un slug desconocido va al producto más parecido o a `/buscar`. Nunca a la home.
- **Medición (`src/lib/medicion.ts`), solo en `www.samaco.com.ar`:** Tag Manager `GTM-TRWCV5FG` (GA4 `G-VT16FTSM20`), Google Ads `AW-16929487827` y píxel de Meta `1695489058915087`. Las páginas vistas las cuentan solas las etiquetas: no mandarlas a mano. Eventos `view_item`, `add_to_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info` y `pedido_pendiente` con `item_id` = SKU. **La página de gracias nunca manda `purchase`**: manda `pedido_pendiente`, una vez por número de pedido y con cualquier medio de pago (Meta sí cuenta ahí la compra). Sin datos personales. Para ver los eventos en local: `localStorage.samaco_medicion = '1'`. Las verificaciones de Merchant Center y Search Console están en `index.html`: no sacarlas.
- **Botones de contacto:** Analytics los reconoce por el `id` del enlace: `wa-flotante`, `wa-encabezado` (`-2` en la copia de la cinta), `wa-menu`, `wa-home`, `wa-pie`, `wa-producto` (`-2` en la descripción vacía), `wa-carrito`, `wa-sucursal`, `wa-calculadora`, `wa-postventa`, `mapa-casa-central|lujan|instalaciones` (pie; `-2` en `/sucursales`), `red-instagram|facebook|linkedin` y `mail-pie`. No cambiarlos, y que sigan siendo enlaces reales a wa.me o Maps. Los clics en un `mailto:` mandan `mail_click` (`medicion.ts`), sin la dirección.
- **Ventas en Analytics (`api/_lib/analytics.ts`):** `purchase` sale del servidor cuando Shopify marca el pedido como **pagado** (aviso `orders/paid`) y `refund` cuando se devuelve plata (`refunds/create`); un pedido cancelado sin pagar no manda nada. `crear` guarda `client_id` y `session_id` en el metafield privado `$app:ga4.visita` del pedido; sin esos datos (bloqueador) la venta no se mide, no se inventan. Lo enviado se anota en metafields de la app (`ga4_enviados`) para no duplicar. Necesita `GA4_API_SECRET` de la propiedad "Samaco E-commerce" (Google no avisa si está mal). Los avisos se crean con `scripts/stock-setup.mjs --aplicar`, con el sitio ya publicado.

## Cuenta del cliente (`src/cuenta/`, `src/lib/sesion.ts`)

- **Dos entradas separadas en el header:** la personita es la cuenta del cliente (`/cuenta`); el logo CPS es el Círculo. Comparten el mismo login de Shopify (código por mail, sin contraseña, `src/lib/sesion.ts`) y la misma sesión.
- **El mail se pide una sola vez, en la página de Shopify:** la personita va directo ahí; las pantallas de ingreso del sitio solo tienen un botón.
- Shopify vuelve siempre a `/CPS/acceso` (registrada **solo** para `www.samaco.com.ar` en Headless → API Customer Account → Configuración de la aplicación, junto con el origen `https://www.samaco.com.ar` y `/CPS` para el cierre de sesión; el 21/12/2026 se sacaron `tienda.samaco.com.ar` y los previews de Vercel: se trabaja solo sobre samaco.com.ar): `samaco_login_destino` en `sessionStorage` dice si seguir en `/cuenta`, `/favoritos`, etc. (`VueltaCuenta`) o en el Círculo (`AccesoView`). El login real solo funciona en el dominio registrado, no en localhost ni en previews.
- **Mis compras:** `GET /api/cuenta/pedidos` valida el token contra Shopify y lee los pedidos de ese cliente (los del checkout se asocian por email). Los pagos de Mobbex **en revisión** todavía no tienen pedido: `api/_lib/revision.ts` los anota en metafields de la app (por email hasheado) y consulta su estado a Mobbex.
- **La compra queda en la cuenta:** con sesión, `/pagar` fija el email de la cuenta y `crear` usa el del token (ignora el del formulario). Sin sesión, queda en el email escrito y "Seguir mi pedido" abre el ingreso con ese mail.
- **Pasos y novedades** (`seguimientoDe` en `api/_lib/compras.ts`): salen del pedido de Shopify. "Marcar como pagado" → Pago aprobado; "Marcar como preparado" → Listo para retirar (retiro) o En camino (envío); envío marcado como entregado, o el campo **"Entregado al cliente (fecha)"** del pedido (`samaco.entregado`; en los retiros es la única forma) → Entregado. La campanita del header (`src/cuenta/Campanita.tsx`) y "Mis compras" comparten los datos (`src/cuenta/compras.ts`), que se actualizan cada minuto y al volver a la pestaña; las vistas se recuerdan en `localStorage`.
- **Comprobante de transferencia:** se sube desde "Mis compras" (`src/cuenta/Comprobante.tsx` → `POST /api/cuenta/pedidos?comprobante=<número>` → `api/_lib/comprobante.ts`). Queda en Archivos de Shopify y en el metafield `samaco.comprobante` del pedido, con el tag `comprobante`. La app necesita `read_files` y `write_files`; los campos se crean con `scripts/pedidos-setup.mjs`.
- **El pago (`/pagar` y `/pagar/resultado`) no lleva menú, carrito ni pie:** usa `HeaderCheckout` (`App.tsx`).
- **`api/` tiene 12 funciones** (posible límite del plan de Vercel): sumar a las que existen antes que crear otra.
- **Favoritos:** para guardar hay que ingresar (al volver, el producto queda guardado). Viven en el metafield `samaco.favoritos` del cliente (`/api/cuenta/favoritos`); `localStorage` es solo una copia. Comprar no exige ingresar.

## Postventa (`src/postventa/`, `api/_lib/postventa.ts`)

- `/ayuda` (cambios, devoluciones, garantía y formulario; `?pedido=1026` lo completa, así llega desde "Mis compras") y `/arrepentimiento`. Las políticas están en `src/postventa/textos.ts`: **las aprueba Samaco**.
- **BOTÓN DE ARREPENTIMIENTO** en el pie de todas las páginas menos el pago: a la vista, destacado, con ese texto exacto, sin exigir registro y con código en el momento (Disposición 954/2025, arts. 1 y 5). No esconderlo ni sumarle pasos.
- `POST /api/cuenta/pedidos?solicitud` guarda cada pedido en Shopify → Contenido → Metaobjetos → **"Solicitud de postventa"** (`samaco_solicitud`, con estado y notas internas). Si el número y el email o teléfono coinciden con la compra, también queda en el pedido: campo "Postventa" y tags `postventa` / `arrepentimiento`, y se ve en "Mis compras". Con Gmail configurado avisa a Samaco y le confirma al cliente; sin Gmail hay que mirar la lista. Definiciones: `scripts/postventa-setup.mjs`; los motivos tienen que coincidir con `src/postventa/tipos.ts`.

## Contenido editable (`src/contenido/`, `api/contenido.ts`)

Promociones de pago, banners de la home, cinta superior, promo destacada, leyenda legal, logos de marca, vidrieras de la home (banner vertical + carrusel de una categoría, `VidrieraHome` en `App.tsx`) y el mosaico de categorías (`MosaicoCategorias`) **se editan en Shopify → Contenido → Metaobjetos** (`samaco_promo`, `samaco_plan`, `samaco_banner`, `samaco_sitio`, `samaco_marca`, `samaco_vidriera`, `samaco_mosaico`; estructura y carga inicial con `scripts/contenido-setup.mjs`, idempotente). `GET /api/contenido` los lee con la Admin API (cache CDN 5 min) y `ContenidoProvider`/`useContenido()` los reparte; si Shopify falla o una lista viene vacía, se usa el respaldo del código (`financiacion/data.ts`, `BANNERS`). Guía para el equipo: `docs/editar-contenido.md`.

- **Vigencia:** `'mensual'` (default) = se renueva sola, nunca se oculta y la leyenda muestra el fin del mes en curso; una fecha `YYYY-MM-DD` = promo especial que se oculta después de ese día. `{vigencia}` en los textos se reemplaza por la fecha.
- Opciones de los selectores (canal, tipo de plan, color, destino del botón) en `src/contenido/opciones.ts`: tienen que coincidir con las del script.

## Medios de pago (`src/financiacion/`)

- `data.ts`: tipos, helpers de vigencia y el **respaldo** de las promos (las reales viven en Shopify, ver arriba).
- `CarruselMediosPago.tsx` (home) y la barra superior del header: cinta en loop continuo (clases `marquee` en `index.css`), pausa con hover/foco y respeta `prefers-reduced-motion`.
- `FinanciacionView.tsx`: listado con condiciones + simulador de cuotas.
- `simulador.tsx`: cálculo de cada plan, `CalculadoraCuotas` (ficha de producto) y `sinImpuestosNacionales` (precio sin IVA 21%, Ley 27.743).
- **Logos de marca:** respaldo en `src/contenido/marcas.ts` (`public/marcas/*.webp`, con alias por si PalJet trae otro nombre); los del metaobjeto "Marca" de Shopify se suman y ganan. Se ven en las cards, la ficha y la cinta "Marcas líderes" de la home.
- **Precios en card y ficha:** primero el de transferencia, después las cuotas, el precio de lista (sin tachar) y el precio sin impuestos nacionales.

## Círculo de Profesionales (`src/profesionales/`)

Club para arquitectos, ingenieros, desarrolladores inmobiliarios, constructores y otros profesionales. Sedes: Samaco Mendoza y Samaco San Juan.

- **El alta replica el formulario oficial de Google Forms** (nombre y apellido, especialidad, WhatsApp, email, zona de trabajo, si compra en Samaco, cómo se enteró). **La matrícula es opcional** (sección "Datos profesionales"). No repetir "Sumate" en los textos.

- Vistas: `profesionales` (landing pública), `pro-ingresar` / `pro-registro` (alta con matrícula), `panel` (privado: credencial, eventos, descuentos, red, perfil).
- Estados de membresía: `pendiente` → Samaco revisa la solicitud → `aprobado`. Los descuentos y eventos exclusivos se habilitan solo aprobado.
- **Registro e ingreso reales con Shopify** (`shopify.ts`, elegido en `index.ts` si están `VITE_SHOPIFY_SHOP_ID` y `VITE_SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID`; si no, demo `mock.ts` con la cuenta `demo@samaco.test`):
  - Alta → **primero se confirma el email con el código de Shopify** (el formulario queda en `sessionStorage` y se envía al volver a `/CPS/acceso`). `POST /api/cps/registro` exige ese token y usa el email verificado: marca el **cliente de Shopify** con tags `cps` + `cps-pendiente` y metafields `cps.*` (textos legibles; mapeo en `api/_lib/cps.ts`). Así nadie puede anotar el email de otra persona.
  - Samaco revisa en el admin → Clientes → segmentos **"Círculo – pendientes" / "Círculo – miembros"** y aprueba cambiando el tag a `cps-aprobado` (o `cps-rechazado`).
  - Ingreso **sin contraseña**: login de Shopify con código por email (Customer Account API, OAuth PKCE). Callback `/CPS/acceso` (registrado en Headless → Customer Account API). `GET/PATCH /api/cps/perfil` valida el token contra Shopify.
  - **Descuentos para miembros:** en Shopify, descuento automático con elegibilidad = segmento **"Círculo – miembros"** (tag `cps-aprobado`). Cualquier otro tag no matchea a nadie.
  - El directorio (`/api/cps/directorio`) solo responde a miembros con `cps-aprobado`. El alta tiene campo trampa anti-bots, límite por IP en la función y una regla de rate limit en el Firewall de Vercel (5 POST cada 15 min por IP). `PATCH /api/cps/perfil` valida el WhatsApp y solo acepta eventos que existen.
  - Eventos, descuentos, beneficios y estudios siguen siendo datos de ejemplo.
  - `scripts/cps-setup.mjs` crea las definiciones de metafields y los segmentos (idempotente). En local, `npm run dev` sirve `api/` con un plugin de Vite.
- Datos de ejemplo en `mock-data.ts` (eventos, estudios, descuentos, asesores en `ui.tsx`): reemplazar por los reales.
- El directorio de profesionales muestra solo a quienes aceptaron aparecer (opt-in).

## Mails y notificaciones (`emails/`)

Plantillas de Shopify (compra, retiro, envío, cancelación, reembolso, carrito abandonado, aviso interno de pedido) y del Círculo de Profesionales, con un diseño común. Fuente en `emails/src/`, se generan con `node emails/build.mjs`; cómo cargarlas en Shopify en `emails/README.md`. Los del Círculo todavía no se envían (las altas ya llegan a Shopify; falta el remitente con dominio de Samaco para mandarlos).

### Mails que manda el sitio (`api/correo.ts`, `api/_lib/envios.ts`)

Shopify no puede mandar el de carrito abandonado porque el pago es propio. Salen una vez por día (cron de `vercel.json`, 10:00 de Mendoza) desde el Gmail de Samaco:

- **Carrito sin terminar:** `/pagar` guarda el carrito al escribir el email. Un mail a las 3 h o más y otro a los 2 días; máximo dos por mes por persona. No sale si ya compró o tiene un pago en revisión. El link `/?recuperar=<producto>x<cantidad>-…` rearma el carrito.
- **Opinión:** 10 días después de preparado un pedido pagado. Solo si está `RESENA_URL`.
- **"Te extrañamos":** solo a clientes suscriptos a promociones en Shopify, sin compras hace 90 días; uno cada 180.
- **Variables:** `GMAIL_USUARIO` y `GMAIL_CLAVE` (contraseña de aplicación). Sin ellas no se guarda ni se manda nada. `CORREO_SMTP=localhost:2525` desvía todo a un servidor de prueba.
- Todos llevan link de baja, que también desuscribe en Shopify. Las anotaciones viven en metafields privados de la app (`api/_lib/notas.ts`).
- Textos en `api/_lib/plantillas.ts`; vista previa con `node scripts/mails-vista.mjs` → `emails/sitio/`.

## Reglas de trabajo

- Los componentes **nunca** importan datos directo (`mock-data.ts`) ni un provider: usan los hooks o `commerce`. Si falta una operación, se agrega al contrato y a ambos providers.
- Cada producto del front tiene que poder mapearse a una variante de Shopify (el checkout necesita el `variantId`).
- Precios en ARS. Mantener el modelo de precio lista / débito-transferencia / cuotas.

## Definiciones de negocio (20/10/2026)

- **Productos: vienen de PalJet** vía el Samaco Connector (otro equipo; doc en Drive "9. Ecommerce", documentos 01-04). El connector crea el producto (título base, SKU = código de artículo, precio, stock, marca = vendor, rubro = tipo de producto) y después solo actualiza precio y stock. Tiene que publicarlo en el canal **Headless**, si no la Storefront API no lo ve.
- **Fotos y descripciones: las carga Pinta en Shopify.** El connector nunca las pisa. Carga masiva posible por Admin API con `scripts/shopify-admin.mjs` (app "Sitio Samaco (Claude)", credenciales en `.env.local`).
- **Categorías:** colecciones automáticas por tipo de producto (rubro de PalJet), enlazadas en el menú "Categorías sitio".
- **Pagos: todo por Mobbex** (app de Shopify; recomendada "Mobbex Transparent"). Cuotas, promos y descuentos se configuran en la consola de Mobbex: lo que muestra `src/financiacion/data.ts` tiene que coincidir.
- **(Reemplazado por el checkout propio, ver sección abajo; queda como referencia del flujo anterior.)** **15% OFF por transferencia o efectivo: app Scala Discounts** (Shopify no descuenta por medio de pago). El carrito tiene dos botones de pago: "Pagar con transferencia o efectivo" manda el atributo `_scaladiscount=1` y el checkout aplica el 15% y muestra solo Depósito Bancario y Efectivo en sucursal; "Pagar con tarjeta" entra a precio de lista y Scala oculta los medios manuales (opción "Ocultar los métodos…" del descuento), así que solo queda tarjeta (Mobbex, que aplica sus propios descuentos de 1 pago). Para cambiar de medio el cliente vuelve al carrito: el logo del checkout y `/cart` de `checkout.samaco.com.ar` redirigen (tema Horizon, `layout/theme.liquid`) a `tienda.samaco.com.ar/?carrito`, que abre el carrito. Cada vez que se guarda el descuento en Scala tarda ~1 min en volver a aplicarse. El "1" es el id del descuento en Scala (`ATRIBUTO_DESCUENTO_SCALA` en `src/lib/facturacion.ts`).
- **Datos de facturación:** (ahora se piden en `/pagar`, no en el carrito) se pedían en el carrito antes de "Ir a pagar", plegados por defecto (`FormFacturacion` en `App.tsx`, validación en `src/lib/facturacion.ts`). **Solo lo que el checkout de Shopify no pide** (mail, teléfono y envío los pide el checkout; no duplicarlos): consumidor final → DNI; Factura A → CUIT (con dígito verificador), razón social y domicilio fiscal. Viajan como atributos del carrito y quedan en el pedido como note attributes: `tipo_factura`, `dni` o `cuit`, `razon_social`, `domicilio_fiscal`, `localidad`, `provincia`, `codigo_postal`. **Nombres pendientes de confirmar con el equipo del connector**; si piden otros, cambiar `aAtributos()`.

## Cerámicos y porcelanatos: precio por m², venta por caja

- PalJet manda **precio y stock por m²**; se vende por caja entera. Los m² por caja salen del nombre, `(CJ2.16)`, o del metafield `samaco.m2_por_caja` del producto, que gana (sirve para corregir). Todo en `src/lib/caja.ts`, que usan el sitio y la API.
- `Product.price`, `cashPrice` y `listPrice` son **de la caja**; en pantalla se muestran por m² con `porM2()`. La cantidad del carrito son cajas.
- `crear` recalcula el precio de la caja, controla el stock en cajas y rechaza (409) si el subtotal no coincide con el que vio el cliente. El envío se cotiza por m². Cada renglón del pedido lleva `Cajas`, `m2_por_caja` y `m2_total`.
- Ficha: m² → cajas (`src/catalogo/Cajas.tsx`). Calculadora, pestaña Pisos: elige un producto real.

## Árbol de categorías (`scripts/categorias.mjs`)

- 7 categorías más Ofertas. **Categoría** = colección automática por tipo de producto (rubro); **subcategoría** = colección automática por la etiqueta `sub:<handle>`, que pone el script según el nombre. Sin opciones solo lista; con `--aplicar` escribe. **Correrlo de nuevo cuando entren productos nuevos**: sin la etiqueta quedan en la categoría pero en ninguna subcategoría. "Obra gruesa" conserva el handle `construccion` (era "Construcción").
- **Activo en la tienda desde el 2026-12-16.** Una colección nueva nace sin publicar: hay que publicarla en el canal Headless (a mano, la app no tiene `write_publications`) y enlazarla en el menú "Categorias sitio". Las manuales viejas quedaron como `griferia-anterior`, `sanitarios-anterior`, `instalaciones-anterior` y `revestiminetos`, sin uso.
- El sitio y el sitemap ocultan las categorías sin productos activos (salvo Ofertas): aparecen solas al activar productos.
- Los nombres de categorías y subcategorías no se pueden repetir: el front las busca por nombre.

## Regla de stock: agotado = borrador (2026-12-16)

- **Política de Samaco:** un producto activo que se queda sin stock pasa a borrador. En cerámicos, "sin stock" es menos de una caja entera. Nunca activar un producto sin stock.
- Lo hace `api/_lib/stock.ts` con el tag `sin-stock-auto`; al volver el stock se activa solo y pierde el tag (`VUELVE_SOLO`). Los borradores sin ese tag no se tocan. Para que un agotado no vuelva: sacarle el tag.
- Lo disparan los avisos de Shopify `variants/out_of_stock` y `variants/in_stock` (a `/api/checkout/webhook`, firmados; se crean con `scripts/stock-setup.mjs --aplicar`, con el sitio ya publicado), cada pedido del checkout y una revisión diaria (cron de `vercel.json`, 6:00 de Argentina).
- Si un pedido pagado no se puede crear con sus variantes, se crea con los productos como texto y el tag `revisar-productos` (no descuenta stock).

## Listados largos

- Sin `limit`, `getProducts` trae el listado completo en tandas de 250 (tope 10.000) y avisa lo que va llegando (`parcial` en los hooks). `searchProducts(q, Infinity)` hace lo mismo.
- Las tarjetas se dibujan de a 24 (`useTandas` y `VerMas` en `App.tsx`).
- Los productos de un listado **no traen** descripción, características ni galería (`LIST_FIELDS`); la ficha pide el producto completo.
- Filtro de precio con el tope al máximo ($700.000) = sin tope.

## Marcas (`src/lib/marcas.ts`, `src/catalogo/Marcas.tsx`)

- "Marcas" en el menú y `/marcas` muestran solo las que tienen productos activos. `nombreMarca()` pasa el proveedor de PalJet al nombre comercial ("CANTERAS CERRO NEGRO" → "Cerro Negro"); los alias de las que tienen logo están en `src/contenido/marcas.ts`. Ahí también se excluyen los que no son marca (GENERICO, PRUEBA…).
- `/marcas`: las 12 con más productos con logo ("Destacadas") y, si hay más de 12, la lista A-Z en texto. No hace falta logo para todas.
- `fueraDeCinta` en `MARCAS`: el logo se usa en el catálogo pero no en "Marcas líderes" de la home.
- Logo nuevo: `public/marcas/*.webp` + `MARCAS`, o metaobjeto "Marca" en Shopify con el nombre comercial.

## Familias: un producto con selector de color y medida

- PalJet manda un producto por cada color y medida. **En Shopify siguen separados** (fusionarlos como variantes rompería el connector); el sitio los junta en una tarjeta por familia ("Desde $…", "Elegir opciones") y la ficha tiene el selector (`src/catalogo/Opciones.tsx`).
- Los datos son tres metafields de producto: `samaco.familia`, `samaco.color` y `samaco.medida`. Los carga `scripts/familias.mjs` con reglas por nombre: sin opciones solo genera `docs/familias-productos.md`; con `--aplicar` escribe en Shopify. **Correrlo de nuevo cuando entren productos nuevos** y agregar reglas ahí para más familias.
- Lógica en `src/lib/familia.ts`. Shopify no busca por metafield: los hermanos se buscan por título con las palabras del nombre de la familia (de 3 letras o más), que **tienen que estar en el nombre de todos sus productos** (el script lo controla). La búsqueda respeta acentos y ñ ("banera" no encuentra "Bañera"). Lo que va después de ` · ` en el nombre de la familia no se busca: sirve para separar dos familias con el mismo nombre (ej. `Reja Casal con Marco para Piso · Liviana` y `· Pesada`).
- Selector: hasta 4 opciones son botones; con más, un desplegable (`MAX_BOTONES` en `Opciones.tsx`).
- `getProducts` y `searchProducts` devuelven tarjetas agrupadas (`product.grupo`); para la lista sin agrupar, `{ agrupar: false }`. Al carrito, favoritos y pedido siempre va el producto puntual.

## Filtro "Acabado" y productos relacionados

- **Acabado** (`src/lib/acabado.ts`): se lee del nombre según la subcategoría (metal en grifería, color en sanitarios). El filtro aparece solo donde hay al menos dos y la mayoría de los nombres lo dice; en pisos no, porque 7 de cada 10 porcelanatos no aclaran si son pulidos.
- **Relacionados de la ficha** (`src/lib/relacionados.ts`): "Completá tu compra" (qué subcategoría completa a cuál, en `COMPLEMENTOS`; prioriza misma línea, marca y acabado) y "Productos similares" (mismo tipo y precio parecido). Los complementarios cargados a mano en la app Search & Discovery de Shopify van primero. Usan el tag `sub:…` del producto.

## Orden de los productos

- **Orden comercial** según `docs/orden-productos.md` (competidores relevados el 29/12/2026): ventas del sitio, demanda (líneas que los competidores ponen primero), precio contra la competencia, stock, precio de entrada/medio y marca; complementos y tornillería al final.
- **El precio contra la competencia solo suma, nunca resta** (Samaco, 29/12/2026): FV y algunas cerámicas salen más caras al contado, pero Samaco tiene la mejor financiación del mercado.
- Faltan las ventas y el margen de PalJet: cuando lleguen, sumarlos al puntaje (pesan más que todo lo demás).
- `scripts/orden-productos.mjs` (sin opciones solo genera `docs/orden-productos-lista.md`; con `--aplicar` pone las colecciones en **orden manual** y carga el metafield `samaco.orden`, que ordena el catálogo completo en `shopify.ts`). Las categorías salen en el orden manual de su colección. **Correrlo de nuevo cuando se activen productos** (lo nuevo queda al final).

## Checkout propio (Mobbex) — reemplaza al de Shopify (2026-12-15)

Decidido por Samaco: el checkout de Shopify no puede mostrar el total con el descuento/interés de cada plan de cuotas de Mobbex, así que el pago es propio. **Esto reemplaza la regla anterior de "checkout de Shopify intocable".** Shopify sigue siendo catálogo, precios, stock y registro de pedidos.

- Carrito (un solo botón "Pagar") → `/pagar` (`src/checkout/PagarView.tsx`): datos y facturación (DNI o Factura A) → entrega (retiro en sucursal o envío) → medio de pago (transferencia 15% OFF, tarjeta, o efectivo 15% OFF solo con retiro). El total cambia según lo elegido.
- **Envío: propio de Samaco y por km** (definido el 16/12/2026, `costoEnvio` en `src/lib/entrega.ts`): $2.000 por km desde el primero; con compras desde $900.000 (precio de lista, antes del 15%) los primeros 25 km son gratis y se cobran los que pasen. Lo calculan igual la pantalla y `crear`, que rechaza (409) si no coincide. **Ningún descuento se aplica al envío, sea del medio que sea** (Samaco, 16/12/2026). Como Mobbex descuenta sobre todo lo que se le manda, con tarjeta y envío pago el plan se elige en `/pagar` (planes leídos de Mobbex) y `crear` abre la ventana solo con ese plan y un monto aumentado para que, al descontar, el envío quede entero (`src/lib/planes.ts`). El interés de las cuotas fijas sí corre sobre el total. **Las tarifas de Shopify ya no se usan.** Si cambia la regla: las constantes de `entrega.ts` y la cinta superior (Shopify, `samaco_sitio`).
- **Solo se entrega en la provincia de Mendoza** (`entregaEnZona`: provincia + código postal 5500-5699; lo controlan la pantalla y `crear`). Retirar en sucursal y facturar a otra provincia sí se puede.
- **Dirección de envío:** calle y número por separado, departamento (los 18) y localidad de lista (si falta, el cliente elige la más cercana). `src/lib/mendoza.ts` lo genera `scripts/mendoza-localidades.mjs` con los km por ruta, solo de ida, desde la sucursal de despacho más cerca (Casa Central o Luján) hasta el centro de la localidad. El código postal precargado es el de la cabecera del departamento. El pedido lleva `departamento_entrega` y `distancia_km`.
- **Tarjeta:** `POST /api/checkout/crear` relee los precios de Shopify (nunca confía en el navegador), crea el pago en Mobbex (`api/_lib/mobbex.ts`, API `POST /p/checkout`) y abre su ventana **sobre la página** (modo embebido, `src/checkout/mobbex.ts`), donde el cliente elige tarjeta y cuotas y ve el total final. El modo Transparent (formulario propio) exige certificación PCI DSS y habilitación de Mobbex. Al cerrarse la ventana se consulta el estado al servidor y se va a `/pagar/resultado?p=…`; el webhook (`/api/checkout/webhook`) y esa página consultan el estado real a Mobbex y crean el pedido ya pagado en Shopify (`orderCreate`, `api/_lib/pedido.ts`, idempotente por tag `mbx-<ref>`). Si el plan tuvo descuento va como descuento del pedido; si tuvo interés, como línea "Financiación …". El pedido pendiente viaja firmado (HMAC con `MOBBEX_ACCESS_TOKEN`) en la URL del webhook: no hay base de datos.
- **Transferencia/efectivo:** precio de contado (metafield `samaco.precio_contado`, o 15% OFF); se crea el pedido como PENDIENTE y se muestran los datos de pago (`TRANSFERENCIA_DATOS`). Samaco lo marca pagado en Shopify al recibir la plata.
- **Variables de entorno (solo servidor, sin `VITE_`):** `MOBBEX_API_KEY` (header x-api-key; es la API Key de la app "Samaco Checkout", NO la "clave pública/privada" del panel), `MOBBEX_ACCESS_TOKEN`, `MOBBEX_LIVE=1` (sin esto TODO corre en modo prueba: Mobbex con `test:true` y pedidos de Shopify marcados como test), `TRANSFERENCIA_DATOS` (texto con CBU/alias), `CHECKOUT_ORIGEN` (solo para probar en local: Mobbex rechaza `localhost`).
- **Cupones (`api/_lib/cupones.ts`, lista `CUPONES`; cuenta en `src/lib/cupon.ts`):** se escriben en `/pagar`, en "Tu pedido". `SAMACOWEB`: 10% sobre los productos (después del 15% de contado y antes del plan de cuotas), nunca sobre el envío, hasta el 15/01/2027 inclusive. Un uso por persona, controlado por email y por DNI/CUIT (hasheados, en notas privadas de la app); si el pedido se cancela, se puede volver a usar. Con tarjeta se anota al cobrarse: si alguien paga dos veces a la vez, el segundo pedido sale con el tag `cupon-repetido`. Los pedidos llevan el tag `cupon-<CÓDIGO>` y el atributo `cupon`. Para cambiar la fecha o sumar otro cupón se edita la lista y se publica el sitio.
- **Stock:** `crear` rechaza (409) productos inactivos o sin stock suficiente antes de cobrar. Es el stock total de Shopify, no el de cada sucursal (la app no tiene `read_locations`). Si se agota mientras el cliente paga, el pedido se crea igual con el tag `sin-stock` (stock negativo): Samaco tiene que resolverlo con el cliente.
- **Un solo pedido por pago:** `api/_lib/candado.ts` (metafield de la app escrito "solo si no existe", atómico). Buscar por tag no alcanza: Shopify tarda en indexar. Las transferencias usan el `intento` (uuid) del navegador.
- **Sucursal de retiro obligatoria** (`src/lib/sucursales.ts`, única lista para el sitio y la API). En el pedido: atributos `sucursal_retiro`, `contacto`, `email`, `telefono`. Si Shopify rechaza el teléfono o el email de un pedido ya pagado, se crea sin ese campo (tag `revisar-contacto` si fue el email).
- **`MOBBEX_LIVE=1` se activa junto con el pase a `main`**, nunca después: sin esa variable los clientes reales harían pagos y pedidos de prueba.
- La app Shopify "Sitio Samaco (Claude)" necesita `write_orders` (ya concedido).
- Pendiente: probar el cobro completo con tarjeta de prueba, pasar a producción (`MOBBEX_LIVE=1`), que el connector acepte los pedidos creados por API (tags `checkout-propio`, `mbx-*`), costos de envío (hoy solo retiro), descuentos automáticos del Círculo, carrito abandonado.

## Pendiente de definir

- **Árbol de categorías**: se va a rehacer más adelante con Samaco. Samaco **no vende Herramientas** (la categoría está en el mock y en el menú; sacarla al rehacer el árbol). Mantener: categoría Ofertas y las cucardas de producto (Nuevo / % OFF).
- **Promociones**: se renuevan cada mes; cuando Samaco cambie condiciones, editarlas en Shopify (metaobjeto "Promoción de pago").

- Tienda Shopify (dominio `*.myshopify.com`) y token de Storefront API.
- Quién arma la sync Paljet → Shopify y con qué documentación de la API de Paljet.
- Cómo modelar en Shopify los precios débito/transferencia y cuotas, los kits y los datos de la calculadora (metafields).

## Lanzamiento (17/12/2026)

- **Banners de la home:** diseño "Imagen completa" de `samaco_banner` (en Productos, 1° escritorio 2000×778 y 2° celular 1155×1362; todo el banner es un link a la categoría). Hoy son 5, en este orden: grifería, 9 cuotas, pisos, sanitarios y financiación de diciembre (este último con fin 31/12/2026, "Termina en una fecha"). Respaldo en `public/banners/lanzamiento/` y `BANNERS` (`src/contenido/index.tsx`). Antes de publicar uno de promo, controlar que coincida con la promo vigente de "Promoción de pago". Los banners viejos quedaron ocultos en Shopify.
- **Calculadora de materiales:** genérica, sin marcas. Solo recomienda productos si la categoría del cálculo tiene productos publicados (se busca por nombre en el menú); si no, ofrece pedir el presupuesto por WhatsApp con la lista calculada.
- **Política de seguridad (CSP en `vercel.json`):** bloquea cualquier dominio que no esté en la lista, también los de las etiquetas, y no avisa: los datos simplemente no llegan. Al sumar o cambiar una etiqueta, probar en `www.samaco.com.ar` que no haya errores de "Content Security Policy" en la consola. Ojo: `*.analytics.google.com` no incluye `analytics.google.com` (GA4 manda ahí), y el píxel de Meta necesita `www.facebook.com` en `connect-src`, `img-src`, `form-action` y `frame-src`.
- **Medición, verificado el 21/12 en producción:** GA4 recibe `page_view`, `view_item` y `add_to_cart`, y Meta las páginas vistas. Falta probar `begin_checkout` y `purchase` con un pago real. El contenedor de Tag Manager también manda visitas a otra propiedad, `G-X7PHBY53KY`, que no es la del pedido: definir con quien administra el GTM si se saca.
- **Probar el build de producción en local:** configuración `build-produccion` de `.claude/launch.json` (puerto 3011, `npm run build` antes). En `npm run dev` React corre en modo estricto y los efectos se ejecutan dos veces, así que los eventos de medición aparecen duplicados: no es un error.
- **Círculo de Profesionales en "Próximamente":** `CIRCULO_ABIERTO = false` en `src/profesionales/Proximamente.tsx` hace que todas las páginas de `/CPS` muestren esa pantalla. Para abrirlo, pasarlo a `true`.
