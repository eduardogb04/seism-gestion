/**
 * Del archivo que elige la persona a lo que se manda al servidor (A1), todo en
 * el navegador: si es PDF se dibujan sus primeras páginas (`pdfjs-dist`), si es
 * imagen se dibuja tal cual, y se busca el QR de ARCA (`zxing-wasm`, servido
 * desde acá): en un PDF, también en las páginas que no se mandan; en una foto,
 * además por partes y ampliado, porque achicado no se llega a leer. Se manda
 * JPEG (calidad 0,8, hasta 1600 px de ancho) y el texto del QR; el servidor lo
 * vuelve a validar. Solo se dibuja: el PDF no se interpreta como texto, así que
 * el texto oculto de un PDF no llega al modelo.
 */

/** Solo para elegir cuál mandar si hay varios; el servidor lo valida entero (`leerQrArca`). */
const QR_DE_ARCA = /^\s*https:\/\/(www\.)?(arca|afip)\.gob\.ar\/fe\/qr\//i;

const ANCHO = 1600;
const MAXIMO_DE_PAGINAS = 4;
/** Hasta qué página de un PDF se busca el QR, aunque no se mande. */
const PAGINAS_CON_QR = 10;
/**
 * Las partes en que se busca el QR de una foto: un lado de `1/2,5` del ancho,
 * que se pisan un tercio para no cortarlo, ampliadas a `LADO_AMPLIADO`.
 */
const LADO_MINIMO = 480;
const LADO_AMPLIADO = 1200;
const CALIDAD = 0.8;

export type DocumentoPreparado = {
  readonly imagenes: readonly Blob[];
  readonly textoQr: string | null;
};

/** Lo que se va encontrando: el de ARCA termina la búsqueda; otro se guarda por si no hay ninguno. */
type Hallazgo = { arca: string | null; otro: string | null };

type LectorDeQr = (imagen: ImageData) => Promise<readonly string[]>;
let lector: Promise<LectorDeQr> | undefined;

/** El lector se carga la primera vez que hace falta. */
function lectorDeQr(): Promise<LectorDeQr> {
  lector ??= import("zxing-wasm/reader").then(
    ({ prepareZXingModule, readBarcodes }) => {
      const binario = new URL(
        "zxing-wasm/reader/zxing_reader.wasm",
        import.meta.url,
      ).toString();
      // Sin esto lo baja de un sitio externo.
      prepareZXingModule({ overrides: { locateFile: () => binario } });
      return async (imagen) =>
        (
          await readBarcodes(imagen, {
            formats: ["QRCode"],
            tryHarder: true,
            // Las facturas de servicios traen también el QR de pago.
            maxNumberOfSymbols: 4,
          })
        ).flatMap(({ isValid, text }) =>
          isValid && text !== "" ? [text] : [],
        );
    },
  );
  return lector;
}

/** Busca el QR de ARCA en un lienzo; `true` si lo encontró. */
async function buscarQr(
  lienzo: HTMLCanvasElement,
  hallazgo: Hallazgo,
): Promise<boolean> {
  const pixeles = lienzo
    .getContext("2d")
    ?.getImageData(0, 0, lienzo.width, lienzo.height);
  if (pixeles === undefined) {
    return false;
  }
  try {
    const textos = await (await lectorDeQr())(pixeles);
    hallazgo.arca ??= textos.find((texto) => QR_DE_ARCA.test(texto)) ?? null;
    hallazgo.otro ??= textos[0] ?? null;
  } catch {
    // Sin lector de QR la lectura sigue sirviendo: sale todo de la imagen.
    lector = undefined;
  }
  return hallazgo.arca !== null;
}

/** Busca el QR por partes ampliadas, de abajo hacia arriba (está al pie). */
async function buscarPorPartes(
  imagen: ImageBitmap,
  hallazgo: Hallazgo,
): Promise<void> {
  const lado = Math.max(LADO_MINIMO, Math.round(imagen.width / 2.5));
  const paso = Math.round(lado * 0.66);
  const inicios = (largo: number) => {
    const ultimo = Math.max(0, largo - lado);
    return Array.from({ length: Math.ceil(ultimo / paso) + 1 }, (_, i) =>
      Math.max(0, ultimo - i * paso),
    );
  };
  const ampliado = Math.max(lado, LADO_AMPLIADO);
  // Un solo lienzo para todas las partes: uno por parte agota la memoria de un celular.
  const parte = lienzoDe(ampliado, ampliado);
  const contexto = parte.getContext("2d");
  if (contexto === null) {
    return;
  }
  contexto.imageSmoothingQuality = "high";
  for (const y of inicios(imagen.height)) {
    for (const x of inicios(imagen.width)) {
      contexto.drawImage(imagen, x, y, lado, lado, 0, 0, ampliado, ampliado);
      if (await buscarQr(parte, hallazgo)) {
        return;
      }
    }
  }
}

function aJpeg(lienzo: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolver, rechazar) => {
    lienzo.toBlob(
      (blob) =>
        blob === null
          ? rechazar(new Error("No se pudo preparar la imagen."))
          : resolver(blob),
      "image/jpeg",
      CALIDAD,
    );
  });
}

function lienzoDe(ancho: number, alto: number): HTMLCanvasElement {
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(ancho));
  lienzo.height = Math.max(1, Math.round(alto));
  // Se leen sus píxeles para buscar el QR: que queden en memoria común, no en la placa de video.
  const contexto = lienzo.getContext("2d", { willReadFrequently: true });
  if (contexto !== null) {
    // Fondo blanco: el JPEG no tiene transparencia.
    contexto.fillStyle = "white";
    contexto.fillRect(0, 0, lienzo.width, lienzo.height);
  }
  return lienzo;
}

export function esPdf(archivo: File): boolean {
  return archivo.type === "application/pdf" || /\.pdf$/i.test(archivo.name);
}

async function dePdf(
  archivo: File,
  maximoDePaginas: number,
): Promise<DocumentoPreparado> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(await archivo.arrayBuffer()),
  }).promise;
  const imagenes: Blob[] = [];
  const hallazgo: Hallazgo = { arca: null, otro: null };
  try {
    for (let numero = 1; numero <= pdf.numPages; numero += 1) {
      const seManda = numero <= maximoDePaginas;
      if (!seManda && (hallazgo.arca !== null || numero > PAGINAS_CON_QR)) {
        break;
      }
      const pagina = await pdf.getPage(numero);
      const base = pagina.getViewport({ scale: 1 });
      const vista = pagina.getViewport({ scale: ANCHO / base.width });
      const lienzo = lienzoDe(vista.width, vista.height);
      const contexto = lienzo.getContext("2d");
      if (contexto === null) {
        throw new Error("No se pudo preparar la imagen.");
      }
      await pagina.render({
        canvasContext: contexto,
        canvas: lienzo,
        viewport: vista,
      }).promise;
      if (hallazgo.arca === null) {
        await buscarQr(lienzo, hallazgo);
      }
      if (seManda) {
        imagenes.push(await aJpeg(lienzo));
      }
    }
  } finally {
    await pdf.destroy();
  }
  return { imagenes, textoQr: hallazgo.arca ?? hallazgo.otro };
}

async function deImagen(archivo: File): Promise<DocumentoPreparado> {
  const imagen = await createImageBitmap(archivo);
  const escala = Math.min(1, ANCHO / imagen.width);
  const lienzo = lienzoDe(imagen.width * escala, imagen.height * escala);
  lienzo.getContext("2d")?.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  const hallazgo: Hallazgo = { arca: null, otro: null };
  // Si ya apareció otro QR, el de ARCA no suele estar: no vale la espera.
  await buscarQr(lienzo, hallazgo);
  if (hallazgo.arca === null && hallazgo.otro === null) {
    await buscarPorPartes(imagen, hallazgo);
  }
  imagen.close();
  return {
    imagenes: [await aJpeg(lienzo)],
    textoQr: hallazgo.arca ?? hallazgo.otro,
  };
}

/** `maximoDePaginas`: de un PDF se dibujan hasta esas páginas (4 para un comprobante; una cotización lleva más). */
export function prepararDocumento(
  archivo: File,
  maximoDePaginas: number = MAXIMO_DE_PAGINAS,
): Promise<DocumentoPreparado> {
  return esPdf(archivo) ? dePdf(archivo, maximoDePaginas) : deImagen(archivo);
}
