import { useId, useState, type ReactNode } from 'react'

type Props = { name: string; title: string; summary: ReactNode; children: ReactNode }

/** A panel that shows only its title and the most important things in short, until somebody unfolds it. */
export function Fold({ name, title, summary, children }: Props) {
  const [open, setOpen] = useState(false)
  const content = useId()
  return (
    <section className="min-w-0 panel rounded-lg">
      <h2>
        <button
          data-fold={name}
          aria-expanded={open}
          aria-controls={open ? content : undefined}
          className="flex w-full items-center gap-4 rounded-lg bg-transparent px-5 py-3 text-left shadow-none hover:bg-sand"
          onClick={() => setOpen(!open)}
        >
          <span className="font-title text-2xl font-bold text-gold">{title}</span>
          <span className="ml-auto min-w-0 truncate">{!open && summary}</span>
          <svg
            viewBox="0 0 16 16"
            aria-hidden
            className={`size-4 shrink-0 fill-none stroke-gold stroke-2 ${open ? 'rotate-180' : ''}`}
          >
            <path d="M2 5l6 6 6-6" />
          </svg>
        </button>
      </h2>
      {open && (
        <div id={content} className="flex flex-col gap-3 px-5 pt-1 pb-5">
          {children}
        </div>
      )}
    </section>
  )
}
