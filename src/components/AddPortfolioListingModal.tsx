import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { addPortfolioListing } from '../lib/api'
import type { PortfolioListingItem } from '../types/api'

type AddPortfolioListingModalProps = {
  open: boolean
  onClose: () => void
  onAdded: (item: PortfolioListingItem) => void
}

export function AddPortfolioListingModal({
  open,
  onClose,
  onAdded,
}: AddPortfolioListingModalProps) {
  const [url, setUrl] = useState('')
  const [nickname, setNickname] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setUrl('')
    setNickname('')
    setError(null)
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!url.trim()) return
    setAdding(true)
    setError(null)
    try {
      const item = await addPortfolioListing({
        url: url.trim(),
        nickname: nickname.trim() || undefined,
      })
      onAdded(item)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add listing')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-black/30"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-listing-title"
        className="relative w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="add-listing-title" className="text-lg font-semibold">
              Add listing
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">
              Paste the Airbnb listing URL to add it to your portfolio.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[var(--ink-soft)] hover:bg-black/[0.05]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Listing URL</span>
            <input
              ref={inputRef}
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.airbnb.com/rooms/123456789"
              className="w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
              required
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">
              Nickname <span className="font-normal text-[var(--ink-soft)]">(optional)</span>
            </span>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="e.g. Mission flat"
              className="w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-black/[0.03]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adding || !url.trim()}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {adding ? 'Scraping from Airbnb…' : 'Add listing'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
