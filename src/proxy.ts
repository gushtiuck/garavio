import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

const PUBLIC_PATHS = [
  "/entrar",
  "/api/auth",
  "/api/health",
  "/api/logotipo",
  "/api/v1",
  "/api/webhooks",
  "/tv",
  "/api/tv",
];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  if (isPublic) {
    return NextResponse.next();
  }

  const sessionCookie =
    request.cookies.get("authjs.session-token") ??
    request.cookies.get("__Secure-authjs.session-token");

  const loginUrl = new URL("/entrar", request.url);
  loginUrl.searchParams.set("callbackUrl", pathname);

  if (!sessionCookie) {
    return NextResponse.redirect(loginUrl);
  }

  const secret = process.env.AUTH_SECRET;
  if (secret) {
    const token = await getToken({
      req: request,
      secret,
      secureCookie: Boolean(request.cookies.get("__Secure-authjs.session-token")),
    });
    if (!token?.sub) {
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
