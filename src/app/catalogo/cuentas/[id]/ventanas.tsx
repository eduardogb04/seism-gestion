import type { ReactNode } from "react";
import type {
  CampoAbm,
  Escrito,
} from "../../../../casos-uso/abm/definicion.ts";
import type { RegistroBancario } from "../../../../server/bancos/lecturas.ts";
import { CLASE_MOVIMIENTO } from "../../../../server/bancos/lecturas.ts";
import { montoDe } from "../../../_plata/importes-escritos.ts";
import { FormularioAbm } from "../../../_ui/formulario-abm.tsx";
import { Ventana } from "../../../_ui/ventana.tsx";
import { guardarEnCuenta, procesarExtracto } from "./acciones.ts";
import type { DatosConciliacion } from "./conciliar.tsx";
import { ImportarExtracto } from "./importar.tsx";
import { Abrir, Cifra, diaDePantalla } from "./presentacion.tsx";
import type { ComandoBancos } from "./tipos.ts";

type Campos = readonly (readonly [string, CampoAbm])[];
type Linea = DatosConciliacion["banco"][number];

const campoFecha = (etiqueta: string): CampoAbm => ({
  tipo: "fecha",
  etiqueta,
});
const campoMonto = (etiqueta: string, opcional = false): CampoAbm => ({
  tipo: "texto",
  etiqueta,
  ...(opcional ? { opcional: true } : {}),
});
const motivo = (opcional = false): CampoAbm => ({
  tipo: "texto",
  etiqueta: "Motivo",
  ...(opcional ? { opcional: true } : {}),
});
const sentido: CampoAbm = {
  tipo: "opcion",
  etiqueta: "En esta cuenta",
  opciones: [
    { valor: "entrada", etiqueta: "Entra plata" },
    { valor: "salida", etiqueta: "Sale plata" },
  ],
};

export function VentanasDeCuenta({
  cuenta,
  consulta,
  tipo,
  item,
  linea,
  registro,
  grupoDisponible,
  otras,
  inicial,
  hoy,
  puede,
  admin,
}: {
  readonly cuenta: {
    readonly id: string;
    readonly moneda: string;
    readonly activa: boolean;
  };
  readonly consulta: string;
  readonly tipo?: string | undefined;
  readonly item?: string | undefined;
  readonly linea?: Linea | undefined;
  readonly registro?: RegistroBancario | undefined;
  readonly grupoDisponible: boolean;
  readonly otras: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly moneda: string;
  }[];
  readonly inicial: {
    readonly fecha: string;
    readonly centavos: bigint;
  } | null;
  readonly hoy: string;
  readonly puede: boolean;
  readonly admin: boolean;
}) {
  const cuentaId = cuenta.id;
  const ruta = `/catalogo/cuentas/${cuentaId}?${consulta}`;
  const soloAbrir = (ventana: string, id: string) =>
    `${ruta}&ventana=${ventana}&item=${id}`;
  const formulario = (
    titulo: string,
    comando: ComandoBancos,
    campos: Campos,
    escrito: Escrito,
    enviar: string,
    texto?: ReactNode,
    peligro = false,
  ) => (
    <Ventana titulo={titulo} rutaAlCerrar={ruta}>
      {texto}
      <FormularioAbm
        accion={guardarEnCuenta.bind(null, cuentaId, consulta, comando)}
        inicial={{ escrito, errores: {} }}
        campos={campos}
        elegibles={{
          otraCuentaId: otras.map((c) => ({
            valor: c.id,
            texto: `${c.nombre} · ${c.moneda}`,
          })),
        }}
        enviar={{ texto: enviar, variante: peligro ? "peligro" : "primario" }}
        rutaAlCancelar={ruta}
      />
    </Ventana>
  );

  if ((tipo === "ver" || tipo === "anular") && registro !== undefined) {
    const puedeAnular = puede && (registro.clase !== "ajuste" || admin);
    const detalle = (
      <div className="flex flex-col gap-2">
        <p className="m-0 break-words">{registro.concepto}</p>
        <p className="m-0 text-sm text-texto-3">
          {diaDePantalla(registro.fecha)} ·{" "}
          <Cifra centavos={registro.centavos} moneda={registro.moneda} />
        </p>
        {registro.cambio === null ? null : (
          <p className="m-0 text-sm text-texto-3">
            Cambio efectivo {registro.cambio}
          </p>
        )}
      </div>
    );
    if (tipo === "anular" && puedeAnular)
      return formulario(
        "Anular movimiento",
        { tipo: "anular", id: registro.origenId },
        [],
        {},
        "Anular movimiento",
        detalle,
        true,
      );
    return (
      <Ventana titulo="Movimiento de cuenta" rutaAlCerrar={ruta}>
        {detalle}
        {puedeAnular ? (
          <Abrir href={soloAbrir("anular", registro.origenId)}>
            Anular movimiento
          </Abrir>
        ) : null}
      </Ventana>
    );
  }
  if (!puede) return null;
  if (tipo === "importar") {
    return (
      <Ventana titulo="Importar extracto" rutaAlCerrar={ruta}>
        <ImportarExtracto accion={procesarExtracto.bind(null, cuentaId)} />
      </Ventana>
    );
  }
  if (tipo === "saldo" && admin) {
    return formulario(
      "Saldo inicial del libro",
      { tipo: "saldo" },
      [
        ["fecha", campoFecha("Fecha de cierre")],
        ["importe", campoMonto(`Saldo al cierre en ${cuenta.moneda}`)],
      ],
      {
        fecha: inicial?.fecha ?? hoy,
        importe: inicial === null ? "" : montoDe(inicial.centavos),
      },
      "Guardar saldo inicial",
      <div className="space-y-2 text-sm text-texto-3">
        <p>
          Partí del saldo del banco, restá los cheques emitidos que todavía no
          se debitaron y sumá los depósitos en tránsito.
        </p>
        <p>
          Si cambiás el saldo inicial, también cambia el control de los
          extractos ya conciliados.
        </p>
      </div>,
    );
  }
  if (tipo === "desconciliar" && item !== undefined && grupoDisponible) {
    return formulario(
      "Desconciliar grupo",
      { tipo: "desconciliar", id: item },
      [],
      {},
      "Desconciliar",
      <p>
        Las líneas vuelven a pendientes y los registros quedan disponibles para
        conciliar.
      </p>,
    );
  }
  if (
    linea !== undefined &&
    linea.estado === "posible_repetida" &&
    (tipo === "otra" || tipo === "descartar")
  ) {
    const titulo =
      tipo === "otra" ? "Es otra línea" : "Descartar línea repetida";
    return formulario(
      titulo,
      { tipo: "linea", id: linea.id, decision: tipo },
      [],
      {},
      titulo,
      <p className="break-words">{linea.descripcion}</p>,
      tipo === "descartar",
    );
  }
  if (
    linea !== undefined &&
    linea.estado === "pendiente" &&
    tipo === "ignorar"
  ) {
    return formulario(
      "Ignorar línea",
      { tipo: "linea", id: linea.id, decision: "ignorar" },
      [["motivo", motivo()]],
      {},
      "Ignorar",
      <p className="break-words">{linea.descripcion}</p>,
    );
  }

  const deLinea = tipo === "transferirLinea" || tipo === "socio";
  const transferencia = tipo === "transferir" || tipo === "transferirLinea";
  if (
    !cuenta.activa ||
    (deLinea && linea?.estado !== "pendiente") ||
    (!transferencia && tipo !== "movimiento" && tipo !== "socio")
  )
    return null;
  const opciones = [
    "aporte_socio",
    "retiro_socio",
    "interes",
    ...(admin ? ["ajuste"] : []),
  ];
  const campos: Campos = [
    ...(!deLinea && !transferencia
      ? [
          [
            "clase",
            {
              tipo: "opcion",
              etiqueta: "Clase",
              opciones: opciones.map((valor) => ({
                valor,
                etiqueta: CLASE_MOVIMIENTO[valor] ?? valor,
              })),
            },
          ] as const,
        ]
      : []),
    ...(!deLinea && (transferencia || admin)
      ? [["sentido", sentido] as const]
      : []),
    ["fecha", campoFecha("Fecha en esta cuenta")],
    ["importe", campoMonto(`Importe en ${cuenta.moneda}`)],
    ...(transferencia
      ? ([
          [
            "otraCuentaId",
            {
              tipo: "relacion",
              etiqueta: "Otra cuenta",
              entidad: "Cuenta",
              mostrar: "nombre",
              obligatoria: true,
            },
          ],
          ["fechaOtra", campoFecha("Fecha en la otra cuenta")],
          [
            "importeOtro",
            campoMonto("Importe en la otra cuenta (si cambia la moneda)", true),
          ],
        ] as const)
      : []),
    ["motivo", motivo(true)],
  ];
  const salida = (linea?.centavos ?? 0n) < 0n;
  const titulo = transferencia
    ? "Transferir"
    : tipo === "socio"
      ? salida
        ? "Registrar retiro de socio"
        : "Registrar aporte de socio"
      : "Movimiento de cuenta";
  const fijos: Escrito =
    transferencia || tipo === "socio"
      ? {
          clase: transferencia
            ? "transferencia"
            : salida
              ? "retiro_socio"
              : "aporte_socio",
          ...(deLinea ? { sentido: salida ? "salida" : "entrada" } : {}),
        }
      : {};
  return (
    <Ventana titulo={titulo} rutaAlCerrar={ruta}>
      {linea === undefined ? null : (
        <p className="break-words text-sm text-texto-3">{linea.descripcion}</p>
      )}
      {tipo === "movimiento" && admin ? (
        <p className="text-sm text-texto-3">
          Para un ajuste, indicá el sentido y escribí el motivo.
        </p>
      ) : null}
      <FormularioAbm
        accion={guardarEnCuenta.bind(null, cuentaId, consulta, {
          tipo: "movimiento",
          ...(linea === undefined ? {} : { lineaId: linea.id }),
        })}
        campos={campos}
        elegibles={{
          otraCuentaId: otras.map((c) => ({
            valor: c.id,
            texto: `${c.nombre} · ${c.moneda}`,
          })),
        }}
        inicial={{
          escrito: {
            fecha: linea?.fecha ?? hoy,
            fechaOtra: linea?.fecha ?? hoy,
            sentido: "salida",
            importe:
              linea === undefined
                ? ""
                : montoDe(salida ? -linea.centavos : linea.centavos),
            ...fijos,
          },
          errores: {},
        }}
        rutaAlCancelar={ruta}
        enviar={{
          texto: transferencia ? "Transferir" : "Registrar movimiento",
          variante: "primario",
        }}
      >
        {Object.entries(fijos).map(([nombre, valor]) => (
          <input key={nombre} type="hidden" name={nombre} value={valor} />
        ))}
      </FormularioAbm>
    </Ventana>
  );
}
