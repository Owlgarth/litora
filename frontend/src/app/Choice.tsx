/** A label with a list to choose from. The values are numbers or names, and null means "none". */
export function Choice<T extends string | number | null>({
  name,
  label,
  value,
  options,
  disabled,
  onChoose,
}: {
  name?: string
  label: string
  value: T
  options: { value: T; text: string }[]
  disabled: boolean
  onChoose: (value: T) => void
}) {
  return (
    <label className="flex flex-col gap-1">
      <small>{label}</small>
      <select
        data-choice={name}
        value={options.findIndex((option) => option.value === value)}
        disabled={disabled}
        onChange={(event) => {
          const chosen = options[Number(event.target.value)]
          if (chosen) onChoose(chosen.value)
        }}
      >
        {options.map((option, i) => (
          <option key={option.text} value={i}>
            {option.text}
          </option>
        ))}
      </select>
    </label>
  )
}
