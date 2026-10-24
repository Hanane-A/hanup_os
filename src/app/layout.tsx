import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/Nav";

export const metadata: Metadata = {
  title: "HANUP OS",
  description: "Weekly Performance Planner",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-gray-50 text-gray-900 antialiased">
        <div className="md:flex md:min-h-screen">
          <Nav />
          <main className="flex-1 p-6 pb-24 md:pb-6">{children}</main>
        </div>
      </body>
    </html>
  );
}
