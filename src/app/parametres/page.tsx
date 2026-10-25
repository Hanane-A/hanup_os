import Link from "next/link";

const links = [
  {
    href: "/parametres/profil",
    title: "Profil et fuseau",
    text: "Nom affiché et fuseau horaire du workspace.",
  },
  {
    href: "/parametres/disponibilites",
    title: "Créneaux récurrents",
    text: "Restaurant, cours, sport, sommeil et heures pour prospérer.",
  },
  {
    href: "/parametres/evenements",
    title: "Événements ponctuels",
    text: "Rendez-vous et indisponibilités datés.",
  },
  {
    href: "/parametres/import",
    title: "Importer resto et cours",
    text: "Shifts et cours de la semaine, depuis un CSV ou saisis à la main.",
  },
  {
    href: "/parametres/membres",
    title: "Membres",
    text: "Invitations et rôles.",
  },
];

export default function ParametresPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Paramètres</h1>
      <ul className="divide-y rounded border border-gray-200 bg-white">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className="block px-4 py-3 hover:bg-gray-50">
              <div className="font-medium">{link.title}</div>
              <div className="text-sm text-gray-600">{link.text}</div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
