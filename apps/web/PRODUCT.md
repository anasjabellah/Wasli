# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user of the web dashboard is the center administrator of a tutoring center. They set up the center’s students, parents, teachers, classes, rooms, and schedules, and they watch the live exit queue.

The same product includes the people in that queue:

- A teacher prepares students from their class queue, can delay preparation with a reason, and marks a student ready.
- Reception watches the center queue, searches it, and confirms handover.
- A parent uses the mobile app to announce arrival, follow the request, and show the code once the student is ready. The web dashboard tells a parent account that arrival, status, and the code belong in the mobile app.

## Product Purpose

Wasli coordinates student pickup for a tutoring center. The administrator keeps one center’s records and can see who is leaving. A parent starts a request on arrival. A teacher prepares the student. A staff member confirms handover.

The job is done when that handover is confirmed against the code, for the student and session the center already has on record.

## Positioning

One shared exit queue for the center. One active request per student in a class session. The code is shown to the parent only when the student is ready, and a staff member checks it before the student leaves. Another center’s records are not part of this queue.

## Operating Context

Tutoring centers (centres de soutien) in Morocco, at student dismissal.

The parent is at the center and uses the mobile app. The teacher is with the class. Reception is at the exit. The administrator uses the web dashboard for the directory and the current queue. The public site introduces the product in French and Arabic.

## Capabilities and Constraints

The web app is the public site and the center dashboard: overview, pickups, students, parents and parent–student links, teachers, classes, rooms, schedules, history, reports, and settings. Staff roles are center administrator, teacher, and reception. A platform administrator can manage centers and is not a member of a center.

The parent app is the Expo mobile app. From it, a parent can start a pickup for a linked student, follow the request, and see the code when the student is ready. This file’s design platform remains the web app. The mobile visual system is not recorded here.

Request tracking currently asks the API. Push notifications and Socket.IO are not connected.

Durable constraints:

- French and Arabic are both first-class, including right-to-left layout.
- A center’s students, parents, classes, and pickups never mix with another center.
- The code appears only when the student is ready. A staff member confirms handover. The product does not release a student on its own.
- Only one active pickup can exist for a student in a class session.
- Out of scope: GPS, WhatsApp, payments, facial recognition, multiple branches, and subscription billing.

Parent–student links record the relationship and whether that parent may request a pickup. Those meanings stay as stored.

## Brand Commitments

The product name is Wasli.

The dashboard and parent app speak French and Arabic in an operational voice. The public homepage also displays the English lines “Goodbye Chaos.”, “Hello Smart Pickup.”, and “Make Every Pickup Simpler.” The French product line on that page is “La sortie des élèves, dans une seule file.”

## Evidence on Hand

Shipped copy and screens, not customer proof:

- Public homepage: `apps/web/src/components/marketing/home.tsx`
- Dashboard copy: `apps/web/src/components/app/copy.ts`
- Parent mobile screens: `apps/mobile/src/app`

The repository README still describes an early milestone and says login and pickup screens are not built. The shipped app is ahead of that note. Do not use the README as the feature list.

No testimonials, case studies, pricing, press, or brand book are in the repo. Do not invent them.

## Product Principles

- The administrator works from one center’s real records, not a sample queue.
- Pickup is one queue, with one active request per student per session.
- Handover is a person’s confirmation. The code stays hidden until the student is ready.
- French and Arabic, including right-to-left layout, are part of the product rather than a later translation pass.
- Wasli coordinates the exit. It does not add location, chat, payments, recognition, extra branches, or billing.
