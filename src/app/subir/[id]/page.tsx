/**
 * La página mínima de subida (O4): la persona abre el enlace que le dio su IA,
 * elige el archivo y lo sube. Exige sesión y que la subida sea suya.
 */

import { ACEPTA } from "../../../casos-uso/documentos/documentos.ts";
import { subidaPropia } from "../../../server/subidas.ts";
import { Marco } from "../../_ui/marco.tsx";
import { sesionExigida } from "../../(auth)/sesion-actual.ts";
import { SubidaDeArchivo } from "./subida-de-archivo.tsx";

type Props = {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Subir({ params, searchParams }: Props) {
  const sesion = await sesionExigida();
  const { id } = await params;
  const { t } = await searchParams;
  const token = typeof t === "string" ? t : "";
  const subida = await subidaPropia(String(sesion.usuario.id), id);
  const vigente =
    subida !== null &&
    subida.estado === "pendiente" &&
    subida.expiraEn.getTime() > Date.now();
  return (
    <Marco email={sesion.usuario.email} rol={sesion.usuario.rol}>
      <div className="mx-auto max-w-xl p-6">
        <h1 className="mb-4 text-xl font-semibold text-texto">Subir archivo</h1>
        {vigente ? (
          <SubidaDeArchivo
            id={id}
            token={token}
            nombre={subida.nombre}
            tamano={subida.tamanoDeclarado}
            acepta={ACEPTA}
          />
        ) : (
          <p className="text-texto-2">
            Este enlace no existe, venció o ya se usó. Pedile a tu IA uno nuevo.
          </p>
        )}
      </div>
    </Marco>
  );
}
