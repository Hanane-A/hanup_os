export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const CSV_EXT = [".csv", ".txt"];
const MANUAL_EXT = [".pdf", ".png", ".jpg", ".jpeg", ".webp"];

export type FileCheck =
  | { ok: true; kind: "csv" | "manual"; warnings: string[] }
  | { ok: false; error: string };

function extension(name: string) {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

/** Vérifie le type et la taille avant toute lecture utile. Le fichier n'est pas envoyé à un service externe. */
export function checkImportFile(name: string, mime: string, size: number): FileCheck {
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: "Le fichier est vide." };
  }
  if (size > MAX_IMPORT_BYTES) {
    return { ok: false, error: "Le fichier dépasse 5 Mo." };
  }
  const ext = extension(name);
  const type = mime.toLowerCase();
  const csv =
    CSV_EXT.includes(ext) ||
    type === "text/csv" ||
    type === "text/plain" ||
    type === "application/vnd.ms-excel";
  const manual =
    MANUAL_EXT.includes(ext) ||
    type === "application/pdf" ||
    type.startsWith("image/");
  if (csv && CSV_EXT.includes(ext)) {
    return { ok: true, kind: "csv", warnings: [] };
  }
  if (manual && !csv) {
    return {
      ok: true,
      kind: "manual",
      warnings: [
        "L'extraction automatique des PDF et des images n'est pas configurée. Ajoute les créneaux à la main : rien ne sera enregistré sans ta confirmation.",
      ],
    };
  }
  if (csv) {
    return { ok: true, kind: "csv", warnings: [] };
  }
  return {
    ok: false,
    error: "Format non supporté. Utilise un CSV, un PDF ou une image.",
  };
}
