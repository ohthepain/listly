type AdminDualRangeFilterProps = {
  label: string
  minValue: string
  maxValue: string
  boundMin: number
  boundMax: number
  step: number
  onChange: (min: string, max: string) => void
  formatValue?: (value: number) => string
}

function parseBound(value: string, fallback: number): number {
  if (value.trim() === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function formatStoredValue(value: number, step: number): string {
  if (step >= 1) return String(Math.round(value))
  const decimals = String(step).includes('.') ? String(step).split('.')[1]?.length ?? 1 : 1
  return value.toFixed(decimals)
}

function formatRangeLabel(
  minValue: string,
  maxValue: string,
  boundMin: number,
  boundMax: number,
  formatValue: (value: number) => string,
): string {
  const hasMin = minValue.trim() !== ''
  const hasMax = maxValue.trim() !== ''
  if (!hasMin && !hasMax) return 'Any'

  const lo = hasMin ? parseBound(minValue, boundMin) : boundMin
  const hi = hasMax ? parseBound(maxValue, boundMax) : boundMax

  if (hasMin && hasMax) return `${formatValue(lo)} – ${formatValue(hi)}`
  if (hasMin) return `${formatValue(lo)}+`
  return `Up to ${formatValue(hi)}`
}

export function AdminDualRangeFilter({
  label,
  minValue,
  maxValue,
  boundMin,
  boundMax,
  step,
  onChange,
  formatValue = (value) => String(value),
}: AdminDualRangeFilterProps) {
  const sliderMin = parseBound(minValue, boundMin)
  const sliderMax = parseBound(maxValue, boundMax)
  const rangeSpan = boundMax - boundMin
  const minPercent =
    rangeSpan === 0 ? 0 : ((sliderMin - boundMin) / rangeSpan) * 100
  const maxPercent =
    rangeSpan === 0 ? 100 : ((sliderMax - boundMin) / rangeSpan) * 100

  const commitRange = (nextMin: number, nextMax: number) => {
    const clampedMin = Math.min(nextMin, nextMax)
    const clampedMax = Math.max(nextMin, nextMax)
    const atFullRange =
      clampedMin <= boundMin && clampedMax >= boundMax

    onChange(
      atFullRange || clampedMin <= boundMin
        ? ''
        : formatStoredValue(clampedMin, step),
      atFullRange || clampedMax >= boundMax
        ? ''
        : formatStoredValue(clampedMax, step),
    )
  }

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-xs text-[var(--ink-soft)]">{label}</span>
        <span className="shrink-0 text-xs font-medium text-[var(--ink)]">
          {formatRangeLabel(minValue, maxValue, boundMin, boundMax, formatValue)}
        </span>
      </div>
      <div className="dual-range-slider dual-range-slider--compact">
        <div className="dual-range-slider__track" />
        <div
          className="dual-range-slider__range"
          style={{ left: `${minPercent}%`, right: `${100 - maxPercent}%` }}
        />
        <input
          type="range"
          min={boundMin}
          max={boundMax}
          step={step}
          value={sliderMin}
          onChange={(e) => commitRange(Number(e.target.value), sliderMax)}
          className="dual-range-slider__input dual-range-slider__input--min"
          aria-label={`${label} minimum`}
        />
        <input
          type="range"
          min={boundMin}
          max={boundMax}
          step={step}
          value={sliderMax}
          onChange={(e) => commitRange(sliderMin, Number(e.target.value))}
          className="dual-range-slider__input dual-range-slider__input--max"
          aria-label={`${label} maximum`}
        />
      </div>
    </div>
  )
}

function CompactMinMaxField({
  label,
  minValue,
  maxValue,
  onMinChange,
  onMaxChange,
  step = 1,
}: {
  label: string
  minValue: string
  maxValue: string
  onMinChange: (value: string) => void
  onMaxChange: (value: string) => void
  step?: number
}) {
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-xs text-[var(--ink-soft)]">{label}</span>
      <div className="grid grid-cols-2 gap-1.5">
        <input
          type="number"
          min={0}
          step={step}
          value={minValue}
          onChange={(e) => onMinChange(e.target.value)}
          placeholder="Min"
          className="w-full min-w-0 rounded-lg border border-[var(--line)] px-2 py-1.5 text-sm"
        />
        <input
          type="number"
          min={0}
          step={step}
          value={maxValue}
          onChange={(e) => onMaxChange(e.target.value)}
          placeholder="Max"
          className="w-full min-w-0 rounded-lg border border-[var(--line)] px-2 py-1.5 text-sm"
        />
      </div>
    </div>
  )
}

export { CompactMinMaxField }
