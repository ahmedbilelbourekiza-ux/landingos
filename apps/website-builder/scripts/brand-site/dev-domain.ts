// DEV ONLY: a verified .test domain on the demo tenant, bound to the brand,
// so brand-domain isolation can be exercised locally with a Host header.
import { asPlatform, withTenant } from "@landingos/db";
const tenant = await asPlatform().tenant.findUnique({ where: { slug: "demo" } });
const out = await withTenant(tenant!.id, async (db: any) => {
  const brand = await db.brand.findFirst({ where: { slug: "selliora-miel" }, select: { id: true } });
  const row = await db.tenantDomain.upsert({
    where: { domain: "selliora-miel-dev.test" },
    update: { brandId: brand.id, verifiedAt: new Date() },
    create: { tenantId: tenant!.id, domain: "selliora-miel-dev.test", verificationToken: "dev-only", verifiedAt: new Date(), brandId: brand.id },
    select: { id: true, domain: true, brandId: true },
  });
  return row;
});
console.log(JSON.stringify(out));
process.exit(0);
