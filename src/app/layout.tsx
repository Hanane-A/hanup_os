import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "HANUP OS",
  description: "Weekly Performance Planner",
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
    <html lang="fr">
      <body className="min-h-screen bg-gray-50 text-gray-900 antialiased">
        <div className="md:flex md:min-h-screen">
          <Nav workspaceName={workspaceName} />
          <main className="flex-1 p-6 pb-24 md:pb-6">{children}</main>
        </div>
      </body>
    </html>
  );
}
