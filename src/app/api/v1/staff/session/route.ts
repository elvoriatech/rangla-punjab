import { NextResponse, type NextRequest } from "next/server";
import { corsPreflight, withCors } from "@/lib/cors";
import { signSession, STAFF_APP_TTL_SECONDS } from "@/lib/session";
import { requireStaff, STAFF_NO_STORE } from "@/lib/staff-request";

/**
 * POST /api/v1/staff/session → 200 { ok: true, token } | 401 unauthorized
 *
 * Renews the restaurant app's sign-in: a still-valid staff token is swapped
 * for a fresh 90-day one, so a tablet that is in use never runs out (owner,
 * 2026-12-15). The app calls it on start and about twice a day.
 *
 * Only a token that passes every normal check gets renewed — signature,
 * expiry, `sessions_valid_from` (password change) and a live membership —
 * so renewal can never revive a session the owner has revoked.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const gate = await requireStaff(req);
  if (!gate.ok) return gate.response;
  return withCors(
    NextResponse.json(
      { ok: true, token: signSession(gate.staff.userId, STAFF_APP_TTL_SECONDS) },
      { headers: STAFF_NO_STORE },
    ),
  );
}

export function OPTIONS(): NextResponse {
  return corsPreflight();
}
