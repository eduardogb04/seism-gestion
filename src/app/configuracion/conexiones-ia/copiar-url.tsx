"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Boton } from "../../_ui/boton.tsx";

export function CopiarUrl({ url }: { readonly url: string }) {
  const [copiada, setCopiada] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-control border border-borde bg-superficie-2 px-3 py-2 text-[13px]">
        {url}
      </code>
      <Boton
        variante="secundario"
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(url).then(() => {
            setCopiada(true);
            setTimeout(() => setCopiada(false), 2000);
          });
        }}
      >
        {copiada ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copiada ? "Copiada" : "Copiar"}
      </Boton>
    </div>
  );
}
