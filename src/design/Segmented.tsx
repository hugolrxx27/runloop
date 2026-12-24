interface Props<T extends string> { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }
export function Segmented<T extends string>({ label, value, options, onChange }: Props<T>) {
  return <div className="seg" role="radiogroup" aria-label={label}>{options.map(([v, text]) => <button key={v} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>;
}
