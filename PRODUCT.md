# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Hosts:** community organizers in Vietnam running recurring events: tech and startup meetups, clubs, run groups, workshops, supper clubs. Typically 10 to 500 guests. They create the event, share one link, manage the guest list, message guests and check people in at the door, often from a phone.
- **Guests:** people who get a link in Zalo, Messenger, Facebook groups or Discord, open it on a phone, decide whether to go, and register in seconds. Many come back to the same host's events.
- First hosts are in Vietnam (confirmed by Four, 2026-12-01). Specific cities and communities are not decided yet.

## Product Purpose

Ligma lets anyone publish a good event page in under two minutes, collect RSVPs, communicate with guests, and run check-in. Success: a host's guests register without friction, show up, and follow the host's calendar for the next event.

## Positioning

Built around recurring community events, not one-off links: hosts run series (weekly meetups, monthly salons) on a calendar guests follow. Made for how Vietnamese communities actually share and pay, bilingual from day one, rather than a US product translated later.

## Operating Context

- Links are shared in chat apps and social groups; the first view is almost always a phone in portrait, often on mobile data.
- Check-in happens at a venue door on a host's or helper's phone, under poor light and spotty connectivity.
- Times are shown in the event's time zone (Vietnam is UTC+7), with the viewer's zone alongside when it differs.

## Capabilities and Constraints

- MVP scope follows the plan doc (https://claude.ai/artifact/VB5kNyvWWwkSLTeww3GwFj): accounts (email magic link, Google), event pages (cover, description, time zone, in-person or online, capacity, public or unlisted), registration (one-click RSVP, custom questions, approval mode, waitlist), calendars guests can follow, guest management, email invites and reminders, mobile-web QR check-in, co-hosts.
- **Language:** the UI ships in both Vietnamese and English. Vietnamese strings run longer and use stacked diacritics; every layout and typeface must handle full Vietnamese text.
- **Payments:** deferred. Stripe is unavailable to a Vietnam company. The likely direction is VietQR via payOS paid straight to each host, but nothing is decided. No paid-ticket UI should promise a payment flow yet.
- **Stack:** TanStack Start on Cloudflare Workers, Bun, D1 + Drizzle, Better Auth, Tailwind CSS v4.
- **Name:** "Ligma" is a working name (Four, 2026-12-01) and may change. Keep the name easy to swap: no logo that depends on its letterforms.

## Brand Commitments

None binding yet (Four, 2026-12-01): no logo, colors, typeface or voice has been chosen. The clickable prototype (https://claude.ai/artifact/3wbaJ5MXHoZL3XPk4VvGYS) is exploratory evidence, not a commitment.

## Evidence on Hand

- No real hosts, events, guests, testimonials, logos or usage numbers exist yet. Any event, host or guest shown in the UI is demonstration content and must read as such; never invent customer names, counts or claims as real.
- No photography or illustration assets exist yet.

## Product Principles

1. **The event page is the product.** Most people only ever see one event page on a phone; it must load fast, read clearly in either language, and make registering obvious.
2. **Series over one-offs.** Every screen should make the next event and the host's calendar easy to find and follow.
3. **Hosts at the door.** Host tools work one-handed on a phone, in a crowd, on a weak connection.
4. **Local by default.** Vietnamese is a first-class language, not a translation; dates, times, names and sharing follow local habits.

## Accessibility & Inclusion

- WCAG 2.2 AA contrast and keyboard access as the floor.
- Full Vietnamese diacritics must render correctly in every typeface used; no face without complete Vietnamese coverage.
