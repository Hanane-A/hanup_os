"use client";

export default function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print rounded bg-gray-900 px-4 py-2 text-white"
    >
      Imprimer ou enregistrer en PDF
    </button>
  );
}
