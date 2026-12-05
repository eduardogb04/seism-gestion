"use client";

import { useRef, useState } from "react";
import { Boton } from "../../_ui/boton.tsx";

type Estado =
  | { readonly paso: "elegir" }
  | { readonly paso: "subiendo"; readonly avance: number }
  | { readonly paso: "listo" }
  | { readonly paso: "error"; readonly mensaje: string };

const megas = (bytes: number) =>
  `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;

export function SubidaDeArchivo({
  id,
  token,
  nombre,
  tamano,
  acepta,
}: {
  readonly id: string;
  readonly token: string;
  readonly nombre: string;
  readonly tamano: number;
  readonly acepta: string;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<Estado>({ paso: "elegir" });

  function subir() {
    const archivo = entrada.current?.files?.[0];
    if (archivo === undefined) {
      setEstado({ paso: "error", mensaje: "Elegí el archivo." });
      return;
    }
    const pedido = new XMLHttpRequest();
    pedido.open(
      "PUT",
      `/api/subidas/${encodeURIComponent(id)}?t=${encodeURIComponent(token)}`,
    );
    pedido.upload.onprogress = (evento) => {
      if (evento.lengthComputable) {
        setEstado({
          paso: "subiendo",
          avance: Math.round((evento.loaded / evento.total) * 100),
        });
      }
    };
    pedido.onload = () => {
      if (pedido.status >= 200 && pedido.status < 300) {
        setEstado({ paso: "listo" });
        return;
      }
      let mensaje = "No se pudo subir el archivo.";
      try {
        mensaje = JSON.parse(pedido.responseText).mensaje ?? mensaje;
      } catch {
        // Respuesta que no es JSON: queda el mensaje general.
      }
      setEstado({ paso: "error", mensaje });
    };
    pedido.onerror = () =>
      setEstado({ paso: "error", mensaje: "Se cortó la conexión." });
    setEstado({ paso: "subiendo", avance: 0 });
    pedido.send(archivo);
  }

  if (estado.paso === "listo") {
    return <p className="text-texto">Listo, ya podés volver a tu IA.</p>;
  }
  const subiendo = estado.paso === "subiendo";
  return (
    <div className="flex flex-col gap-4">
      <p className="text-texto-2">
        Esperamos <span className="text-texto">{nombre}</span> ({megas(tamano)}
        ).
      </p>
      <input
        ref={entrada}
        type="file"
        accept={acepta}
        disabled={subiendo}
        className="text-sm text-texto"
      />
      {subiendo ? (
        <progress value={estado.avance} max={100} className="w-full" />
      ) : null}
      {estado.paso === "error" ? (
        <p role="alert" className="text-peligro">
          {estado.mensaje}
        </p>
      ) : null}
      <div>
        <Boton variante="primario" cargando={subiendo} onClick={subir}>
          {subiendo ? `Subiendo… ${estado.avance}%` : "Subir"}
        </Boton>
      </div>
    </div>
  );
}
