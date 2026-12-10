import {
  Activity,
  Banknote,
  Briefcase,
  Building2,
  CalendarDays,
  ChartPie,
  FolderOpen,
  HandCoins,
  House,
  Inbox,
  Landmark,
  Layers,
  ListChecks,
  type LucideIcon,
  Mail,
  MapPin,
  Percent,
  Plug,
  Receipt,
  Settings2,
  Sparkles,
  Store,
  Tags,
  TrendingUp,
  Truck,
  UserCog,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";

export type Seccion = {
  readonly texto: string;
  readonly ruta: string;
  readonly Icono: LucideIcon;
  readonly soloAdministrador?: boolean;
  /** Letra del atajo `G` + letra. */
  readonly atajo?: string;
  /** Título chico dentro del grupo (Configuración): las secciones seguidas con el mismo van juntas. */
  readonly subgrupo?: string;
  /** Otras pantallas que la marcan como activa en la barra (las pestañas que tiene adentro). */
  readonly tambien?: readonly string[];
  /** No va en la barra: es una pestaña de otra sección. Sigue en Ctrl K y con su atajo. */
  readonly soloEnPaleta?: boolean;
};

export type Grupo = {
  readonly nombre: string;
  readonly secciones: readonly Seccion[];
  /** Plegado en la barra salvo que se esté adentro. */
  readonly plegable?: boolean;
  /** El ícono del encabezado, en los plegables. */
  readonly Icono?: LucideIcon;
};

/**
 * Las pantallas que existen, por grupo (orden acordado con Eduardo el 02/12):
 * lo de todos los días arriba y visible; Administración y Configuración
 * plegadas. Una sección nueva se suma acá.
 */
export const GRUPOS: readonly Grupo[] = [
  {
    nombre: "Operación",
    secciones: [
      { texto: "Inicio", ruta: "/", Icono: House, atajo: "i" },
      { texto: "Servicios", ruta: "/servicios", Icono: Wrench, atajo: "s" },
      {
        texto: "Calendario",
        ruta: "/calendario",
        Icono: CalendarDays,
        atajo: "c",
      },
    ],
  },
  {
    nombre: "Plata",
    secciones: [
      {
        texto: "Por cobrar",
        ruta: "/servicios/por-cobrar",
        Icono: HandCoins,
        atajo: "p",
        tambien: ["/servicios/facturas"],
      },
      {
        texto: "Por pagar",
        ruta: "/egresos/pagos",
        Icono: Wallet,
        tambien: ["/egresos"],
      },
      { texto: "Cash flow", ruta: "/cash-flow", Icono: Activity },
      { texto: "Cheques", ruta: "/cheques", Icono: Banknote },
      { texto: "Proyección", ruta: "/proyeccion", Icono: TrendingUp },
      // Pestañas de las dos de arriba (encabezado de Plata).
      {
        texto: "Ingresos",
        ruta: "/servicios/facturas",
        Icono: TrendingUp,
        atajo: "f",
        soloEnPaleta: true,
      },
      {
        texto: "Egresos",
        ruta: "/egresos",
        Icono: Receipt,
        atajo: "e",
        soloEnPaleta: true,
      },
      {
        texto: "Pagado",
        ruta: "/egresos/pagos-hechos",
        Icono: Receipt,
        soloEnPaleta: true,
      },
    ],
  },
  {
    nombre: "Contactos",
    secciones: [
      { texto: "Clientes", ruta: "/catalogo/clientes", Icono: Building2 },
      { texto: "Proveedores", ruta: "/catalogo/proveedores", Icono: Store },
    ],
  },
  {
    nombre: "Administración",
    plegable: true,
    Icono: Briefcase,
    secciones: [
      { texto: "Documentos", ruta: "/documentos", Icono: FolderOpen },
      {
        texto: "Sueldos",
        ruta: "/sueldos",
        Icono: Users,
        soloAdministrador: true,
      },
      {
        texto: "Impuestos",
        ruta: "/impuestos",
        Icono: Percent,
        soloAdministrador: true,
      },
      {
        texto: "Usuarios",
        ruta: "/configuracion/usuarios",
        Icono: UserCog,
        soloAdministrador: true,
      },
      {
        texto: "Reportes",
        ruta: "/configuracion/reportes",
        Icono: Inbox,
        soloAdministrador: true,
      },
      {
        texto: "IA",
        ruta: "/configuracion/ia",
        Icono: Sparkles,
        soloAdministrador: true,
      },
    ],
  },
  {
    nombre: "Configuración",
    plegable: true,
    Icono: Settings2,
    secciones: [
      {
        texto: "Tipos de servicio",
        ruta: "/catalogo/tipos-de-servicio",
        Icono: Tags,
        subgrupo: "Servicios",
      },
      {
        texto: "Plantillas de hitos",
        ruta: "/catalogo/plantillas-de-hitos",
        Icono: ListChecks,
        subgrupo: "Servicios",
      },
      {
        texto: "Plantillas de recursos",
        ruta: "/catalogo/plantillas-de-recursos",
        Icono: ListChecks,
        subgrupo: "Servicios",
      },
      {
        texto: "Grupos",
        ruta: "/catalogo/grupos",
        Icono: Layers,
        subgrupo: "De clientes",
      },
      {
        texto: "Sitios",
        ruta: "/catalogo/sitios",
        Icono: MapPin,
        subgrupo: "De clientes",
      },
      {
        texto: "Camiones",
        ruta: "/catalogo/camiones",
        Icono: Truck,
        subgrupo: "De clientes",
      },
      {
        texto: "Cuentas",
        ruta: "/catalogo/cuentas",
        Icono: Landmark,
        subgrupo: "Contabilidad",
      },
      {
        texto: "Centros de costo",
        ruta: "/catalogo/centros-de-costo",
        Icono: ChartPie,
        subgrupo: "Contabilidad",
      },
      {
        texto: "Impuestos (parámetros)",
        ruta: "/configuracion/impuestos",
        Icono: Percent,
        soloAdministrador: true,
        subgrupo: "Contabilidad",
      },
      {
        texto: "Salud del sistema",
        ruta: "/salud",
        Icono: Activity,
        soloAdministrador: true,
        subgrupo: "Sistema",
      },
      {
        texto: "Avisos por mail",
        ruta: "/configuracion/avisos-por-mail",
        Icono: Mail,
        subgrupo: "Sistema",
      },
      {
        texto: "Mis conexiones de IA",
        ruta: "/configuracion/conexiones-ia",
        Icono: Plug,
        subgrupo: "Sistema",
      },
    ],
  },
];

/** Lo que se puede crear desde «Nuevo» y desde la paleta. */
export const ALTAS = [
  { texto: "Servicio", ruta: "/servicios?nuevo=1", atajo: "N" },
  { texto: "Egreso", ruta: "/egresos?nuevo=1" },
  { texto: "Cliente", ruta: "/catalogo/clientes?nuevo=1" },
  { texto: "Proveedor", ruta: "/catalogo/proveedores?nuevo=1" },
] as const;

/** La sección activa: la de ruta más larga que contiene a la actual. */
export function rutaActiva(
  actual: string,
  rutas: readonly string[],
): string | undefined {
  return rutas
    .filter((r) =>
      r === "/" ? actual === "/" : actual === r || actual.startsWith(`${r}/`),
    )
    .sort((a, b) => b.length - a.length)[0];
}

export function seccionesVisibles(esAdministrador: boolean): readonly Grupo[] {
  return GRUPOS.map((g) => ({
    ...g,
    secciones: g.secciones.filter(
      (s) => !s.soloEnPaleta && (!s.soloAdministrador || esAdministrador),
    ),
  })).filter((g) => g.secciones.length > 0);
}

/** La ruta de la sección que queda marcada en la barra para `actual` (incluye las pestañas de cada una). */
export function seccionActiva(
  actual: string,
  grupos: readonly Grupo[],
): string | undefined {
  const pares = grupos.flatMap((g) =>
    g.secciones.flatMap((s) =>
      [s.ruta, ...(s.tambien ?? [])].map((r) => [r, s.ruta] as const),
    ),
  );
  const ganadora = rutaActiva(
    actual,
    pares.map(([r]) => r),
  );
  return pares.find(([r]) => r === ganadora)?.[1];
}
