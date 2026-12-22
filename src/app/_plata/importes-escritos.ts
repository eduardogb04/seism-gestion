/** Centavos a texto, sin la moneda. */

/** `1234567n` como `12.345,67`. */
export function montoDe(centavos: bigint): string {
  const negativo = centavos < 0n;
  const positivo = negativo ? -centavos : centavos;
  const enteros = (positivo / 100n)
    .toString()
    .replace(/\B(?=([0-9]{3})+$)/g, ".");
  const decimales = (positivo % 100n).toString().padStart(2, "0");
  return `${negativo ? "-" : ""}${enteros},${decimales}`;
}
