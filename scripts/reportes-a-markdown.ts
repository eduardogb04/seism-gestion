/**
 * `npm run reportes` (R16): baja los reportes nuevos, vistos y en curso a un
 * archivo `reportes-AAAA-MM-DD.md`, con las capturas en una carpeta al lado
 * (`reportes-AAAA-MM-DD/`), para leerlos y proponer arreglos en tandas. Usa la
 * `DATABASE_URL` y el almacén del entorno (en el VPS, por SSH; en local, el
 * `.env`). Solo lee: no cambia el estado de nada.
 */

import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { crearClientePrisma } from "../src/adaptadores/prisma/cliente.ts";
import {
  ETIQUETA_DE_ESTADO,
  ETIQUETA_DE_TIPO,
  ETIQUETA_DE_URGENCIA,
  esEstado,
  esTipo,
  esUrgencia,
  limpiarContexto,
} from "../src/dominio/reportes/reportes.ts";
import { crearAlmacenDocumentos } from "../src/infraestructura/arranque/almacen.ts";
import { exigirEntornoValido } from "../src/infraestructura/entorno.ts";
import { referenciaDesde } from "../src/puertos/almacen-documentos.ts";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

const entorno = exigirEntornoValido("reportes");
const prisma = crearClientePrisma(entorno.DATABASE_URL);
const almacen = crearAlmacenDocumentos(entorno);

const zona = { timeZone: "America/Argentina/Buenos_Aires" } as const;
const hoy = new Intl.DateTimeFormat("en-CA", zona).format(new Date());
const archivo = `reportes-${hoy}.md`;
const carpeta = `reportes-${hoy}`;

try {
  const reportes = await prisma.reporte.findMany({
    where: {
      eliminadoEn: null,
      estado: { in: ["nuevo", "visto", "en_curso"] },
    },
    include: { usuario: true, captura: true },
    orderBy: { creadoEn: "asc" },
  });
  const lineas: string[] = [
    `# Reportes al ${hoy}`,
    "",
    `${reportes.length} pendientes (nuevos, vistos y en curso).`,
    "",
  ];
  await mkdir(path.join(carpeta, "capturas"), { recursive: true });
  for (const r of reportes) {
    const contexto = limpiarContexto(r.contexto);
    const fecha = new Intl.DateTimeFormat("es-AR", {
      ...zona,
      dateStyle: "short",
      timeStyle: "short",
    }).format(r.creadoEn);
    const tipo = esTipo(r.tipo) ? ETIQUETA_DE_TIPO[r.tipo] : r.tipo;
    const estado = esEstado(r.estado) ? ETIQUETA_DE_ESTADO[r.estado] : r.estado;
    const urgencia =
      r.urgencia !== null && esUrgencia(r.urgencia)
        ? ` · ${ETIQUETA_DE_URGENCIA[r.urgencia]}`
        : "";
    lineas.push(
      `## ${r.id.slice(0, 8)} · ${tipo}${urgencia} · ${estado}`,
      "",
      `- Quién y cuándo: ${r.usuario.nombre ?? r.usuario.email}, ${fecha}`,
      `- Pantalla: ${r.tituloPantalla} (\`${r.ruta}\`)`,
      `- Navegador: ${contexto.navegador} · ${contexto.sistema} · ${
        contexto.celular ? "celular" : "escritorio"
      } · ${contexto.pantalla} · tema ${contexto.tema}`,
      `- Versión: ${contexto.version || "sin dato"}`,
    );
    if (contexto.codigoDeError !== null) {
      lineas.push(`- Código de error: ${contexto.codigoDeError}`);
    }
    if (contexto.errores.length > 0) {
      lineas.push("- Errores del navegador:");
      for (const e of contexto.errores) {
        lineas.push(`  - ${e.mensaje} (${e.donde})`);
      }
    }
    lineas.push("", ...r.texto.split("\n").map((l) => `> ${l}`), "");
    if (r.respuesta !== null) {
      lineas.push(`Respuesta: ${r.respuesta}`, "");
    }
    if (r.captura !== null) {
      try {
        const bytes = await almacen.leer(referenciaDe(r.captura.referencia));
        const extension = r.captura.tipoMime === "image/png" ? "png" : "jpg";
        const nombre = `${r.id}.${extension}`;
        await writeFile(path.join(carpeta, "capturas", nombre), bytes);
        lineas.push(`![Captura](${carpeta}/capturas/${nombre})`, "");
      } catch {
        lineas.push("(La captura no está en el almacén.)", "");
      }
    }
  }
  await writeFile(archivo, `${lineas.join("\n")}\n`);
  process.stdout.write(
    `reportes: ${reportes.length} reportes en ${archivo} (capturas en ${carpeta}/capturas).\n`,
  );
} finally {
  await prisma.$disconnect();
}

function referenciaDe(referencia: string) {
  return referenciaDesde(referencia);
}
