// GET /robots.txt (vercel.json → /api/robots) — con el sitemap del dominio en el que se sirve.
// Búsquedas, ingreso y panel del Círculo no se rastrean (además llevan noindex, ver api/html.ts).
export async function GET(request: Request) {
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host;
  const proto = request.headers.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  const texto = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /buscar',
    'Disallow: /CPS/panel',
    'Disallow: /CPS/ingresar',
    'Disallow: /CPS/acceso',
    '',
    `Sitemap: ${proto}://${host}/sitemap.xml`,
    '',
  ].join('\n');
  return new Response(texto, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=86400' },
  });
}
