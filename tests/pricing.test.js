import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateFare, driverPayout, formatFare, RATES, BOOKING_FEE_CENTS, isAirportPickup, normalizeSurge } from '../src/lib/pricing.js'
import { previewDiscounts, chargeOf } from '../src/lib/discounts.js'

// These expected values are also what the database trigger (migration 002) produces — keep them in sync.
test('standard fare: 5 mi / 15 min', () => assert.equal(calculateFare(5, 15, 'standard'), 1675))
test('premium fare: 5 mi / 15 min', () => assert.equal(calculateFare(5, 15, 'premium'), 3100))
test('xl fare: 5 mi / 15 min', () => assert.equal(calculateFare(5, 15, 'xl'), 450 + 5 * 230 + 15 * 30 + 200))
test('minimum fare applies to very short trips', () => {
  assert.equal(calculateFare(0.1, 1, 'standard'), RATES.standard.minimum + BOOKING_FEE_CENTS)
  assert.equal(calculateFare(0.1, 1, 'premium'), RATES.premium.minimum + BOOKING_FEE_CENTS)
})
test('unknown vehicle type falls back to standard', () => assert.equal(calculateFare(5, 15, 'spaceship'), 1675))

test('driver keeps 80%, stored value wins, old rows fall back to 80%', () => {
  assert.equal(driverPayout({ fare_cents: 1375, driver_payout_cents: 1100 }), 1100)
  assert.equal(driverPayout({ fare_cents: 1000 }), 800)
  assert.equal(driverPayout(null), 0)
})

test('formatFare', () => {
  assert.equal(formatFare(1375), '$13.75')
  assert.equal(formatFare(undefined), '$0.00')
})

test('minimum fares: standard $11, xl $15, premium $20', () => {
  assert.equal(RATES.standard.minimum, 1100)
  assert.equal(RATES.xl.minimum, 1500)
  assert.equal(RATES.premium.minimum, 2000)
  assert.equal(calculateFare(0.5, 2, 'standard'), 1300)
})

test('booking fee goes to RideUp; driver keeps 80% of the rest', () => {
  assert.equal(BOOKING_FEE_CENTS, 200)
  assert.equal(driverPayout({ fare_cents: 1626, booking_fee_cents: 200 }), 1141)
})
test('trip time is never priced faster than 2 min per mile', () => {
  // 10 mi claimed in 5 min is priced as 20 min
  assert.equal(calculateFare(10, 5, 'standard'), calculateFare(10, 20, 'standard'))
})
test('screenshot trip: 4.4 mi / 16 min normal, 35 min rush hour', () => {
  assert.equal(calculateFare(4.4, 16, 'standard'), 1626)
  assert.equal(calculateFare(4.4, 35, 'standard'), 2291)
})

test('LPIA pickups add the $5 airport fee and cost at least $24 (same numbers as the database test)', () => {
  const lpia = { lat: 25.0392, lng: -77.4655 }
  assert.equal(isAirportPickup(lpia), true)
  assert.equal(isAirportPickup({ lat: 25.04, lng: -77.35 }), false)
  assert.equal(calculateFare(10, 25, 'standard', { pickup: lpia }), 3225)
  assert.equal(calculateFare(10, 25, 'standard'), 2725)
  // A short airport pickup ($18 with the fee) is raised to the $24 airport minimum; the same trip elsewhere isn't.
  assert.equal(calculateFare(1, 3, 'standard', { pickup: lpia }), 2400)
  assert.equal(calculateFare(1, 3, 'standard'), 1300)
  // Airport to Coral Harbour (about 6 mi / 12 min), the first real booking: was $19.12, now $24.
  assert.equal(calculateFare(6, 12, 'standard', { pickup: lpia }), 2400)
})
test('discount preview matches the database: promo, then credit, rider pays at least $1; referrals are off', () => {
  assert.deepEqual(previewDiscounts(1410, { promo: { code: 'BIG', amount_cents: 5000 } }).charge, 100)
  assert.equal(previewDiscounts(1410, { referralPending: true }).charge, 1410)
  assert.equal(previewDiscounts(1410, { creditCents: 500 }).charge, 910)
  assert.equal(previewDiscounts(1410, { promo: { code: 'W', amount_cents: 500 }, creditCents: 2000 }).charge, 100)
  assert.equal(chargeOf({ fare_cents: 1410, promo_discount_cents: 500, credit_applied_cents: 0 }), 910)
})

test('busy-time pricing multiplies the trip part only, capped at 1.5x (same numbers as the database test)', () => {
  assert.equal(calculateFare(4.4, 16, 'standard', { surge: 1.3 }), 2054)
  const lpia = { lat: 25.0392, lng: -77.4655 }
  assert.equal(calculateFare(10, 25, 'standard', { pickup: lpia, surge: 1.5 }), Math.round(2525 * 1.5) + 500 + 200)
  assert.equal(normalizeSurge(3), 1.5)
  assert.equal(normalizeSurge(0.5), 1)
  assert.equal(normalizeSurge(undefined), 1)
})
test('an extra stop adds 3 minutes to the time floor (same numbers as the database test)', () => {
  // 6.38 mi through the stop, app claimed 1 min -> priced as 6.38*2 + 3 = 15.76 min
  assert.equal(calculateFare(6.38, 1, 'standard', { stop: true }), 1895)
  assert.equal(calculateFare(6.38, 30, 'standard', { stop: true }), calculateFare(6.38, 30, 'standard'))
})
