# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary audience.** Prospective freelance clients who need to turn a prototype or spreadsheet into a web app, commission a custom service-order system, or recover an app that loses data. They should be able to recognize the workflow and understand the result in plain language.
- **Secondary audience.** Technical evaluators who want to verify the architecture, role-based access, concurrent update handling, upload safeguards, and tests. The case study and README provide room for those details.

## Product Purpose

Service Order Rescue is a before-and-after portfolio demo for the fictional Ipe Repair Workshop. It follows service order #1042 from intake to bench work and back to Reception for an A4 PDF report with the attached service photo.

The intended first encounter is a 60–90 second video or a GIF of #1042. It shows the isolated browser prototype, the shared order in the repaired app, and the finished PDF with its photo. The one-click demo follows, with independent Reception and Technician browser profiles and a link to the `/before` comparison. The case study or README is the final layer. The root page must also work as a standalone entry point by explaining what the demo does, what each role can do, and how to open the comparison.

## Positioning

The comparison lets visitors reproduce the original failure. In `/before`, a service update saved in one browser profile stays in that profile. In the repaired app, Reception can reload the same order in a separate profile and see the Technician's saved update. The final report carries the original customer complaint, the work and verification results, and the attached photo when present.

## Operating Context

- **Reception** creates orders, checks their status and work records, and downloads completed PDF reports.
- **Technician** starts service, records work and verification results, attaches a photo, and completes the order after verification.
- Visitors can use two independent browser profiles to observe the handoff. The demo uses fictional sample records, with #1042 as the walkthrough order.

## Capabilities and Constraints

- The responsive web app uses Next.js, FastAPI, and PostgreSQL. The shared workflow relies on backend role permissions, version checks for conflicting updates, validated photo uploads, and server-generated PDF reports.
- Keep the repository, interface, and generated report labels in English. Preserve the `/before` route and the standalone `demo-before/` snapshot.
- Design work is local on the feature branch. Changes to the main branch and publication require separate authorization. Preserve the existing authentication, role permissions, rate limits, SQL migrations, same-origin API proxy, and business rules during UI work.

## Brand Commitments

Ipe Repair Workshop is a fictional workshop. Preserve the established industrial service-manual identity. The interface should feel like a clean, dependable service desk tool. Use the language of intake, repair, and verification in visitor-facing copy.

## Evidence on Hand

- The repository contains the runnable demo, the [standalone browser prototype](demo-before/), and the [browser workflow tests](tests/browser.cjs).
- The local planning archive contains the original two-profile screenshot, mobile and desktop captures of the repaired app, and sample service-report PDFs, including a report with a photo. The workshop, customers, and service records in these materials are fictional.

## Product Principles

- Make the handoff visible through the same order number, saved work, and final report.
- Make the available actions clear for each role at every order state.
- Make the demo understandable from a direct link in plain operational language.

## Accessibility & Inclusion

Support keyboard navigation with visible focus and keep the core workflow usable on mobile and desktop, including at 360 CSS pixels wide. Use clear English labels and descriptive alternative text.
