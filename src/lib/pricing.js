// Fare calculation for on-demand rides — point-to-point, priced by distance + time.

export const RATES = {
  standard: { base: 250, perMile: 140, perMinute: 35, minimum: 1100 }, // small cars (Fit, March…): $2.50 + $1.40/mi + $0.35/min, $11 min
  xl:       { base: 450, perMile: 230, perMinute: 30, minimum: 1500 },
  premium:  { base: 700, perMile: 320, perMinute: 40, minimum: 2000 },
}

// $2 per trip kept by RideUp (covers maps, texts and support); drivers keep 80% of everything else.
export const BOOKING_FEE_CENTS = 200
// Driver share of the fare after the booking fee. Must match set_ride_fee() (migration 023).
export const DRIVER_SHARE = 0.8
// Never price a trip faster than 30 mph average (2 min per mile), whatever trip time the app sends.
export const MIN_MINUTES_PER_MILE = 2

// $5.00 for pickups at Lynden Pindling International Airport (about 1 mile around the terminals), and airport
// pickups never cost less than $24 in total (the cheapest taxi zone from LPIA is $24). Part of the fare, so the
// driver keeps 80% of it. Must match is_airport_pickup() (migration 009) and guard_rides_insert (migration 023).
export const AIRPORT = { lat: 25.039, lng: -77.4662, radiusMiles: 1 }
export const AIRPORT_FEE_CENTS = 500
export const AIRPORT_MIN_FARE_CENTS = 2400

export function isAirportPickup(point) {
  if (point?.lat == null || point?.lng == null) return false
  const rad = (d) => (d * Math.PI) / 180
  const a = Math.sin(rad(point.lat - AIRPORT.lat) / 2) ** 2 +
    Math.cos(rad(AIRPORT.lat)) * Math.cos(rad(point.lat)) * Math.sin(rad(point.lng - AIRPORT.lng) / 2) ** 2
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(a))) <= AIRPORT.radiusMiles
}

// One extra stop on the way: priced on the whole route, plus a few minutes for the stop itself.
export const STOP_MINUTES = 3

// Busy-time pricing: when ride requests near the pickup outnumber free drivers, the trip part of the fare
// (not the airport or booking fee) goes up, never more than 1.5×. Set by the database (surge_multiplier_at).
export const MAX_SURGE = 1.5
export const normalizeSurge = (m) => Math.min(MAX_SURGE, Math.max(1, Math.round((Number(m) || 1) * 100) / 100))

// Upfront price: max(base + distance + time, minimum) × busy-time multiplier + airport fee + booking fee, and at
// least $24 for an airport pickup. Must match guard_rides_insert (migration 023). Pass { pickup } so airport pickups are priced right,
// { surge } for busy times and { stop: true } when the trip has an extra stop.
export function calculateFare(distanceMiles, durationMinutes, vehicleType = 'standard', { pickup = null, surge = 1, stop = false } = {}) {
  const rate = RATES[vehicleType] || RATES.standard
  const minutes = Math.max(durationMinutes || 0, (distanceMiles || 0) * MIN_MINUTES_PER_MILE + (stop ? STOP_MINUTES : 0))
  const trip = rate.base + distanceMiles * rate.perMile + minutes * rate.perMinute
  const fare = Math.round(Math.max(Math.round(trip), rate.minimum) * normalizeSurge(surge)) + BOOKING_FEE_CENTS
  return isAirportPickup(pickup) ? Math.max(fare + AIRPORT_FEE_CENTS, AIRPORT_MIN_FARE_CENTS) : fare
}

// What the driver keeps: 80% of the fare excluding the booking fee. Rides store it; older rows fall back
// to the same rule.
export function driverPayout(ride) {
  if (ride?.driver_payout_cents != null) return ride.driver_payout_cents
  const fare = ride?.fare_cents || 0
  return Math.round((fare - (ride?.booking_fee_cents || 0)) * DRIVER_SHARE)
}

export function formatFare(cents) {
  return '$' + ((cents || 0) / 100).toFixed(2)
}

// Prices in marketing copy: "$5" for whole dollars, "$1.25" otherwise.
export function formatAmount(cents) {
  return (cents || 0) % 100 === 0 ? `$${(cents || 0) / 100}` : formatFare(cents)
}

export const VEHICLE_TYPES = [
  { id: 'standard', name: 'RideUp Go', capacity: 4, icon: '🚗', desc: 'Everyday rides, nearby drivers' },
  { id: 'xl', name: 'RideUp XL', capacity: 6, icon: '🚙', desc: 'More room for groups' },
  { id: 'premium', name: 'RideUp Premium', capacity: 4, icon: '🚘', desc: 'Newer vehicles, top-rated drivers' },
]
