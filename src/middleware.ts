import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isLogin = pathname.startsWith("/login");
  const isOnboarding = pathname.startsWith("/onboarding");
  const isInvitation = pathname.startsWith("/invitation");
  const isManifest = pathname === "/manifest.webmanifest";

  if (!user) {
    return isLogin || isInvitation || isManifest
      ? response
      : NextResponse.redirect(new URL("/login", request.url));
  }
  if (isLogin) {
    const next = request.nextUrl.searchParams.get("next");
    const dest =
      next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    return NextResponse.redirect(new URL(dest, request.url));
  }

  const { data: memberships } = await supabase
    .from("workspace_members")
    .select("id")
    .eq("status", "active")
    .limit(1);
  const hasWorkspace = (memberships?.length ?? 0) > 0;

  if (!hasWorkspace && !isOnboarding && !isInvitation) {
    return NextResponse.redirect(new URL("/onboarding", request.url));
  }
  if (hasWorkspace && isOnboarding) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
