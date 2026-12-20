# SkyEagle Studio — Manual Steps Checklist

Complete these after the code is deployed to Vercel.

## 1. Deploy
- [ ] Push the repository to Vercel (it auto-deploys via `vercel.json`).

## 2. DNS / Redirect (critical for sitelinks & canonical SEO)
- [ ] Point DNS `www.skyeaglestudio.com` → Vercel.
- [ ] Confirm the non-www apex `skyeaglestudio.com` 301-redirects to `https://www.skyeaglestudio.com/` (handled by `vercel.json`).

## 3. Google Search Console
- [ ] Add and verify property `https://www.skyeaglestudio.com/` (verification meta tag already in all pages).
- [ ] Submit sitemap: `https://www.skyeaglestudio.com/sitemap.xml`
- [ ] Request indexing for these key URLs:
  - `https://www.skyeaglestudio.com/`
  - `https://www.skyeaglestudio.com/services`
  - `https://www.skyeaglestudio.com/projects`
  - `https://www.skyeaglestudio.com/about`
  - `https://www.skyeaglestudio.com/contact`
  - `https://www.skyeaglestudio.com/blog`

## 4. Google Business Profile
- [ ] Create/claim the "SkyEagle Studio" Lahore, Pakistan profile (helps brand sitelinks + local trust).

## 5. Contact form email delivery
Add these Vercel project Environment Variables (Project Settings → Environment Variables):
- [ ] `RESEND_API_KEY` — from https://resend.com (recommended)
- [ ] `RESEND_FROM` — e.g. `SkyEagle Studio <onboarding@resend.dev>`
- [ ] `CONTACT_TO` — e.g. `infoskyeagle12@gmail.com`
- [ ] Optional SMTP fallback: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`

Then test end-to-end: submit the contact form → confirm email arrives → confirm submission saved in Firebase `/queries`.

## 6. Real testimonials (do NOT invent reviews)
- [ ] Seed 2–3 real client reviews into Firebase `reviews_approved` (via Firebase console or admin panel) so the home page shows real testimonials instead of the empty state.
- [ ] Each review: name, role, company, message, star rating (photo optional).

## 7. Verify production performance
- [ ] Run Lighthouse (mobile) on `https://www.skyeaglestudio.com/` — target 95+ for Performance, SEO, Accessibility, Best Practices.

## 8. Contact form & Firebase (post-edits)
- [ ] Submit the contact form on both `index.html` and `contact.html` — verify email arrives + submission saved to Firebase `/queries`
- [ ] Test `?interest=ai` prefill on `/contact?interest=ai`
- [ ] Verify honeypot short-circuits spam (fill the hidden `website_url` field → thank you page shows)
- [ ] Confirm rate limit (30s) blocks rapid resubmissions
- [ ] Check browser console for any errors when reviews load

## Done when
- [ ] Site loads on www with HTTPS
- [ ] Non-www redirects to www
- [ ] Sitemap submitted in GSC
- [ ] Contact form delivers email + saves to DB
- [ ] Lighthouse ≥ 95 mobile
