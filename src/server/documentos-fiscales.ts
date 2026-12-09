export function filtroDeDocumentosFiscales(rol: string) {
  return rol === "administrador"
    ? {}
    : {
        cierreDeMes: { is: null },
        acusesDeObligaciones: { none: {} },
        crucesArca: { none: {} },
      };
}
