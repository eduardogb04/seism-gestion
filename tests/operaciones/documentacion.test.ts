import { expect, it } from "vitest";
import { documentarOperaciones } from "../../src/server/operaciones/documentar.ts";

it("docs/operaciones.md está al día con el registro (npm run operaciones:docs)", async () => {
  await expect(documentarOperaciones()).toMatchFileSnapshot(
    "../../docs/operaciones.md",
  );
});
