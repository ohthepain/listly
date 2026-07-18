/** Extract Airbnb room ID from a URL or raw numeric id. */
export function parseAirbnbRoomId(input: string): string | null {
  const trimmed = input.trim()
  if (/^\d+$/.test(trimmed)) return trimmed

  try {
    const url = trimmed.startsWith('http') ? new URL(trimmed) : new URL(`https://${trimmed}`)
    const match = url.pathname.match(/\/rooms\/(\d+)/)
    return match?.[1] ?? null
  } catch {
    return null
  }
}

export function airbnbRoomUrl(airbnbId: string): string {
  return `https://www.airbnb.com/rooms/${airbnbId}`
}
