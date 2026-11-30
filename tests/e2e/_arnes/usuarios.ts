/**
 * Alta de un usuario desde `/configuracion/usuarios` (R14): la ventana de
 * «Nuevo usuario» con nombre, email y rol. Lo usan los e2e que necesitan una
 * operadora y la crean solo si falta.
 */

import { expect, type Page } from "@playwright/test";

/** Con la administradora ya dentro: da de alta `email` como operador si no está. */
export async function asegurarUsuarioOperador(
  admin: Page,
  email: string,
): Promise<void> {
  await admin.goto("/configuracion/usuarios");
  await expect(admin.getByRole("heading", { name: "Usuarios" })).toBeVisible();
  if ((await admin.locator(`[data-usuario="${email}"]`).count()) > 0) {
    return;
  }
  await admin.getByRole("link", { name: "Nuevo usuario" }).click();
  const ventana = admin.getByRole("dialog", { name: "Nuevo usuario" });
  await ventana.getByLabel("Nombre", { exact: true }).fill("Operadora e2e");
  await ventana.getByLabel("Email de Google").fill(email);
  await ventana.getByLabel("Rol", { exact: true }).selectOption("operador");
  await ventana.getByRole("button", { name: "Dar de alta" }).click();
  await expect(admin.getByRole("dialog")).toHaveCount(0);
  await expect(admin.locator(`[data-usuario="${email}"]`)).toBeVisible();
}
