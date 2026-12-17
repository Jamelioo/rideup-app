// What a rider typed in the landing page's booking box, handed to the booking screen so they never type it twice.
// Each end is a chosen place ({ address, lat, lng }), just what was typed ({ text }), or null.
// Memory only: a reload or a shared link starts clean, and the booking screen takes it once.
let draft = null

export function setTripDraft(pickup, dropoff) {
  const clean = (end) => {
    if (end && Number.isFinite(end.lat) && Number.isFinite(end.lng) && typeof end.address === 'string') {
      return { address: end.address, lat: end.lat, lng: end.lng }
    }
    const text = typeof end?.text === 'string' ? end.text.trim().slice(0, 200) : ''
    return text ? { text } : null
  }
  const next = { pickup: clean(pickup), dropoff: clean(dropoff) }
  draft = next.pickup || next.dropoff ? next : null
}

export function takeTripDraft() {
  const d = draft
  draft = null
  return d
}
