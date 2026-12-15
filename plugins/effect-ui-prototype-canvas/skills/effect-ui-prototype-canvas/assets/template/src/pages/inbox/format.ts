// Fixed reference time, so the mock data reads the same on every visit and
// in screenshots. A real build would pass Date.now().
const now = Date.UTC(2026, 10, 28, 17, 0)

export const formatTime = (iso: string): string => {
  const minutes = Math.round((now - Date.parse(iso)) / 60_000)
  if (minutes < 60) return `${minutes}m`
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)}h`
  return `${Math.round(minutes / (60 * 24))}d`
}
