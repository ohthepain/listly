import { useMemo } from 'react'
import { create } from 'zustand'
import {
  applyListingFilters,
  applyPortfolioFocusFilter,
  DEFAULT_LISTING_FILTERS,
  mergeListingsById,
  type ListingFilters,
  type PlaceTypeId,
} from '../lib/listing-filters'
import { useListingsStore } from './listings'
import { usePortfolioStore } from './portfolio'

type ListingFiltersState = {
  filters: ListingFilters
  panelOpen: boolean
  setPanelOpen: (open: boolean) => void
  togglePlaceType: (placeType: PlaceTypeId) => void
  setFilterField: <K extends keyof ListingFilters>(
    key: K,
    value: ListingFilters[K],
  ) => void
  setPriceRange: (min: number | null, max: number | null) => void
  resetFilters: () => void
}

export const useListingFiltersStore = create<ListingFiltersState>((set) => ({
  filters: DEFAULT_LISTING_FILTERS,
  panelOpen: false,
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  togglePlaceType: (placeType) =>
    set((state) => {
      const selected = new Set(state.filters.placeTypes)
      if (selected.has(placeType)) selected.delete(placeType)
      else selected.add(placeType)
      return {
        filters: {
          ...state.filters,
          placeTypes: [...selected] as PlaceTypeId[],
        },
      }
    }),
  setFilterField: (key, value) =>
    set((state) => ({
      filters: { ...state.filters, [key]: value },
    })),
  setPriceRange: (priceMin, priceMax) =>
    set((state) => ({
      filters: { ...state.filters, priceMin, priceMax },
    })),
  resetFilters: () => set({ filters: DEFAULT_LISTING_FILTERS }),
}))

export function useFilteredListings() {
  const boundsListings = useListingsStore((s) => s.listings)
  const filters = useListingFiltersStore((s) => s.filters)
  const selectedPortfolioId = usePortfolioStore((s) => s.selectedPortfolioId)
  const compListings = usePortfolioStore((s) => s.compListings)
  const portfolioItems = usePortfolioStore((s) => s.items)

  return useMemo(() => {
    const merged = mergeListingsById(boundsListings, compListings)
    const filtered = applyListingFilters(merged, filters)

    if (!selectedPortfolioId) return filtered

    const focusedIds = new Set(compListings.map((listing) => listing.id))
    const portfolioItem = portfolioItems.find(
      (item) => item.id === selectedPortfolioId,
    )
    if (portfolioItem) focusedIds.add(portfolioItem.listing.id)

    return applyPortfolioFocusFilter(filtered, focusedIds)
  }, [
    boundsListings,
    compListings,
    filters,
    portfolioItems,
    selectedPortfolioId,
  ])
}
