import { SlidersHorizontal, X } from 'lucide-react'
import {
  countActiveFilters,
  formatPriceFilterLabel,
  PLACE_TYPE_OPTIONS,
  PRICE_FILTER_MAX,
  PRICE_FILTER_MIN,
  PRICE_FILTER_STEP,
} from '../lib/listing-filters'
import { useListingFiltersStore } from '../stores/listing-filters'

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

type RangeFieldProps = {
  label: string
  minValue: number | null
  maxValue: number | null
  onMinChange: (value: number | null) => void
  onMaxChange: (value: number | null) => void
  step?: number
}

function RangeField({
  label,
  minValue,
  maxValue,
  onMinChange,
  onMaxChange,
  step = 1,
}: RangeFieldProps) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-[var(--ink)]">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-xs text-[var(--ink-soft)]">Min</span>
          <input
            type="number"
            min={0}
            step={step}
            value={minValue ?? ''}
            onChange={(e) => onMinChange(parseOptionalNumber(e.target.value))}
            placeholder="Any"
            className="w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-[var(--ink-soft)]">Max</span>
          <input
            type="number"
            min={0}
            step={step}
            value={maxValue ?? ''}
            onChange={(e) => onMaxChange(parseOptionalNumber(e.target.value))}
            placeholder="Any"
            className="w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
          />
        </label>
      </div>
    </div>
  )
}

type PriceRangeSliderProps = {
  minValue: number | null
  maxValue: number | null
  onChange: (min: number | null, max: number | null) => void
}

function PriceRangeSlider({ minValue, maxValue, onChange }: PriceRangeSliderProps) {
  const sliderMin = minValue ?? PRICE_FILTER_MIN
  const sliderMax = maxValue ?? PRICE_FILTER_MAX
  const rangeSpan = PRICE_FILTER_MAX - PRICE_FILTER_MIN
  const minPercent =
    rangeSpan === 0 ? 0 : ((sliderMin - PRICE_FILTER_MIN) / rangeSpan) * 100
  const maxPercent =
    rangeSpan === 0 ? 100 : ((sliderMax - PRICE_FILTER_MIN) / rangeSpan) * 100

  const commitRange = (nextMin: number, nextMax: number) => {
    const clampedMin = Math.min(nextMin, nextMax)
    const clampedMax = Math.max(nextMin, nextMax)
    const atFullRange =
      clampedMin <= PRICE_FILTER_MIN && clampedMax >= PRICE_FILTER_MAX

    onChange(
      atFullRange || clampedMin <= PRICE_FILTER_MIN ? null : clampedMin,
      atFullRange || clampedMax >= PRICE_FILTER_MAX ? null : clampedMax,
    )
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-[var(--ink)]">Nightly price</p>
        <p className="text-sm font-semibold text-[var(--ink)]">
          {formatPriceFilterLabel(minValue, maxValue)}
        </p>
      </div>
      <div className="dual-range-slider">
        <div className="dual-range-slider__track" />
        <div
          className="dual-range-slider__range"
          style={{ left: `${minPercent}%`, right: `${100 - maxPercent}%` }}
        />
        <input
          type="range"
          min={PRICE_FILTER_MIN}
          max={PRICE_FILTER_MAX}
          step={PRICE_FILTER_STEP}
          value={sliderMin}
          onChange={(e) => commitRange(Number(e.target.value), sliderMax)}
          className="dual-range-slider__input dual-range-slider__input--min"
          aria-label="Minimum nightly price"
        />
        <input
          type="range"
          min={PRICE_FILTER_MIN}
          max={PRICE_FILTER_MAX}
          step={PRICE_FILTER_STEP}
          value={sliderMax}
          onChange={(e) => commitRange(sliderMin, Number(e.target.value))}
          className="dual-range-slider__input dual-range-slider__input--max"
          aria-label="Maximum nightly price"
        />
      </div>
      <div className="mt-2 flex justify-between text-xs text-[var(--ink-soft)]">
        <span>${PRICE_FILTER_MIN}</span>
        <span>${PRICE_FILTER_MAX}+</span>
      </div>
    </div>
  )
}

export function MapFilters() {
  const filters = useListingFiltersStore((s) => s.filters)
  const panelOpen = useListingFiltersStore((s) => s.panelOpen)
  const setPanelOpen = useListingFiltersStore((s) => s.setPanelOpen)
  const togglePlaceType = useListingFiltersStore((s) => s.togglePlaceType)
  const setFilterField = useListingFiltersStore((s) => s.setFilterField)
  const setPriceRange = useListingFiltersStore((s) => s.setPriceRange)
  const resetFilters = useListingFiltersStore((s) => s.resetFilters)
  const activeCount = countActiveFilters(filters)

  return (
    <div className="pointer-events-none absolute left-4 top-4 z-10 flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={() => setPanelOpen(!panelOpen)}
        className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-medium shadow-md"
      >
        <SlidersHorizontal className="h-4 w-4" />
        Filters
        {activeCount > 0 ? (
          <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-semibold text-white">
            {activeCount}
          </span>
        ) : null}
      </button>

      {panelOpen ? (
        <div className="pointer-events-auto w-[min(100vw-2rem,22rem)] rounded-2xl border border-[var(--line)] bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
            <h2 className="text-base font-semibold">Filters</h2>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              className="rounded-lg p-1 text-[var(--ink-soft)] hover:bg-[var(--surface)]"
              aria-label="Close filters"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-[min(70vh,32rem)] space-y-6 overflow-y-auto px-4 py-4">
            <section>
              <h3 className="mb-3 text-sm font-semibold">Type of place</h3>
              <div className="space-y-2">
                {PLACE_TYPE_OPTIONS.map((option) => {
                  const checked = filters.placeTypes.includes(option.id)
                  return (
                    <label
                      key={option.id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border border-[var(--line)] px-3 py-2.5 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePlaceType(option.id)}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      {option.label}
                    </label>
                  )
                })}
              </div>
            </section>

            <section>
              <h3 className="mb-3 text-sm font-semibold">Price range</h3>
              <p className="mb-4 text-xs text-[var(--ink-soft)]">
                Based on tonight&apos;s price, or the next available night.
              </p>
              <PriceRangeSlider
                minValue={filters.priceMin}
                maxValue={filters.priceMax}
                onChange={setPriceRange}
              />
            </section>

            <section>
              <h3 className="mb-3 text-sm font-semibold">Rooms and beds</h3>
              <div className="space-y-4">
                <RangeField
                  label="Bedrooms"
                  minValue={filters.bedroomsMin}
                  maxValue={filters.bedroomsMax}
                  onMinChange={(value) => setFilterField('bedroomsMin', value)}
                  onMaxChange={(value) => setFilterField('bedroomsMax', value)}
                />
                <RangeField
                  label="Beds"
                  minValue={filters.bedsMin}
                  maxValue={filters.bedsMax}
                  onMinChange={(value) => setFilterField('bedsMin', value)}
                  onMaxChange={(value) => setFilterField('bedsMax', value)}
                />
                <RangeField
                  label="Bathrooms"
                  minValue={filters.bathroomsMin}
                  maxValue={filters.bathroomsMax}
                  step={0.5}
                  onMinChange={(value) => setFilterField('bathroomsMin', value)}
                  onMaxChange={(value) => setFilterField('bathroomsMax', value)}
                />
              </div>
            </section>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] px-4 py-3">
            <button
              type="button"
              onClick={resetFilters}
              className="text-sm font-medium text-[var(--ink-soft)] underline"
            >
              Clear all
            </button>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
            >
              Show results
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
