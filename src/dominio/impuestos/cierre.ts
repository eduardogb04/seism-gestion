export type Faltante = {
  readonly motivo: string;
  readonly texto: string;
  readonly enlace: string;
  readonly referencia?: string;
};

export function armarFaltantes(
  ...grupos: readonly (readonly Faltante[])[]
): Faltante[] {
  const unicos = new Map<string, Faltante>();
  for (const grupo of grupos) {
    for (const item of grupo) {
      const clave = `${item.motivo}\n${item.referencia ?? item.enlace}`;
      if (!unicos.has(clave)) unicos.set(clave, item);
    }
  }
  return [...unicos.values()];
}

function parteSegura(texto: string | null, vacio: string): string {
  return (
    (texto ?? "")
      .trim()
      .replace(/[^\p{L}\p{N} ._-]+/gu, "_")
      .slice(0, 60)
      .replace(/[. ]+$/, "") || vacio
  );
}

export function nombreDeComprobante({
  fecha,
  tipo,
  contraparte,
  numero,
  nombre,
}: {
  readonly fecha: string;
  readonly tipo: string;
  readonly contraparte: string;
  readonly numero: string | null;
  readonly nombre: string;
}): string {
  const extension = /\.[a-z0-9]{1,12}$/i.exec(nombre)?.[0].toLowerCase() ?? "";
  return (
    [
      parteSegura(fecha, "sin fecha"),
      parteSegura(tipo, "comprobante"),
      parteSegura(contraparte, "sin contraparte"),
      parteSegura(numero, "sin número"),
    ].join("_") + extension
  );
}
