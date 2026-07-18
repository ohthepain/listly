import { create } from 'zustand'
import type { PortfolioListingItem } from '../types/api'

type PortfolioState = {
  items: PortfolioListingItem[]
  selectedPortfolioId: string | null
  loading: boolean
  error: string | null
  setItems: (items: PortfolioListingItem[]) => void
  addItem: (item: PortfolioListingItem) => void
  removeItem: (id: string) => void
  setSelectedPortfolioId: (id: string | null) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
}

export const usePortfolioStore = create<PortfolioState>((set) => ({
  items: [],
  selectedPortfolioId: null,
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
    })),
  setSelectedPortfolioId: (selectedPortfolioId) => set({ selectedPortfolioId }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
}))
