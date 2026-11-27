import Link from "next/link";

const groups = [
  {
    title: "Mon temps",
    hint: "Ce que le moteur de planning ne touche jamais.",
    links: [
      {
        href: "/parametres/disponibilites",
        title: "Semaine type",
        text: "Ce qui revient chaque semaine : shifts fixes, cours, sport, sommeil, repas et heures pour prospérer.",
      },
      {
        href: "/parametres/import",
        title: "Shifts et cours de la semaine",
        text: "Les horaires qui changent d'une semaine à l'autre. Saisie rapide ou fichier CSV.",
      },
      {
        href: "/parametres/evenements",
        title: "Rendez-vous ponctuels",
        text: "Un rendez-vous, un examen, une absence : une date, une heure, c'est bloqué.",
      },
    ],
  },
  {
    title: "Argent",
    hint: "Comptes, imports et dépenses fixes.",
    links: [
      { href: "/tresor", title: "Comptes et soldes", text: "Ouvrir, corriger ou archiver un compte." },
      { href: "/tresor/import", title: "Importer un relevé", text: "CSV de banque ou copier-coller." },
      { href: "/budget", title: "Récurrents et budgets", text: "Loyer, abonnements, plafonds par catégorie." },
    ],
  },
  {
    title: "Business",
    hint: "La structure de HANUP.",
    links: [
      { href: "/projets", title: "Produits, projets, catégories", text: "Les 4 apps HANUP et tes projets." },
    ],
  },
  {
    title: "Compte",
    hint: "",
    links: [
      { href: "/parametres/profil", title: "Profil et fuseau", text: "Nom affiché et fuseau horaire." },
      { href: "/parametres/membres", title: "Membres", text: "Inviter un associé, gérer les rôles." },
    ],
  },
];

export default function ParametresPage() {
  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow">Réglages</p>
        <h1 className="mt-1">Paramètres</h1>
      </div>
      {groups.map((group) => (
        <section key={group.title} className="space-y-2">
          <div>
            <h2 className="label">{group.title}</h2>
            {group.hint && <p className="text-xs text-[#5c6b80]">{group.hint}</p>}
          </div>
          <ul className="panel divide-y">
            {group.links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50">
                  <span>
                    <span className="block font-medium">{link.title}</span>
                    <span className="block text-sm text-gray-600">{link.text}</span>
                  </span>
                  <span className="text-[#5c6b80]" aria-hidden>
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
