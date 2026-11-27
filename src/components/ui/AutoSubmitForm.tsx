"use client";

/**
 * Formulaire GET de filtres : un changement de liste déroulante
 * applique le filtre tout de suite, sans bouton « Filtrer ».
 */
export default function AutoSubmitForm({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <form
      method="get"
      className={className}
      onChange={(event) => {
        const target = event.target as HTMLElement;
        const isDate = target.tagName === "INPUT" && (target as HTMLInputElement).type === "date";
        if (target.tagName === "SELECT" || isDate) event.currentTarget.requestSubmit();
      }}
    >
      {children}
    </form>
  );
}
