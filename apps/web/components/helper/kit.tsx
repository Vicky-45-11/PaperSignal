import Link from "next/link";

export function Crumbs({ items }: { items: [string, string?][] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-[13.5px] text-muted">
      <ol className="flex flex-wrap items-center gap-2">
        {items.map(([label, href], i) => (
          <li key={label + i} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true" className="text-faint">/</span>}
            {href ? <Link href={href} className="hover:text-ink">{label}</Link> : <span aria-current="page" className="text-ink">{label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function HelperFootnote() {
  return <p className="mx-auto max-w-[1240px] px-5 pb-14 text-[13px] text-faint sm:px-8">From THE HELPER, a student-run project, independent of SRMIST. Files open in The Helper&apos;s reader.</p>;
}
