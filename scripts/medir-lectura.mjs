/**
 * Mide la lectura de comprobantes de punta a punta con un set ficticio y
 * realista: arma los comprobantes (PDF y «fotos»), los prepara con el mismo
 * código del navegador (`preparar-documento.ts`), los lee con el modelo real y
 * los cruza con el QR. Compara campo por campo con lo impreso.
 *
 *   node --env-file=.env scripts/medir-lectura.mjs [--modelos=a/b,c/d] [--solo=texto] [--tope=0.50] [--reales=carpeta] [--salida=carpeta]
 *
 * `--reales=carpeta` suma archivos propios: cada `x.pdf|png|jpg` con su `x.json`
 * (lo impreso: los campos de `caso` más `propio`, el CUIT del receptor). Esa
 * carpeta va SIEMPRE fuera del repo.
 *
 * Gasta plata de verdad (centavos): corta al llegar a `--tope` dólares por
 * corrida. No usa la base ni guarda nada fuera de `--salida`. Todos los
 * comprobantes son legítimos: un aviso de «no coinciden» es una falsa alarma.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import QRCode from "qrcode";
import { rolldown } from "rolldown";
import { crearIaOpenRouter } from "../src/adaptadores/ia-openrouter/ia-openrouter.ts";
import {
  ESQUEMA_JSON_COMPROBANTE,
  esquemaLecturaComprobante,
  INSTRUCCIONES_COMPROBANTE,
  lecturaDeComprobante,
  PEDIDO_COMPROBANTE,
  PERFIL_COMPROBANTE,
} from "../src/casos-uso/ia/lectura-comprobante.ts";
import { cruzarComprobante } from "../src/dominio/ia/cruce-comprobante.ts";
import { leerQrArca } from "../src/dominio/ia/qr-arca.ts";

const opcion = (nombre, defecto) =>
  process.argv
    .find((a) => a.startsWith(`--${nombre}=`))
    ?.slice(nombre.length + 3) ?? defecto;
const MODELOS = opcion("modelos", "openai/gpt-6-luna").split(",");
const SOLO = opcion("solo", "");
const TOPE = Number(opcion("tope", "0.50"));
const REALES = opcion("reales", "");
const PARALELO = Number(opcion("paralelo", "8"));
const SALIDA = resolve(opcion("salida", join(tmpdir(), "medir-lectura")));
mkdirSync(SALIDA, { recursive: true });

// ---------------------------------------------------------------- Datos ficticios

/** Un CUIT inventado (cuerpo 99…, que no se asigna) con dígito verificador válido. */
function cuit(prefijo, cuerpo) {
  const base = `${prefijo}${String(cuerpo).padStart(8, "0")}`;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const resto = pesos.reduce((s, p, i) => s + p * Number(base[i]), 0) % 11;
  if (resto === 1) {
    return cuit(prefijo, cuerpo + 1);
  }
  return `${base}${resto === 0 ? 0 : 11 - resto}`;
}
const SEISM = cuit("30", 99471836);
const conGuiones = (c) => `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}`;
const plata = (n, miles = true) =>
  n.toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: miles,
  });
const dmy = (f) => f.split("-").reverse().join("/");
const redondo = (n) => Math.round(n * 100) / 100;

const CODIGOS = {
  factura_a: [1, "A", "FACTURA"],
  nd_a: [2, "A", "NOTA DE DÉBITO"],
  nc_a: [3, "A", "NOTA DE CRÉDITO"],
  factura_b: [6, "B", "FACTURA"],
  factura_c: [11, "C", "FACTURA"],
};

/** `verdad`: lo impreso. `netos` por alícuota; el IVA y el total se calculan. */
function caso(nombre, datos) {
  const netos = Object.entries(datos.netos ?? {}).map(([alicuota, neto]) => ({
    alicuota,
    neto,
    iva: redondo((neto * Number(alicuota)) / 100),
  }));
  const extras = datos.extras ?? [];
  const total =
    datos.total ??
    redondo(
      netos.reduce((s, n) => s + n.neto + n.iva, 0) +
        extras.reduce((s, e) => s + e.importe, 0),
    );
  return {
    moneda: "ARS",
    codigo: CODIGOS[datos.tipo]?.[0],
    ...datos,
    nombre,
    netos,
    extras,
    total,
  };
}
const iibb = (jurisdiccion, texto, importe) => ({
  concepto: "percepcion_iibb",
  jurisdiccion,
  texto,
  importe,
});
const extra = (concepto, texto, importe) => ({ concepto, texto, importe });

const FERRETERIA = {
  emisor: "Bulonera del Oeste Ficticia S.R.L.",
  cuit: cuit("30", 99527419),
};
const CASOS = [
  caso("a-dos-alicuotas", {
    ...FERRETERIA,
    tipo: "factura_a",
    pv: 12,
    numero: 184739,
    fecha: "2026-11-06",
    vencimiento: "2026-12-06",
    netos: { 21: 487350.75, 10.5: 129480.2 },
    extras: [
      iibb("catamarca", "Per./Ret. de Ingresos Brutos Catamarca", 15420.77),
      extra("percepcion_iva", "Per./Ret. de IVA", 18504.93),
    ],
    foto: true,
  }),
  caso("a-telefonia-27", {
    diseno: "telefonia",
    emisor: "Comunicaciones Ficticias del Norte S.A.",
    cuit: cuit("30", 99281435),
    tipo: "factura_a",
    pv: 9963,
    numero: 9630862,
    fecha: "2026-11-21",
    vencimiento: "2026-12-10",
    netos: { 27: 68412.36, 21: 9835.4 },
    extras: [
      extra("percepcion_iva", "Percepción IVA RG 2408 3%", 2347.43),
      extra("impuestos_internos", "Impuestos internos", 1204.18),
    ],
    qrRoto: { fecha: "    -  -  ", moneda: "", ctz: 0 },
  }),
  caso("a-luz-27", {
    emisor: "Distribuidora Eléctrica Ficticia S.A.",
    cuit: cuit("30", 99611628),
    tipo: "factura_a",
    pv: 104,
    numero: 7718093,
    fecha: "2026-11-11",
    vencimiento: "2026-11-27",
    netos: { 27: 212876.54 },
    extras: [
      extra("percepcion_iva", "Percepción IVA RG 2408", 6386.3),
      iibb("catamarca", "Percepción Ingresos Brutos Catamarca", 5321.91),
      extra("otros", "Contribución municipal alumbrado", 12772.59),
    ],
  }),
  caso("a-combustible", {
    emisor: "Estación La Quebrada Ficticia S.A.",
    cuit: cuit("30", 99863154),
    tipo: "factura_a",
    pv: 21,
    numero: 56108,
    fecha: "2026-11-14",
    netos: { 21: 71655.37 },
    extras: [
      extra("no_gravado", "Imp. Combustibles Líquidos (ICL)", 13418.62),
      extra("no_gravado", "Imp. Dióxido de Carbono (IDC)", 822.41),
      extra("otros", "Tasa vial municipal", 1433.11),
    ],
    foto: true,
  }),
  caso("a-sin-miles", {
    emisor: "Alquiler de Equipos Ficticios S.A.S.",
    cuit: cuit("30", 99730286),
    tipo: "factura_a",
    pv: 3,
    numero: 2871,
    fecha: "2026-10-31",
    vencimiento: "2026-11-15",
    netos: { 21: 2130000 },
    sinMiles: true,
  }),
  caso("a-dolares", {
    emisor: "Instrumental Geotécnico Ficticio S.A.",
    cuit: cuit("30", 99314727),
    tipo: "factura_a",
    pv: 7,
    numero: 4416,
    fecha: "2026-11-18",
    vencimiento: "2026-12-18",
    moneda: "USD",
    cambio: 1487.5,
    netos: { 21: 3640, 10.5: 1275.5 },
  }),
  caso("a-varias-provincias", {
    emisor: "Mayorista de Seguridad Industrial Ficticio S.A.",
    cuit: cuit("30", 99836791),
    tipo: "factura_a",
    pv: 4021,
    numero: 338817,
    fecha: "2026-11-03",
    vencimiento: "2026-11-03",
    netos: { 21: 938276.18 },
    extras: [
      iibb("buenos_aires", "Percepción IIBB Buenos Aires", 14074.14),
      iibb("tucuman", "Percepción IIBB Tucumán", 28148.29),
      iibb("caba", "Percepción IIBB CABA", 9382.76),
    ],
  }),
  caso("a-exento-y-no-gravado", {
    emisor: "Seguros y Gestoría Ficticia S.A.",
    cuit: cuit("30", 99104946),
    tipo: "factura_a",
    pv: 55,
    numero: 90210,
    fecha: "2026-11-09",
    vencimiento: "2026-11-19",
    netos: { 21: 154320.1 },
    extras: [
      extra("exento", "Importe Op. Exentas", 41200),
      extra("no_gravado", "Importe Neto No Gravado", 8950.35),
    ],
  }),
  caso("m-factura", {
    ...FERRETERIA,
    cuit: cuit("30", 99805533),
    emisor: "Montajes Nuevos Ficticios S.A.S.",
    tipo: "factura_a",
    codigo: 51,
    letra: "M",
    pv: 1,
    numero: 14,
    fecha: "2026-11-20",
    vencimiento: "2026-11-30",
    netos: { 21: 350000 },
  }),
  caso("fce-mipyme", {
    emisor: "Pyme Metalúrgica Ficticia S.R.L.",
    cuit: cuit("33", 99419587),
    tipo: "factura_a",
    codigo: 201,
    titulo: "FACTURA DE CRÉDITO ELECTRÓNICA MiPyMEs (FCE)",
    pv: 6,
    numero: 733,
    fecha: "2026-11-12",
    vencimiento: "2027-01-11",
    netos: { 21: 4875600.4 },
  }),
  caso("nc-a", {
    ...FERRETERIA,
    tipo: "nc_a",
    pv: 12,
    numero: 9047,
    fecha: "2026-11-19",
    netos: { 21: 48735.08 },
    asociado: "Factura A 00012-00184739",
  }),
  caso("nd-a", {
    ...FERRETERIA,
    tipo: "nd_a",
    pv: 12,
    numero: 1066,
    fecha: "2026-11-23",
    vencimiento: "2026-12-03",
    netos: { 21: 7310.26 },
    asociado: "Factura A 00012-00184739",
  }),
  caso("b-transparencia", {
    emisor: "Hotel Cordillera Ficticio S.A.",
    cuit: cuit("30", 99177302),
    tipo: "factura_b",
    pv: 8,
    numero: 44410,
    fecha: "2026-11-16",
    total: 186340,
  }),
  caso("c-monotributo", {
    emisor: "ROMANO FICTICIA JULIA INÉS",
    cuit: cuit("27", 99446913),
    tipo: "factura_c",
    pv: 2,
    numero: 318,
    fecha: "2026-11-28",
    vencimiento: "2026-12-08",
    total: 645000,
    foto: true,
  }),
  caso("tique-factura-a", {
    diseno: "tique",
    emisor: "FERRETERIA EL TORNILLO FICTICIO SRL",
    cuit: cuit("30", 99226618),
    tipo: "tique_factura_a",
    codigo: 81,
    pv: 14,
    numero: 27735,
    fecha: "2026-11-25",
    netos: { 21: 38264.46 },
    foto: true,
  }),
  caso("exterior", {
    diseno: "exterior",
    emisor: "Fictional Cloud Hosting LLC",
    cuit: null,
    tipo: "factura_exterior",
    pv: null,
    numero: null,
    fecha: "2026-11-01",
    moneda: "USD",
    total: 84.7,
    sinQr: true,
  }),
];

// ---------------------------------------------------------------- Dibujo

const URL_QR = "https://www.arca.gob.ar/fe/qr/?p=";
async function qrDe(c) {
  if (c.sinQr) {
    return null;
  }
  const datos = {
    ver: 1,
    fecha: c.fecha,
    cuit: Number(c.cuit),
    ptoVta: c.pv,
    tipoCmp: c.codigo,
    nroCmp: c.numero,
    importe: c.total,
    moneda: c.moneda === "USD" ? "DOL" : "PES",
    ctz: c.cambio ?? 1,
    tipoDocRec: 80,
    nroDocRec: Number(SEISM),
    tipoCodAut: "E",
    codAut: 76458120937461,
    ...c.qrRoto,
  };
  return QRCode.toDataURL(
    URL_QR + Buffer.from(JSON.stringify(datos)).toString("base64"),
    { margin: 2, width: 600 },
  );
}

/** El otro QR de las facturas de servicios: el de pago. */
const qrDePago = () =>
  QRCode.toDataURL("https://pagos.example.test/qr/0420040000000", {
    margin: 2,
    width: 400,
  });

const pvDe = (c) => String(c.pv).padStart(5, "0");
const nroDe = (c) => String(c.numero).padStart(8, "0");

/** El diseño de «Comprobantes en línea» de ARCA, con su letra chica. */
async function arca(c) {
  const [, letraBase, tituloBase] = CODIGOS[c.tipo];
  const p = (n) => plata(n, !c.sinMiles);
  const simbolo = c.moneda === "USD" ? "USD" : "$";
  const conIva = c.netos.length > 0;
  const lineas = conIva
    ? c.netos.map((n) => [`Provisión según remito (${n.alicuota}%)`, n.neto])
    : [["Servicio según detalle", c.total]];
  const tributos = c.extras.filter(
    (e) => !["exento", "no_gravado"].includes(e.concepto),
  );
  const directos = c.extras.filter((e) =>
    ["exento", "no_gravado"].includes(e.concepto),
  );
  const pie = conIva
    ? [
        ...directos.map((e) => [e.texto, e.importe]),
        ["Importe Neto Gravado", c.netos.reduce((s, n) => s + n.neto, 0)],
        ...["27", "21", "10.5", "5", "2.5", "0"].map((a) => [
          `IVA ${a.replace(".", ",")}%`,
          c.netos.find((n) => n.alicuota === a)?.iva ?? 0,
        ]),
        ["Importe Otros Tributos", tributos.reduce((s, e) => s + e.importe, 0)],
      ]
    : [
        ["Subtotal", c.total],
        ["Importe Otros Tributos", 0],
      ];
  return `<div class="borde centro"><b>ORIGINAL</b></div>
  <div class="borde cab"><div class="letra">${c.letra ?? letraBase}<small>COD. ${String(c.codigo).padStart(2, "0")}</small></div>
    <div class="mitad"><h1>${c.emisor}</h1><p><b>Razón Social:</b> ${c.emisor}</p><p><b>Domicilio Comercial:</b> Av. Inventada 1450 - Villa Ejemplo, Catamarca</p><p><b>Condición frente al IVA:</b> ${c.tipo === "factura_c" ? "Responsable Monotributo" : "IVA Responsable Inscripto"}</p></div>
    <div class="mitad der"><h1>${c.titulo ?? tituloBase}</h1><p><b>Punto de Venta: ${pvDe(c)} &nbsp; Comp. Nro: ${nroDe(c)}</b></p><p><b>Fecha de Emisión:</b> ${dmy(c.fecha)}</p><p><b>CUIT:</b> ${c.cuit}</p><p><b>Ingresos Brutos:</b> ${c.cuit.slice(2, 10)}4</p><p><b>Fecha de Inicio de Actividades:</b> 01/03/2009</p></div></div>
  <div class="borde fila"><span><b>Período Facturado Desde:</b> 01/10/2026 <b>Hasta:</b> 31/10/2026</span>${c.vencimiento ? `<span><b>Fecha de Vto. para el pago:</b> ${dmy(c.vencimiento)}</span>` : ""}</div>
  <div class="borde"><p><b>CUIT:</b> ${SEISM} &nbsp;&nbsp; <b>Apellido y Nombre / Razón Social:</b> SEISM FICTICIA S.R.L.</p><p><b>Condición frente al IVA:</b> IVA Responsable Inscripto &nbsp; <b>Domicilio:</b> Calle Inventada 77 - Villa Ejemplo</p><p><b>Condición de venta:</b> Cuenta Corriente</p>${c.asociado ? `<p><b>Comprobante asociado:</b> ${c.asociado}</p>` : ""}</div>
  <table><tr><th>Código</th><th>Producto / Servicio</th><th>Cantidad</th><th>Precio Unit.</th><th>Subtotal</th></tr>${lineas.map(([d, i], n) => `<tr><td>${1040 + n * 17}</td><td>${d}</td><td>1,00</td><td class="n">${p(i)}</td><td class="n">${p(i)}</td></tr>`).join("")}</table>
  ${c.tipo === "factura_b" ? `<div class="borde"><i>Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)</i><p>IVA Contenido: $ ${p(redondo(c.total - c.total / 1.21))}</p><p>Otros Impuestos Nacionales Indirectos: $ 0,00</p></div>` : ""}
  ${c.cambio ? `<p>El total de este comprobante está expresado en moneda de curso legal - Dólar Estadounidense, considerándose un tipo de cambio consignado de ${plata(c.cambio, false)}</p>` : ""}
  <div class="aire"></div>
  <div class="borde fila"><table class="trib">${tributos.length ? `<tr><th>Otros Tributos</th><th>Importe</th></tr>${tributos.map((e) => `<tr><td>${e.texto}</td><td class="n">${p(e.importe)}</td></tr>`).join("")}` : ""}</table>
    <div class="tot">${pie.map(([t, i]) => `<p><b>${t}: ${simbolo}</b> <span>${p(i)}</span></p>`).join("")}<p class="gran"><b>Importe Total: ${simbolo}</b> <span>${p(c.total)}</span></p></div></div>
  <div class="fila pie"><img src="${await qrDe(c)}" width="95"/><div><b>ARCA</b> <i>Comprobante Autorizado</i></div><div class="der"><p><b>CAE N°:</b> 76458120937461</p><p><b>Fecha de Vto. de CAE:</b> 08/12/2026</p></div></div>`;
}

/** Factura de telefonía: resumen de cuenta en la hoja 1 y la parte fiscal, chica, en la 2. */
async function telefonia(c) {
  const saldo = 71250.18;
  return `<div class="cab"><div class="letra">A<small>COD. 01</small></div><div class="mitad"><h1>${c.emisor}</h1><p>Av. Imaginaria 100, CABA &nbsp; CUIT ${conGuiones(c.cuit)}</p><p>IVA Responsable Inscripto</p></div>
  <div class="mitad der"><p>Factura N° <b>${String(c.pv).padStart(4, "0")}-${nroDe(c)}</b></p><p>Fecha de emisión ${dmy(c.fecha)}</p><p>Cliente N° 40318827 &nbsp; Cuenta 7719302</p></div></div>
  <div class="borde"><p>SEISM FICTICIA S.R.L. &nbsp; CUIT ${conGuiones(SEISM)} &nbsp; IVA Responsable Inscripto</p><p>Período 15/10/2026 al 14/11/2026</p></div>
  <h2>Resumen de tu cuenta</h2><table><tr><td>Saldo anterior</td><td class="n">$ ${plata(saldo)}</td></tr><tr><td>Pagos recibidos hasta el 19/11</td><td class="n">$ -${plata(saldo - 4100)}</td></tr><tr><td>Total cargos del período</td><td class="n">$ ${plata(c.total)}</td></tr><tr><td><b>Total a pagar</b></td><td class="n"><b>$ ${plata(redondo(c.total + 4100))}</b></td></tr></table>
  <h2>Vencimiento ${dmy(c.vencimiento)}</h2><p>Próximo vencimiento estimado 10/01/2027</p>
  <div class="fila pie"><img src="${await qrDePago()}" width="110"/><span>Pagá con QR</span><img src="${await qrDe(c)}" width="90"/><div><p>CAE N° 76458120937461</p><p>Vto. CAE 01/12/2026</p></div></div>
  <div style="break-before:page"></div><h2>Información para vos</h2><p>Actualizamos los precios de lista un 2,7 % desde el 01/12/2026.</p><div style="break-before:page"></div><h2>Detalle de cargos del período</h2>
  <table><tr><td>Abonos y servicios de telecomunicaciones</td><td class="n">${plata(c.netos.find((n) => n.alicuota === "27").neto)}</td></tr><tr><td>Venta de equipos y accesorios</td><td class="n">${plata(c.netos.find((n) => n.alicuota === "21").neto)}</td></tr></table>
  <h2>Detalle impositivo</h2><table><tr><th>Concepto</th><th>Base imponible</th><th>Importe</th></tr>
  ${[...c.netos]
    .sort((a, b) => Number(b.alicuota) - Number(a.alicuota))
    .map(
      (n) =>
        `<tr><td>IVA ${n.alicuota},00 %</td><td class="n"><span style="position:relative;top:9px">${plata(n.neto)}</span></td><td class="n">${plata(n.iva)}</td></tr>`,
    )
    .join("")}
  ${c.extras.map((e) => `<tr><td>${e.texto}</td><td></td><td class="n">${plata(e.importe)}</td></tr>`).join("")}
  <tr><td><b>Total cargos del período</b></td><td></td><td class="n"><b>${plata(c.total)}</b></td></tr></table>`;
}

async function tique(c) {
  const [n] = c.netos;
  return `<div class="tique"><b>${c.emisor}</b><br/>CUIT Nro.: ${conGuiones(c.cuit)}<br/>Calle Inventada 0, Villa Ejemplo<br/>IVA RESPONSABLE INSCRIPTO<hr/>TIQUE FACTURA A &nbsp; (Cod. 081)<br/>P.V. Nro.: ${pvDe(c)}<br/>Nro. T.: ${nroDe(c)}<br/>Fecha ${dmy(c.fecha)} Hora 11:42<hr/>SEISM FICTICIA SRL<br/>CUIT ${SEISM}<br/>IVA RESPONSABLE INSCRIPTO<hr/>2,00 x 19132,23<br/>DISCO CORTE 230 (21,00) &nbsp; ${plata(n.neto, false)}<hr/>IMP. NETO GRAVADO ${plata(n.neto, false)}<br/>ALICUOTA 21,00% &nbsp; ${plata(n.iva, false)}<br/><b style="font-size:17px">TOTAL $ ${plata(c.total, false)}</b><br/>Pago: Débito<hr/><img src="${await qrDe(c)}" width="170"/><br/>CAE 76458120937461</div>`;
}

const exterior = (c) =>
  `<h1>${c.emisor}</h1><p>548 Imaginary Street, Wilmington, DE, United States</p><h2>Invoice INV-20931</h2><p>Invoice date: November 1, 2026</p><p>Bill to: SeisM Ficticia SRL, Argentina</p><table><tr><th>Description</th><th>Amount</th></tr><tr><td>Hosting plan (Nov 2026)</td><td class="n">$${c.total.toFixed(2)}</td></tr></table><p><b>Amount due: $${c.total.toFixed(2)} USD</b></p>`;

const DISENOS = { arca, telefonia, tique, exterior };
const ESTILO = `*{box-sizing:border-box}body{font:9.5px Arial,Helvetica,sans-serif;color:#111;margin:0;background:#fff}p{margin:2px 0}h1{font-size:15px;margin:0 0 4px}h2{font-size:12px}
.hoja{padding:22px;width:794px}.borde{border:1px solid #111;padding:5px;margin-top:-1px}.centro{text-align:center}.cab{display:flex;gap:44px;position:relative}.mitad{flex:1}.letra{position:absolute;left:calc(50% - 21px);top:0;width:42px;border:1px solid #111;text-align:center;font-size:25px;font-weight:700;background:#fff}.letra small{display:block;font-size:7px}
.fila{display:flex;justify-content:space-between;gap:16px}table{width:100%;border-collapse:collapse;margin:6px 0}td,th{border:1px solid #999;padding:3px 5px;text-align:left}.n{text-align:right}.trib{width:48%;align-self:start}.tot{width:44%;text-align:right}.tot span{display:inline-block;min-width:95px}.gran{font-size:11px}.aire{height:210px}.pie{margin-top:10px;align-items:center}
.tique{width:290px;padding:14px;font:12.5px/1.35 'Courier New',monospace}`;
const pagina = (cuerpo) =>
  `<html><head><meta charset="utf-8"><style>${ESTILO}</style></head><body><div class="hoja">${cuerpo}</div></body></html>`;

/** Foto de celular: 3000 × 4000, en perspectiva, con sombra, poco foco y sobre una mesa. */
const mesa = (imagen, angosta) =>
  `<html><body style="margin:0;width:1500px;height:2000px;overflow:hidden;background:linear-gradient(120deg,#5b4636,#7d6450);perspective:2600px"><img src="${imagen}" style="position:absolute;left:${angosta ? 330 : 90}px;top:${angosta ? 60 : 80}px;width:${angosta ? 820 : 1310}px;transform:rotateX(7deg) rotateY(-5deg) rotateZ(1.8deg);filter:blur(.7px) brightness(.86) contrast(.92)"/><div style="position:absolute;inset:0;background:linear-gradient(105deg,rgba(0,0,0,.33),transparent 45%,rgba(255,240,200,.12))"></div></body></html>`;

// ---------------------------------------------------------------- Preparación (código real del navegador)

const casos = CASOS.filter((c) => c.nombre.includes(SOLO));
const MIMES = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};
const navegador = await chromium.launch();
const documentos = [];
try {
  const paquete = await rolldown({
    input: resolve("src/app/ia/preparar-documento.ts"),
    platform: "browser",
    logLevel: "silent",
  });
  const { output } = await paquete.generate({ format: "esm" });
  const archivos = new Map(output.map((o) => [`/${o.fileName}`, o.code ?? ""]));
  const contexto = await navegador.newContext();
  await contexto.route("http://banco.test/**", (ruta) => {
    const camino = new URL(ruta.request().url()).pathname;
    const js = { contentType: "text/javascript" };
    if (archivos.has(camino)) {
      return ruta.fulfill({ ...js, body: archivos.get(camino) });
    }
    if (camino.endsWith("zxing_reader.wasm")) {
      return ruta.fulfill({
        contentType: "application/wasm",
        path: "node_modules/zxing-wasm/dist/reader/zxing_reader.wasm",
      });
    }
    return camino.endsWith("pdf.worker.min.mjs")
      ? ruta.fulfill({
          ...js,
          path: "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
        })
      : ruta.fulfill({ contentType: "text/html", body: "<html></html>" });
  });
  const banco = await contexto.newPage();
  await banco.goto("http://banco.test/");
  const entrada = output.find((o) => o.isEntry).fileName;

  const preparar = async (c, variante, bytes, mime) => {
    const inicio = Date.now();
    const r = await banco.evaluate(
      async ([modulo, base64, tipo]) => {
        const { prepararDocumento } = await import(modulo);
        const datos = Uint8Array.from(atob(base64), (x) => x.charCodeAt(0));
        const { imagenes, textoQr } = await prepararDocumento(
          new File([datos], "comprobante", { type: tipo }),
        );
        const enBase64 = await Promise.all(
          imagenes.map(
            (b) =>
              new Promise((ok) => {
                const lector = new FileReader();
                lector.onload = () => ok(lector.result.split(",")[1]);
                lector.readAsDataURL(b);
              }),
          ),
        );
        return { imagenes: enBase64, textoQr };
      },
      [`/${entrada}`, bytes.toString("base64"), mime],
    );
    r.imagenes.forEach((b, i) => {
      writeFileSync(
        join(SALIDA, `${c.nombre}-${variante}-${i + 1}.jpg`),
        Buffer.from(b, "base64"),
      );
    });
    documentos.push({ c, variante, ...r, ms: Date.now() - inicio });
  };

  for (const archivo of REALES === "" ? [] : readdirSync(REALES)) {
    const [, base, ext] = /^(.*)\.(\w+)$/.exec(archivo) ?? [];
    if (MIMES[ext] === undefined) {
      continue;
    }
    const verdad = JSON.parse(
      readFileSync(join(REALES, `${base}.json`), "utf8"),
    );
    await preparar(
      caso(`real-${base}`, verdad),
      ext,
      readFileSync(join(REALES, archivo)),
      MIMES[ext],
    );
  }
  for (const c of casos) {
    const html = pagina(await DISENOS[c.diseno ?? "arca"](c));
    const hoja = await navegador.newPage({
      viewport: { width: 794, height: 1123 },
      deviceScaleFactor: 3,
    });
    await hoja.setContent(html);
    const angosta = c.diseno === "tique";
    if (!angosta) {
      const pdf = await hoja.pdf({ format: "A4", printBackground: true });
      writeFileSync(join(SALIDA, `${c.nombre}.pdf`), pdf);
      await preparar(c, "pdf", pdf, "application/pdf");
    }
    if (c.foto) {
      const plana = await hoja
        .locator(angosta ? ".tique" : ".hoja")
        .screenshot({ type: "png" });
      const camara = await navegador.newPage({
        viewport: { width: 1500, height: 2000 },
        deviceScaleFactor: 2,
      });
      await camara.setContent(
        mesa(`data:image/png;base64,${plana.toString("base64")}`, angosta),
      );
      const foto = await camara.screenshot({ type: "jpeg", quality: 82 });
      await camara.close();
      await preparar(c, "foto", foto, "image/jpeg");
    }
    await hoja.close();
  }
} finally {
  await navegador.close();
}
console.log(
  `${documentos.length} documentos. QR de ARCA leído: ${documentos.filter((d) => d.textoQr && leerQrArca(d.textoQr)).length} de ${documentos.filter((d) => !d.c.sinQr).length}. Sin QR: ${
    documentos
      .filter((d) => !d.textoQr && !d.c.sinQr)
      .map((d) => `${d.c.nombre}/${d.variante}`)
      .join(", ") || "ninguno"
  }. Preparación más lenta: ${Math.max(...documentos.map((d) => d.ms))} ms`,
);

// ---------------------------------------------------------------- Lectura y comparación

/** El desglose impreso, como lo guarda el sistema. */
function desgloseEsperado(c) {
  if (!/_a$/.test(c.tipo)) {
    return {};
  }
  const suma = {};
  const sumar = (clave, importe) => {
    suma[clave] = redondo((suma[clave] ?? 0) + importe);
  };
  for (const n of c.netos) {
    const sufijo = n.alicuota.replace(".", "");
    sumar(`neto_${sufijo}`, n.neto);
    sumar(`iva_${sufijo}`, n.iva);
  }
  for (const e of c.extras) {
    sumar(
      e.jurisdiccion ? `${e.concepto}:${e.jurisdiccion}` : e.concepto,
      e.importe,
    );
  }
  return suma;
}

const texto = (o) =>
  Object.entries(o)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");

function comparar(c, r) {
  const desglose = {};
  for (const f of r.desglose) {
    const clave = f.jurisdiccion
      ? `${f.concepto}:${f.jurisdiccion}`
      : f.concepto;
    desglose[clave] = redondo(
      (desglose[clave] ?? 0) + Number(f.centavos) / 100,
    );
  }
  const nombre = (t) =>
    (t ?? "")
      .normalize("NFD")
      .replace(/[^a-z0-9]/gi, "")
      .toLowerCase();
  const pares = {
    tipo: [c.tipo, r.tipo],
    puntoVenta: [c.pv, c.pv === null ? null : r.puntoVenta],
    numero: [c.numero, c.numero === null ? null : r.numero],
    fecha: [c.fecha, r.fecha],
    vencimiento: [c.vencimiento ?? null, r.vencimiento],
    cuit: [c.cuit, r.emisorCuit],
    razonSocial: [nombre(c.emisor), nombre(r.emisorRazonSocial)],
    moneda: [c.moneda, r.moneda],
    cambio: [c.cambio ?? null, r.tipoCambio ? Number(r.tipoCambio) : null],
    total: [
      c.total,
      r.totalCentavos === null ? null : Number(r.totalCentavos) / 100,
    ],
    desglose: [texto(desgloseEsperado(c)), texto(desglose)],
  };
  return Object.entries(pares)
    .filter(([, [esperado, leido]]) => esperado !== leido)
    .map(([campo, [esperado, leido]]) => ({ campo, esperado, leido }));
}

let gastado = 0;
const informe = [];
const resumen = [];
for (const modelo of MODELOS) {
  const ia = crearIaOpenRouter({
    llave: process.env.OPENROUTER_API_KEY,
    configuracion: { leer: () => Promise.resolve(modelo) },
  });
  const filas = [];
  const cola = [...documentos];
  const trabajar = async () => {
    for (let d = cola.shift(); d !== undefined; d = cola.shift()) {
      if (gastado >= TOPE) {
        console.log(`Tope de USD ${TOPE} alcanzado: quedan sin leer.`);
        return;
      }
      const { c, variante, textoQr } = d;
      const inicio = Date.now();
      const fila = { modelo, caso: `${c.nombre}/${variante}` };
      try {
        const r = await ia.responder({
          perfil: PERFIL_COMPROBANTE,
          entrada: PEDIDO_COMPROBANTE,
          instrucciones: INSTRUCCIONES_COMPROBANTE,
          adjuntos: d.imagenes.map((base64) => ({
            mime: "image/jpeg",
            base64,
          })),
          esquemaJson: ESQUEMA_JSON_COMPROBANTE,
        });
        const usd = Number(r.costoMicroUsd) / 1e6;
        gastado += usd;
        const valida = esquemaLecturaComprobante.safeParse(r.salida);
        if (!valida.success) {
          throw new Error(
            `salida inválida: ${JSON.stringify(valida.error.issues.slice(0, 2))}`,
          );
        }
        const lectura = lecturaDeComprobante(valida.data);
        const cruce = (qr) =>
          cruzarComprobante({
            lectura,
            qr,
            qrAjeno: textoQr !== null && leerQrArca(textoQr) === null,
            cuitPropio: c.propio ?? SEISM,
          });
        const final = cruce(textoQr === null ? null : leerQrArca(textoQr));
        Object.assign(fila, {
          usd,
          ms: Date.now() - inicio,
          solaIa: comparar(c, cruce(null)),
          final: comparar(c, final),
          avisos: final.avisos,
          notas: final.notas,
          dudosos: final.dudosos,
          propuesta: r.salida,
        });
      } catch (error) {
        Object.assign(fila, {
          error: `${error?.message ?? error} ${JSON.stringify(error?.detalles ?? {})}`,
        });
      }
      filas.push(fila);
    }
  };
  await Promise.all(Array.from({ length: PARALELO }, trabajar));
  informe.push(...filas);
  const buenas = filas.filter((f) => !f.error);
  const alarma = (f) =>
    f.avisos.some((a) =>
      /no coinciden|no cierra|CUIT de SeisM|no corresponde/.test(a),
    );
  resumen.push({
    modelo,
    leidos: `${buenas.length}/${documentos.length}`,
    "IA sola: perfectos": buenas.filter((f) => f.solaIa.length === 0).length,
    "final: perfectos": buenas.filter((f) => f.final.length === 0).length,
    "campos mal al final": buenas.reduce((s, f) => s + f.final.length, 0),
    "falsas alarmas": buenas.filter(alarma).length,
    "mal y sin aviso": buenas.filter(
      (f) => f.final.length > 0 && !alarma(f) && f.dudosos.length === 0,
    ).length,
    "USD c/u": (
      buenas.reduce((s, f) => s + f.usd, 0) / Math.max(1, buenas.length)
    ).toFixed(5),
    "seg c/u": (
      buenas.reduce((s, f) => s + f.ms, 0) /
      Math.max(1, buenas.length) /
      1000
    ).toFixed(1),
  });
  for (const f of filas.sort((a, b) => a.caso.localeCompare(b.caso))) {
    if (f.error) {
      console.log(`[${modelo}] ${f.caso}: ERROR ${f.error.slice(-330)}`);
      continue;
    }
    for (const e of f.final) {
      console.log(
        `[${modelo}] ${f.caso}: ${e.campo}: impreso «${e.esperado}» cargado «${e.leido}»`,
      );
    }
    for (const a of f.avisos) {
      console.log(`[${modelo}] ${f.caso}: AVISO ${a}`);
    }
    for (const n of f.notas) {
      console.log(`[${modelo}] ${f.caso}: nota ${n}`);
    }
  }
}
console.table(resumen);
console.log(`Gastado: USD ${gastado.toFixed(4)}. Detalle en ${SALIDA}`);
writeFileSync(join(SALIDA, "informe.json"), JSON.stringify(informe, null, 2));
