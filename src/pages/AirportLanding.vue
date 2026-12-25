<script setup>
import BrandLogo from '../components/BrandLogo.vue'
import ProofStrip from '../components/ProofStrip.vue'
import RiderQuotes from '../components/RiderQuotes.vue'
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { calculateFare, formatFare, formatAmount, AIRPORT, AIRPORT_FEE_CENTS, AIRPORT_MIN_FARE_CENTS, BOOKING_FEE_CENTS } from '../lib/pricing'
import { DRIVER_CANCEL_CREDIT_CENTS } from '../lib/policy'
import { applyLandingOffer, landingPill as pill, landingPillReady as pillReady, landingOfferCents as offerCents } from '../lib/landingOffer'
import { useSettings } from '../lib/settings'
import { trackStep } from '../lib/funnel'
import { tripLink } from '../lib/places'
import { SCHEDULING_ENABLED } from '../lib/features'

// Landing page for "Nassau airport taxi / ride" searches and airport ads. Example fares use the real pricing
// (normal traffic, RideUp Go, airport fee and booking fee included); the app shows the exact price first.
const router = useRouter()
// The first-ride offer (Admin › Promos) or an ad link's code, applied for them; the pill keeps its space while it loads.
applyLandingOffer()
const settings = useSettings()
const credit = DRIVER_CANCEL_CREDIT_CENTS > 0 ? formatAmount(DRIVER_CANCEL_CREDIT_CENTS) : ''
const trust = [
  'Price locked when you book',
  'No account, app or card',
  'Pay cash at drop-off',
  ...(credit ? [`${credit} credit if your driver cancels`] : []),
]
const pickup = { lat: AIRPORT.lat, lng: AIRPORT.lng }
// Each opens booking from the airport with the destination filled in and priced (src/lib/places.js).
const DESTINATIONS = [
  { name: 'Cable Beach & Baha Mar', miles: 6, minutes: 13, to: 'cable-beach' },
  { name: 'Love Beach & Old Fort Bay', miles: 5, minutes: 10 },
  { name: 'Downtown Nassau & cruise port', miles: 10.5, minutes: 24, to: 'downtown' },
  { name: 'Paradise Island & Atlantis', miles: 13, minutes: 30, to: 'paradise-island' },
]
const fromAirport = { path: '/book', query: { from: 'airport' } }

// The questions visitors have at the airport, answered from how the app works.
const faqs = computed(() => [
  { q: 'Where do I meet my driver?', a: 'Book from the arrivals area. You see your driver’s name, photo, car and plate, and you can message or call them in the app to agree the exact spot.' },
  { q: 'Can I use my phone number from home?', a: 'Yes. Numbers from the Bahamas, the US and Canada work as they are; for anywhere else, start with + and your country code. Your driver uses it to reach you at pickup.' },
  { q: 'Do I need to download an app?', a: 'No. Book right here in your browser with your name and mobile number. No account or card needed.' },
  { q: 'How much does it cost?', a: `Airport rides start at ${formatAmount(AIRPORT_MIN_FARE_CENTS)}. The fares above include the ${formatFare(AIRPORT_FEE_CENTS)} airport pickup fee and the ${formatFare(BOOKING_FEE_CENTS)} booking fee. Your exact price shows before you book and doesn’t change during the trip. At busy times it can cost more, and you see that before you book too.` },
  { q: 'What if no driver accepts, or my driver cancels?', a: `If no driver accepts, you pay nothing. If your driver cancels, we find you another driver at the same price${credit ? ` and add ${credit} credit to your account` : ''}.` },
  { q: 'Is there room for a group?', a: 'RideUp Go seats up to 4 riders. When RideUp XL is offered, it seats up to 6.' },
])
const fares = computed(() => DESTINATIONS.map((d) => ({
  ...d,
  fare: calculateFare(d.miles, d.minutes, 'standard', { pickup }),
  link: d.to ? tripLink('airport', d.to) : fromAirport,
})))

// The page title and description come from src/lib/seoPages.js (set by the router), like every public page.
onMounted(() => trackStep('landing'))
</script>

<template>
  <div class="min-h-dvh bg-[var(--color-surface)] text-[var(--color-text-primary)]">
    <nav class="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between">
      <router-link to="/" class="text-[20px] font-bold"><BrandLogo /></router-link>
      <router-link to="/book" class="inline-flex items-center min-h-[44px] px-2 -mr-2 text-[14px] font-semibold text-[var(--color-brand)]">Book a ride</router-link>
    </nav>

    <header class="max-w-5xl mx-auto px-5 pt-6 pb-10">
      <!-- One line tall whatever it says, so nothing moves when the offer arrives -->
      <div class="min-h-[30px] mb-4">
        <p v-if="pillReady && pill" class="inline-flex flex-wrap items-center gap-x-1.5 rounded-full bg-[#2b8659]/8 px-3 py-1.5 text-[13px] leading-[18px] text-[var(--color-brand)]">
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 7h.01M3 11.6V4a1 1 0 011-1h7.6a1 1 0 01.7.3l8.4 8.4a1 1 0 010 1.4l-7.6 7.6a1 1 0 01-1.4 0L3.3 12.3a1 1 0 01-.3-.7z"/></svg>
          <strong class="font-bold">{{ pill.title }}</strong>
          <span class="text-[var(--color-text-secondary)]">· {{ pill.note }}</span>
          <span v-if="pill.ends" class="text-[var(--color-text-secondary)]">· ends {{ pill.ends }}</span>
        </p>
      </div>
      <h1 class="text-[34px] md:text-[48px] leading-[1.05] font-bold tracking-tight max-w-2xl">Nassau airport rides with the price up front</h1>
      <p class="mt-4 text-[17px] text-[var(--color-text-secondary)] max-w-xl">Landed at Lynden Pindling (NAS)? Book from arrivals, see your exact price first, and pay your driver in cash at your hotel. No haggling at the curb.</p>
      <div class="mt-6 flex flex-wrap gap-3">
        <button @click="router.push(fromAirport)" class="px-6 py-4 rounded-2xl bg-[#2b8659] text-white font-bold text-[16px] shadow-[0_4px_16px_rgba(43,134,89,0.3)]">Book from the airport</button>
        <button v-if="SCHEDULING_ENABLED" @click="router.push(fromAirport)" class="px-6 py-4 rounded-2xl border-2 border-[var(--color-border)] font-semibold text-[16px]">Schedule a pickup</button>
      </div>
      <ul class="mt-5 grid gap-y-1.5 sm:grid-cols-2 sm:gap-x-5 max-w-lg text-[14px] text-[var(--color-text-secondary)]">
        <li v-for="t in trust" :key="t" class="flex gap-2"><svg class="w-4 h-4 mt-[3px] shrink-0 text-[var(--color-brand)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>{{ t }}</li>
      </ul>
      <ProofStrip class="mt-4" />
    </header>

    <section class="max-w-5xl mx-auto px-5 pb-10" aria-labelledby="fares-title">
      <h2 id="fares-title" class="text-[22px] font-bold mb-1">Typical fares from the airport</h2>
      <p class="text-[13px] text-[var(--color-text-muted)] mb-4">RideUp Go, normal traffic, including the {{ formatFare(AIRPORT_FEE_CENTS) }} airport pickup fee and {{ formatFare(BOOKING_FEE_CENTS) }} booking fee. Tap a trip to see its exact price now; it doesn’t change during the trip.</p>
      <ul class="rounded-2xl border border-[var(--color-border)] divide-y divide-[var(--color-border)] overflow-hidden">
        <li v-for="f in fares" :key="f.name">
          <router-link :to="f.link" class="flex items-center justify-between gap-3 px-5 py-4 hover:bg-[var(--color-surface-secondary)] transition-colors">
            <span>
              <span class="block font-semibold text-[15px]">{{ f.name }}</span>
              <span class="block text-[13px] text-[var(--color-text-muted)]">about {{ f.minutes }} min<template v-if="offerCents"> · <span class="font-semibold text-[var(--color-brand)]">{{ formatFare(Math.max(0, f.fare - offerCents)) }} {{ pill.title.startsWith('First ride') ? 'on your first ride' : 'with your code' }}</span></template></span>
            </span>
            <span class="flex items-center gap-2 ml-3">
              <span class="text-[18px] font-bold whitespace-nowrap">about {{ formatFare(f.fare) }}</span>
              <svg class="w-4 h-4 text-[var(--color-text-muted)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
            </span>
          </router-link>
        </li>
      </ul>
    </section>

    <RiderQuotes class="max-w-5xl mx-auto px-5 pb-10" />

    <section class="max-w-5xl mx-auto px-5 pb-10" aria-labelledby="guarantee-title">
      <div class="rounded-3xl bg-[#0F3D2A] text-white p-6 sm:p-8">
        <h2 id="guarantee-title" class="text-[22px] sm:text-[26px] font-bold mb-2">The RideUp Guarantee</h2>
        <p class="text-[16px] leading-[1.5] text-white/90 max-w-2xl">If your driver cancels, we find you another driver at the same price{{ credit ? ` and add ${credit} credit to your account` : ', automatically' }}. If no driver accepts, you pay nothing.</p>
        <p class="mt-2 text-[13px] text-white/75"><template v-if="credit">Credit once every 24 hours, used automatically on your next booking. </template><router-link to="/terms" class="underline underline-offset-2 inline-block py-2 -my-2">Terms</router-link></p>
      </div>
    </section>

    <section class="max-w-5xl mx-auto px-5 pb-14 grid md:grid-cols-3 gap-4" aria-label="How it works">
      <div class="rounded-2xl bg-[var(--color-surface-secondary)] p-5"><p class="font-bold mb-1">1. Book</p><p class="text-[14px] text-[var(--color-text-secondary)]">Enter where you’re going and see the price. No account? Book as a guest with just your name and mobile number.</p></div>
      <div class="rounded-2xl bg-[var(--color-surface-secondary)] p-5"><p class="font-bold mb-1">2. Meet your driver</p><p class="text-[14px] text-[var(--color-text-secondary)]">See your driver’s name, photo, car and plate. Message or call them in the app{{ settings.require_pickup_pin ? ', and use your PIN to start the trip' : '' }}.</p></div>
      <div class="rounded-2xl bg-[var(--color-surface-secondary)] p-5"><p class="font-bold mb-1">3. Ride and pay cash</p><p class="text-[14px] text-[var(--color-text-secondary)]">Share your trip with family, then pay your driver in cash at drop-off. No card needed.</p></div>
    </section>

    <!-- What visitors ask before they book -->
    <section class="max-w-3xl mx-auto px-5 pb-14" aria-labelledby="airport-faq-title">
      <h2 id="airport-faq-title" class="text-[22px] font-bold mb-4">Questions</h2>
      <div class="divide-y divide-[var(--color-border)] border-y border-[var(--color-border)]">
        <details v-for="f in faqs" :key="f.q" class="group">
          <summary class="flex items-center justify-between gap-4 py-4 min-h-[56px] cursor-pointer list-none text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
            {{ f.q }}
            <svg class="w-5 h-5 shrink-0 text-[var(--color-text-muted)] transition-transform group-open:rotate-180 motion-reduce:transition-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
          </summary>
          <p class="pb-5 -mt-1 text-[15px] leading-[1.6] text-[var(--color-text-secondary)]">{{ f.a }}</p>
        </details>
      </div>
    </section>

    <!-- Final call to action: the page never ends without a way to book -->
    <section class="bg-[var(--color-surface-secondary)] px-5 py-12 text-center" aria-labelledby="airport-cta-title">
      <h2 id="airport-cta-title" class="text-[26px] font-bold mb-2">Ready when you land</h2>
      <p class="text-[15px] text-[var(--color-text-secondary)] mb-6">See your exact fare in seconds. No account, app or card.</p>
      <button @click="router.push(fromAirport)" class="px-8 py-4 rounded-2xl bg-[#2b8659] text-white font-bold text-[16px] shadow-[0_4px_16px_rgba(43,134,89,0.3)]">Book from the airport</button>
      <p v-if="pill" class="mt-4 text-[14px] text-[var(--color-text-secondary)]"><strong class="text-[var(--color-brand)]">{{ pill.title }}</strong> · {{ pill.note }}</p>
    </section>

    <footer class="max-w-5xl mx-auto px-5 py-8 flex flex-wrap gap-x-6 gap-y-1 text-[14px] text-[var(--color-text-muted)]">
      <router-link to="/" class="py-2.5">RideUp home</router-link>
      <router-link to="/support" class="py-2.5">Help</router-link>
      <a href="tel:+12424529911" class="py-2.5">(242) 452-9911</a>
      <router-link to="/terms" class="py-2.5">Terms</router-link>
      <router-link to="/privacy" class="py-2.5">Privacy</router-link>
    </footer>
  </div>
</template>
