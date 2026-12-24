export const SliderField = ({ label, value, onChange, max = 1, step = 0.01, digits = 2 }) => (
  <label className="block">
    <span className="mb-1 flex items-center justify-between text-sm">
      {label}
      <span className="font-mono text-xs text-muted">{value.toFixed(digits)}</span>
    </span>
    <input
      type="range"
      min="0"
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="h-7 w-full cursor-pointer accent-ink disabled:cursor-not-allowed"
    />
  </label>
);

export const ColorField = ({ label, value, onChange }) => (
  <label className="flex items-center gap-3 text-sm">
    <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
    <span className="flex-1">{label}</span>
    <span className="font-mono text-xs text-muted">{value}</span>
  </label>
);
