import { create } from 'zustand'
import type { ListingSummary } from '../types/api'

type ListingsState = {
  listings: ListingSummary[]
  selectedId: string | null
  loading: boolean
  error: string | null
  setListings: (listings: ListingSummary[]) => void
  patchListing: (id: string, patch: Partial<ListingSummary>) => void
  setSelectedId: (id: string | null) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
}

export const useListingsStore = create<ListingsState>((set) => ({
  listings: [],
  selectedId: null,
  loading: false,
  error: null,
  setListings: (listings) => set({ listings }),
  patchListing: (id, patch) =>
    set((state) => ({
      listings: state.listings.map((listing) =>
        listing.id === id ? { ...listing, ...patch } : listing,
      ),
    })),
  setSelectedId: (selectedId) => set({ selectedId }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
}))
