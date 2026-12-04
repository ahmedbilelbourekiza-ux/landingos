import { asPlatform, withTenant } from "@landingos/db";
import type { LandingosMcpCtx, McpStore } from "./tools.ts";

/* =============================================================================
 * MCP.1 — the database side of an MCP connection.
 *
 * `read` is the ONLY way a tool reaches data: `withTenant` binds the store so
 * row-level security returns that store's rows and nothing else, and
 * `SET TRANSACTION READ ONLY` makes Postgres itself refuse any write in the
 * same transaction — a guarantee that does not depend on the tools' code.
 * (Setting read-only AFTER the tenant binding is allowed: Postgres only
 * forbids switching a transaction to read-WRITE once it has run a query.)
 * ========================================================================== */

export async function readOnly<T>(tenantId: string, work: (db: any) => Promise<T>): Promise<T> {
  return withTenant(tenantId, async (db: any) => {
    await db.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    return work(db);
  });
}

/** Load the stores a connection may read. `slugs` "*" means every active
 * store — for the operator's own local connection against dev only; the
 * claude.ai connection derives its list from the signed-in user instead. */
export async function loadStores(slugs: "*" | readonly string[]): Promise<McpStore[]> {
  const where =
    slugs === "*"
      ? { status: "ACTIVE", deletedAt: null }
      : { slug: { in: [...slugs] }, status: "ACTIVE", deletedAt: null };
  const rows = await (asPlatform() as any).tenant.findMany({
    where,
    select: { id: true, slug: true, name: true, currency: true, timezone: true },
    orderBy: { name: "asc" },
  });
  return rows;
}

export function mcpContext(stores: McpStore[]): LandingosMcpCtx {
  return { stores, read: readOnly };
}
