import 'dotenv/config'

export function getMapTilerApiKeyFromEnv(): string {
  return (
    process.env.VITE_MAPTILER_API_KEY?.trim() ||
    process.env.MAPTILER_API_KEY?.trim() ||
    String(import.meta.env.VITE_MAPTILER_API_KEY ?? '').trim()
  )
}
