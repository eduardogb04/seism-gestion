/**
 * Del archivo que elige la persona a lo que se manda al servidor (A1), todo en
 * el navegador: si es PDF se dibujan sus dos primeras páginas (`pdfjs-dist`),
 * si es imagen se dibuja tal cual, y en cada una se busca el QR de ARCA
 * (`jsqr`). Se manda JPEG (calidad 0,8, hasta 1600 px de ancho) y el texto del
 * QR; el servidor lo vuelve a validar. Solo se dibuja: el PDF no se interpreta
 * como texto, así que el texto oculto de un PDF no llega al modelo.
 */
import * as modulo from "jsqr";

type BuscadorDeQr = (
  datos: Uint8ClampedArray,
  ancho: number,
  alto: number,
  opciones?: { inversionAttempts: "attemptBoth" },
) => { data: string } | null;

/** `jsqr` es CommonJS: según el empaquetador, la función viene en el módulo o en su `default`. */
function buscador(candidato: unknown): BuscadorDeQr {
  let actual = candidato;
  for (let nivel = 0; nivel < 3; nivel += 1) {
    if (typeof actual === "function") {
      return actual as BuscadorDeQr;
    }
    actual =
      typeof actual === "object" && actual !== null && "default" in actual
        ? actual.default
        : null;
  }
  throw new Error("No se pudo cargar el lector de QR.");
}
const jsQR = buscador(modulo);

const ANCHO = 1600;
const MAXIMO_DE_PAGINAS = 2;
const CALIDAD = 0.8;

export type DocumentoPreparado = {
  readonly imagenes: readonly Blob[];
  readonly textoQr: string | null;
};

function buscarQr(lienzo: HTMLCanvasElement): string | null {
  const contexto = lienzo.getContext("2d");
  if (contexto === null) {
    return null;
  }
  const { data, width, height } = contexto.getImageData(
    0,
    0,
    lienzo.width,
    lienzo.height,
  );
  return (
    jsQR(data, width, height, { inversionAttempts: "attemptBoth" })?.data ??
    null
  );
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
  const contexto = lienzo.getContext("2d");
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
  let textoQr: string | null = null;
  try {
    for (
      let numero = 1;
      numero <= Math.min(pdf.numPages, maximoDePaginas);
      numero += 1
    ) {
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
      textoQr ??= buscarQr(lienzo);
      imagenes.push(await aJpeg(lienzo));
    }
  } finally {
    await pdf.destroy();
  }
  return { imagenes, textoQr };
}

async function deImagen(archivo: File): Promise<DocumentoPreparado> {
  const imagen = await createImageBitmap(archivo);
  const escala = Math.min(1, ANCHO / imagen.width);
  const lienzo = lienzoDe(imagen.width * escala, imagen.height * escala);
  lienzo.getContext("2d")?.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close();
  return { imagenes: [await aJpeg(lienzo)], textoQr: buscarQr(lienzo) };
}

/** `maximoDePaginas`: de un PDF se dibujan hasta esas páginas (2 para un comprobante; una cotización lleva más). */
export function prepararDocumento(
  archivo: File,
  maximoDePaginas: number = MAXIMO_DE_PAGINAS,
): Promise<DocumentoPreparado> {
  return esPdf(archivo) ? dePdf(archivo, maximoDePaginas) : deImagen(archivo);
}
