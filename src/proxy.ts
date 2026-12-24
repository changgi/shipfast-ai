import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Next.js 16 proxy (formerly middleware.ts) — session refresh + route
 * protection for /dashboard and the signed-in APIs (/api/chat, /api/keys,
 * /api/mcp).
 *
 * When Supabase env is missing (local preview / CI build) the proxy is a
 * pass-through so the preview dashboard keeps rendering with sample data.
 * When env is present: anonymous page requests redirect to /login?next=…,
 * anonymous API calls get a typed 401 JSON.
 */
export async function proxy(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    // @supabase/ssr defaults are SameSite=Lax and HttpOnly=false (the browser
    // client reads the session cookie via document.cookie); force Secure in
    // production so the session cookie never travels over plain HTTP.
    cookieOptions: { secure: process.env.NODE_ENV === "production" },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value); // nextsast:ignore ULTRA-SESS-001 — 요청 미러(아래 응답 쿠키가 Secure·SameSite·HttpOnly 옵션을 실음)
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, {
            ...options,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            httpOnly: false, // @supabase/ssr browser client reads the session cookie with document.cookie
            path: "/",
          });
        }
      },
    },
  });

  // Do not run code between createServerClient and getUser(): it refreshes
  // the auth cookie and tells us whether anyone is signed in.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const { pathname } = request.nextUrl;

    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        {
          error: {
            code: "unauthenticated",
            message: "Sign in to call this endpoint.",
          },
        },
        { status: 401 },
      );
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/api/chat", "/api/keys", "/api/mcp"],
};
