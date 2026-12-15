import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signupUser } from "@/lib/auth-service";
import { prisma } from "@/lib/db";
import { signSession, STAFF_APP_TTL_SECONDS, verifySession } from "@/lib/session";
import { asTenant } from "@/lib/tenant";
import { OPTIONS, POST } from "./route";

/**
 * Renewing the restaurant app's sign-in (owner, 2026-12-15: the counter
 * tablet signed itself out after 7 days and orders were missed).
 *
 *  - a valid token comes back as a fresh 90-day one that works;
 *  - renewal never revives what the owner revoked (password change);
 *  - an expired, forged or missing token is a plain 401.
 */
describe("POST /api/v1/staff/session", () => {
  let tenantId: string;
  let userId: string;
  const originalSlug = process.env.RESTAURANT_SLUG;

  const someIp = (): string =>
    `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(
      Math.random() * 250,
    )}`;

  beforeAll(async () => {
    const s = await signupUser({
      email: `renew-${randomUUID()}@ex.com`,
      password: "S3cureP4ssPhrase!",
      tenantName: "Renew Test",
    });
    if (!s.ok) throw new Error("signup failed");
    tenantId = s.tenantId;
    userId = s.userId;
    const slug = `renew-${randomUUID().slice(0, 8)}`;
    process.env.RESTAURANT_SLUG = slug;
    await asTenant(tenantId, (tx) =>
      tx.venue.create({ data: { tenantId, name: "Renew Venue", slug, currency: "EUR" } }),
    );
  });

  afterAll(async () => {
    if (originalSlug === undefined) delete process.env.RESTAURANT_SLUG;
    else process.env.RESTAURANT_SLUG = originalSlug;
    await asTenant(tenantId, async (tx) => {
      await tx.membership.deleteMany({});
      await tx.venue.deleteMany({});
    });
    await asTenant(tenantId, (tx) => tx.tenant.deleteMany({}));
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  function request(token?: string): NextRequest {
    return new NextRequest("http://localhost:3000/api/v1/staff/session", {
      method: "POST",
      headers: { ...(token ? { "x-staff-token": token } : {}), "x-forwarded-for": someIp() },
    });
  }

  it("swaps a valid token for a fresh 90-day one", async () => {
    const res = await POST(request(signSession(userId)));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; token: string };
    expect(body.ok).toBe(true);
    const fresh = verifySession(body.token);
    expect(fresh?.userId).toBe(userId);
    const lifetime = (fresh!.expiresAt.getTime() - fresh!.issuedAt.getTime()) / 1000;
    expect(lifetime).toBe(STAFF_APP_TTL_SECONDS);
    // …and the renewed token is itself renewable.
    expect((await POST(request(body.token))).status).toBe(200);
  });

  it("401s with no token, a forged one, or an expired one", async () => {
    for (const token of [undefined, "forged.payload", signSession(userId, -60)]) {
      const res = await POST(request(token));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ ok: false, error: "unauthorized" });
    }
  });

  it("never revives a session revoked by a password change", async () => {
    const old = signSession(userId);
    // A password change stamps the cutoff; tokens issued before it are dead.
    await prisma.user.update({
      where: { id: userId },
      data: { sessionsValidFrom: new Date(Date.now() + 2000) },
    });
    expect((await POST(request(old))).status).toBe(401);
    await prisma.user.update({ where: { id: userId }, data: { sessionsValidFrom: new Date(0) } });
  });

  it("answers the preflight for the app's web surface", () => {
    expect(OPTIONS().status).toBe(204);
  });
});
