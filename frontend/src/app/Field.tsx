import type { InputHTMLAttributes } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  label: string
  hint?: string
  value: string
  onChange: (text: string) => void
}

/** One labelled line to write in. Password managers find it by `name` and `autoComplete`. */
export function Field({ label, hint, value, onChange, ...input }: Props) {
  return (
    <label className="flex flex-col gap-1">
      <small>{label}</small>
      <input {...input} value={value} onChange={(event) => onChange(event.target.value)} />
      {hint && <small>{hint}</small>}
    </label>
  )
}
