import { crearClientePrisma } from "../../adaptadores/prisma/cliente.ts";
import { generarVencimientosFiscales } from "../../adaptadores/prisma/obligaciones.ts";
import { hoyISO } from "../../casos-uso/compartido/hoy.ts";
import { crearNombreProceso } from "../../dominio/compartido/actor.ts";
import { desplazarMes } from "../../dominio/impuestos/pesos.ts";
import { exigirEntornoValido } from "../entorno.ts";

export async function generarObligacionesDelMesAnterior(): Promise<void> {
  const proceso = crearNombreProceso("generar-obligaciones-fiscales");
  if (!proceso.ok) return;
  const entorno = exigirEntornoValido("el worker de obligaciones");
  const prisma = crearClientePrisma(entorno.DATABASE_URL);
  try {
    const ahora = new Date();
    const mes = hoyISO(ahora).slice(0, 7);
    await generarVencimientosFiscales(
      { tipo: "sistema", proceso: proceso.valor },
      prisma,
      ahora,
      { periodo: desplazarMes(mes, -1) },
    );
  } finally {
    await prisma.$disconnect();
  }
}
