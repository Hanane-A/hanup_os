import type { Metadata } from "next";
import { DM_Sans } from "next/font/google";
import "./globals.css";
import Nav from "@/components/Nav";
import { createClient } from "@/lib/supabase/server";

const sans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm",
  weight: ["400", "500", "600", "700"],
});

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
  if (user) {
    const { data } = await supabase
      .from("workspaces")
      .select("name")
      .limit(1)
      .maybeSingle();
    workspaceName = data?.name ?? null;
  }

  return (
    <html lang="fr" className={sans.variable}>
      <body className={sans.className + " min-h-screen antialiased"}>
        <div className="md:flex md:min-h-screen">
          <Nav workspaceName={workspaceName} />
          <main className="min-w-0 flex-1 px-4 py-6 pb-28 md:px-8 md:py-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
