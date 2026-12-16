// Planes de tarjeta tal como están configurados en Mobbex. Los usan la pantalla de pago y la API.
//
// Ningún descuento se aplica al envío (definido por Samaco). Mobbex descuenta sobre todo lo que se le manda y no
// permite excluir una parte, así que se le manda el envío aumentado: al descontar, el envío queda en su valor exacto.

export interface PlanTarjeta {
  /** "<cuotas>:<porcentaje>": identifica al grupo de tarjetas con las mismas condiciones. */
  id: string;
  cuotas: number;
  /** Negativo = descuento; positivo = interés. */
  porcentaje: number;
  titulo: string;
  tarjetas: string[];
}

const centavos = (n: number) => Math.round(n * 100) / 100;

/** Lo que paga el cliente: el plan sobre los productos y el envío entero. El interés sí corre sobre todo lo financiado. */
export function totalConPlan(productos: number, envio: number, porcentaje: number): number {
  const factor = 1 + porcentaje / 100;
  return centavos(porcentaje < 0 ? productos * factor + envio : (productos + envio) * factor);
}

/** Lo que hay que mandarle a Mobbex para que, al aplicar el plan, se cobre totalConPlan(). */
export const montoParaMobbex = (productos: number, envio: number, porcentaje: number) =>
  centavos(porcentaje < 0 ? productos + envio / (1 + porcentaje / 100) : productos + envio);
