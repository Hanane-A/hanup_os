import Link from "next/link";

export default function ParametresPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Paramètres</h1>
      <ul className="divide-y rounded border border-gray-200 bg-white">
        <li>
          <Link
            href="/parametres/disponibilites"
            className="block px-4 py-3 hover:bg-gray-50"
          >
            <div className="font-medium">Disponibilités récurrentes</div>
            <div className="text-sm text-gray-600">
              École, travail, transport, sommeil, repas, sport.
            </div>
          </Link>
        </li>
      </ul>
    </div>
  );
}
