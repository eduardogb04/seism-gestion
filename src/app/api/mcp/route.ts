/** El endpoint MCP (O5): Streamable HTTP sin estado. Toda la lógica está en `src/server/mcp/`. */

import { atenderMcp } from "../../../server/mcp/pedido.ts";

export const dynamic = "force-dynamic";

export const POST = atenderMcp;
export const GET = atenderMcp;
export const DELETE = atenderMcp;
