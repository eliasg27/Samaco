// Política de postventa que se muestra en /ayuda y /arrepentimiento.
// Aprobada el 16/12/2026. Cualquier cambio lo tiene que aprobar Samaco.
export const ARREPENTIMIENTO = [
  'Tenés 10 días corridos para arrepentirte de una compra hecha en la web. Se cuentan desde que recibís el producto.',
  'No hace falta que expliques el motivo y no tiene ningún costo: la devolución corre por nuestra cuenta.',
  'El producto tiene que estar sin usar ni instalar. Si podés, guardá el embalaje.',
  'Cuando lo recibimos, te devolvemos lo que pagaste por el mismo medio de pago.',
  'No se aplica a productos hechos o cortados a tu medida.',
];

export const POLITICA: { titulo: string; texto: string[] }[] = [
  { titulo: 'Me arrepentí de la compra', texto: ARREPENTIMIENTO },
  { titulo: 'Llegó roto, faltó algo o no es lo que pedí', texto: [
    'Revisá el pedido cuando lo recibís. Si algo está mal, avisanos cuanto antes y no lo instales.',
    'Contanos qué pasó en el formulario. Después te vamos a pedir fotos del producto y del embalaje.',
    'Si el error fue nuestro o se dañó en el envío, lo resolvemos sin costo para vos.',
  ] },
  { titulo: 'Quiero cambiar un producto', texto: [
    'Pedilo con el formulario y te confirmamos si hay stock de lo que necesitás.',
    'El producto tiene que estar sin usar, completo y en su embalaje.',
    'Si hay diferencia de precio, se paga o se devuelve según el caso.',
  ] },
  { titulo: 'Garantía', texto: [
    'Los productos nuevos tienen 6 meses de garantía legal desde la entrega. Algunas marcas dan más: lo ves en el manual o la caja.',
    'Guardá la factura: es tu comprobante para usar la garantía.',
    'La garantía no cubre daños por mala instalación o mal uso.',
  ] },
];
