import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";
import Nav from "@/components/Nav";
import { createClient } from "@/lib/supabase/server";

const sans = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "700"],
});

export const viewport: Viewport = {
  themeColor: "#09090a",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  title: "HANUP OS",
  description: "Le Central : pilotage de toute l'activité",
  icons: {
    icon: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: {
    capable: true,
    title: "HANUP OS",
    statusBarStyle: "black",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let workspaceName: string | null = null;
  let workspaceId: string | null = null;
  if (user) {
    const { data } = await supabase
      .from("workspaces")
      .select("id, name")
      .limit(1)
      .maybeSingle();
    workspaceName = data?.name ?? null;
    workspaceId = data?.id ?? null;
  }

  return (
    <html lang="fr" className={sans.variable + " " + mono.variable}>
      <body className={sans.className + " min-h-screen antialiased"}>
        <div className="md:flex md:min-h-screen">
          <Nav workspaceName={workspaceName} workspaceId={workspaceId} userId={user?.id ?? null} />
          <main className="min-w-0 flex-1 px-4 py-6 pb-32 md:px-8 md:py-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
