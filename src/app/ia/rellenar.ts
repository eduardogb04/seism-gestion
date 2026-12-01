/**
 * Escribir en un formulario que ya está en pantalla lo que leyó la IA (A1).
 * Los controles del formulario son nativos y sin estado de React: se les pone
 * el valor y se avisa con los eventos `input` y `change`, como si la persona
 * lo hubiera tecleado; así el formulario (que mira esos eventos) se entera.
 * Nunca se envía nada: la persona revisa y guarda con el botón de siempre.
 */

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function esControl(objeto: unknown): objeto is Control {
  return (
    objeto instanceof HTMLInputElement ||
    objeto instanceof HTMLSelectElement ||
    objeto instanceof HTMLTextAreaElement
  );
}

function controlDe(
  formulario: HTMLFormElement,
  nombre: string,
): Control | null {
  const encontrado = formulario.elements.namedItem(nombre);
  return esControl(encontrado) ? encontrado : null;
}

/** Marca el control para que se mire con cuidado; se desmarca al tocarlo. */
function marcar(control: Control): void {
  control.setAttribute("aria-invalid", "true");
  control.addEventListener(
    "input",
    () => control.removeAttribute("aria-invalid"),
    { once: true },
  );
}

/** El valor del control, escrito como lo haría la persona. `false` si ese campo no está en el formulario. */
export function ponerValor(
  formulario: HTMLFormElement,
  nombre: string,
  valor: string,
): boolean {
  const control = controlDe(formulario, nombre);
  if (control === null) {
    return false;
  }
  const prototipo =
    control instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : control instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototipo, "value")?.set?.call(
    control,
    valor,
  );
  control.dispatchEvent(new Event("input", { bubbles: true }));
  control.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

export function valorDe(formulario: HTMLFormElement, nombre: string): string {
  return controlDe(formulario, nombre)?.value ?? "";
}

export function marcarDudoso(
  formulario: HTMLFormElement,
  nombre: string,
): void {
  const control = controlDe(formulario, nombre);
  if (control !== null) {
    marcar(control);
  }
}

/** Deja el archivo leído como adjunto del formulario, si tiene un campo de archivo con ese nombre. */
export function adjuntarArchivo(
  formulario: HTMLFormElement,
  nombre: string,
  archivo: File,
): boolean {
  const control = controlDe(formulario, nombre);
  if (!(control instanceof HTMLInputElement) || control.type !== "file") {
    return false;
  }
  try {
    const transferencia = new DataTransfer();
    transferencia.items.add(archivo);
    control.files = transferencia.files;
    return true;
  } catch {
    return false;
  }
}
