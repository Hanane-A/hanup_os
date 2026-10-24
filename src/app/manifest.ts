import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HANUP OS",
    short_name: "HANUP OS",
    description: "Planification hebdomadaire et pilotage de l'activité HANUP",
    start_url: "/",
    display: "standalone",
    lang: "fr",
    background_color: "#f9fafb",
    theme_color: "#111827",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
