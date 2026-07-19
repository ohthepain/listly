import { create } from 'zustand'
import type { PortfolioListingItem, ListingSummary } from '../types/api'
import { fetchPortfolioCompListings } from '../lib/api'

type PortfolioState = {
  items: PortfolioListingItem[]
  selectedPortfolioId: string | null
  compListings: ListingSummary[]
  loading: boolean
  error: string | null
  setItems: (items: PortfolioListingItem[]) => void
  addItem: (item: PortfolioListingItem) => void
  removeItem: (id: string) => void
  setSelectedPortfolioId: (id: string | null) => void
  setCompListings: (listings: ListingSummary[]) => void
  loadCompListings: (portfolioListingId: string | null) => Promise<void>
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
}

export const usePortfolioStore = create<PortfolioState>((set, get) => ({
  items: [],
  selectedPortfolioId: null,
  compListings: [],
  loading: false,
  error: null,
  setItems: (items) => set({ items }),
  addItem: (item) =>
    set((s) => ({
      items: s.items.some((i) => i.id === item.id)
        ? s.items.map((i) => (i.id === item.id ? item : i))
        : [...s.items, item],
    })),
  removeItem: (id) =>
    set((s) => ({
      items: s.items.filter((i) => i.id !== id),
      selectedPortfolioId:
        s.selectedPortfolioId === id ? null : s.selectedPortfolioId,
      compListings: s.selectedPortfolioId === id ? [] : s.compListings,
    })),
  setSelectedPortfolioId: (selectedPortfolioId) => set({ selectedPortfolioId }),
  setCompListings: (compListings) => set({ compListings }),
  loadCompListings: async (portfolioListingId) => {
    if (!portfolioListingId) {
      set({ compListings: [] })
      return
    }

    set({ compListings: [] })

    try {
      const listings = await fetchPortfolioCompListings(portfolioListingId)
      if (get().selectedPortfolioId === portfolioListingId) {
        set({ compListings: listings })
      }
    } catch {
      if (get().selectedPortfolioId === portfolioListingId) {
        set({ compListings: [] })
      }
    }
  },
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
}))
