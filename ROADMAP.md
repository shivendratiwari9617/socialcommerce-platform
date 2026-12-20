# Product Roadmap and Progress Tracker

**Product:** a "Creator + Local Commerce" social network. Every profile (individual, creator or business) can post, connect, and sell, book or transact in one place. The differentiator is that content itself can be transactable, without linking out to another site.

**Last updated:** 2026-11-01

**Status legend**

| Mark | Meaning |
|------|---------|
| ✅ Done | Built and working end to end |
| 🟡 Partial | Backend or UI exists but something important is missing (noted in the row) |
| ⬜ To do | Not started |
| 🔒 Needs infra | Blocked on an external service, credentials or HTTPS |

---

## Progress summary

| Phase | Theme | Revenue source | Status |
|-------|-------|----------------|--------|
| 1 | Social core + storefront basics | Business tool subscriptions | ✅ **Passed local gate (2026-11-01):** 77/77 API checks plus browser checks. Remaining Phase 1 rows marked ⬜ are backlog items (group chat, carousels, polls, 2FA, etc.), not blockers for Phase 2 |
| 2 | Transactions | Marketplace commission | ✅ **Passed local gate (2026-11-01):** 83/83 API checks plus a full buy, sell, ship and book run in the browser (test-mode payments). Not done: Stripe.js card form, payouts, webhooks (need a Stripe account), plus backlog rows (variants, shipping rates, reviews, disputes) |
| 3 | Power-user tier | Freemium subscriptions | ✅ **Passed local gate (2026-11-01):** 66/66 API checks plus browser checks, Phases 1 and 2 re-run green. Core Pro tier done (subscription, badge, insights, pins, themes, links, drafts, scheduling). Not done: card billing (needs Stripe Billing), creator subscriptions, higher-quality uploads, ad-free (no ads exist yet), bulk tools |
| 4 | Scale-dependent monetisation | Advertising | ✅ **Passed local gate (2026-11-01):** 90/90 API checks plus a browser run (create, review, serve, click, bill, report), Phases 1 to 3 re-run green. Done: wallet, campaigns, review, serving, targeting, CPC and CPM billing, budgets, hiding, reports, boost, Pro ad-free. Not done: card top-ups and invoices (need Stripe), conversions, interest targeting, stories and search placements |
| 5 | Data and insights | B2B reports | ✅ **Passed local gate (2026-11-01):** 102/102 API checks plus a browser run (opt-in, reports, API key, emailed report, access rules), Phases 1 to 4 re-run green. Done: opt-in consent and privacy page, anonymised sales and hashtag reports with a minimum group size, CSV export, API keys, emailed reports. Not done: data warehouse (queries run on the live database), government partnerships, legal review of the policy text |
| 6 | Advanced differentiators | Mixed | ✅ **Subset passed local gate (2026-11-01):** shoppable posts, flash deals, loyalty points and badges, affiliate programme. 101/101 API checks plus a browser run, Phases 1 to 5 re-run green. Not built: live streams, AI features, local map, events and tickets, communities, collaborations, group buying, wallet |
| 7 | Global scale, premium experience, reliability | n/a (enables every phase) | ✅ **Local-feasible subset passed (2026-11-01):** 120/120 API checks plus a browser run, Phases 1 to 6 re-run green. Done: request ids, metrics, readiness, idempotency keys, keyset paging, kill switches, admin console, support tickets, data export and account deletion, lazy routes, error boundary, offline banner, language switcher with right-to-left. Not done (cloud, or too large for local): WebSocket scale-out, object storage and CDN, search engine, multi-region, autoscaling, dark mode, full translation, legal review |
| X | Cross-cutting (security, quality, frontend basics) | n/a | 🟡 Foundations done, hardening needed |

---

## Release stages

The plan is to **test everything on the local laptop first, then deploy to the cloud**. Work is grouped into stages. Each stage has exit criteria, and the next stage does not start until they are met.

| Stage | Name | Where it runs | Exit criteria | Status |
|-------|------|---------------|---------------|--------|
| A | Local build, test and stabilise | Your laptop (Docker Compose) | Every feature in the local test plan below is ✅ Passed, no open ❌ bugs, automated tests run green | 🟡 **Current stage** |
| B | Cloud staging | Cloud, private, test data only | Deployed from CI, migrations run, HTTPS works, load test meets targets, backups restore, monitoring and alerts live | ⬜ After A |
| C | Public launch (production) | Cloud, real users | Legal pages, live payments, support process and on-call in place, security review passed | ⬜ After B |
| D | Scale and grow | Cloud, multi-region | Phase 3 to 7 items rolled out against measured targets | ⬜ After C |

**Rules while in Stage A**
- Build features and fix bugs. Do not spend time on cloud tooling yet, except for code-level changes that are cheap now and costly later (marked **Foundation** in Phase 7.1 to 7.4).
- Keep all Stripe work in test mode.
- Every new feature gets at least one automated test and one line in the local test plan.

---

## Stage A: Local testing plan

**Test result legend:** ⬜ Not tested · 🧪 In progress · ✅ Passed · ❌ Failed (log it in the bug list at the end of this section)

Update the Result column as you test. "UI" means tested by hand in the browser, "API" means tested by calling the endpoint directly.

### A.0 Local environment readiness

These block meaningful testing, so fix them first.

| Item | Status | Notes |
|------|--------|-------|
| Test accounts and demo data | ✅ | `scripts/create-test-accounts.ps1` creates test_alice, test_bob, test_carol, test_dave and test_admin (password `Test@12345`). Do not run `npm run seed`: it truncates all users |
| At least 3 users to test follow, tag, share, DM and tip between each other | ✅ | Five accounts above |
| Local mail catcher for verification and reset emails | ✅ | Mailpit, inbox at http://localhost:8025 |
| File changes picked up automatically on the Windows bind mount | ✅ | Polling watchers enabled in `docker-compose.override.yml`. The worker still needs `docker compose restart worker` after backend edits |
| Worker container healthy | ✅ | Fixed: the healthcheck probed a port the worker never opens. It now checks Redis connectivity |
| nginx 502 after backend restart | ✅ | Fixed: nginx re-resolves backend and frontend through Docker DNS (verified by recreating the backend) |
| Redis eviction policy | ✅ | Changed to `noeviction`, required by BullMQ so queued jobs are never evicted |
| Second device on the LAN | 🟡 | Needs the Wi-Fi network set to **Private** in Windows (the Docker inbound rule blocks Public networks) |
| HTTPS locally for calls on other devices | 🔒 | Use a local certificate (for example mkcert) or test calls with two browser windows on `localhost` |
| Stripe **test** keys and Stripe CLI for webhooks | 🔒 | Placeholder key is set today, so real PaymentIntents are never created |
| Reset-to-clean-state script (wipe DB, reseed, clear uploads) | 🟡 | `smoke-phase1.ps1` resets follows, connections, blocks and mutes of the test accounts before each run. Full wipe not provided on purpose (it would delete real data) |
| Test data cleanup rule | ⬜ | Delete throwaway users after API tests |

### A.1 Accounts and profiles

| Scenario | Result |
|----------|--------|
| Register, login, logout, refresh token after expiry | 🟡 API: login, wrong password and unauthenticated access tested. Refresh and logout untested |
| Forgot password, reset password, email verification | ✅ API (16 checks incl. token reuse, weak password, session revocation) and UI (forgot, reset, login) |
| Google sign-in | ⬜ |
| Edit profile and upload avatar and cover | ⬜ |
| Private account: non-follower sees preview only, follower sees posts | 🟡 API: followers-only posts hidden from non-followers (single post, user lists, reposts). Private-account flag not tested |
| Switch to a business profile and create business details | ⬜ |

### A.2 Posts, stories and feeds

| Scenario | Result |
|----------|--------|
| Create text, photo and video posts (different file sizes and types) | 🟡 API: text post. Photo and video uploads not tested |
| Hashtags create hashtag pages and appear in search | ✅ API |
| Tag people you follow: only followed users accepted, tagged user gets a notification | ✅ API |
| Create a story with tags, view it, confirm it expires after 24 hours | 🟡 API: story with image and tag. Expiry not tested |
| Like, comment, reply, save, repost | ✅ API (incl. duplicate like 409, cannot repost a repost) |
| Share a post to a user by DM: embedded card shows, recipient gets a notification | ✅ API (preview data and notification; unconnected recipient refused) |
| Home feed shows the right posts (after the feed rule decision) | ✅ API and UI: followed users and own posts only |
| Discover feed shows a fresh post at the top | ✅ API and UI |
| Counts update correctly (followers, following, posts, likes) after each action | ⬜ |
| Follower, following and posts list modals scroll and load more | ⬜ |

### A.3 Social graph, search and moderation

| Scenario | Result |
|----------|--------|
| Follow, unfollow, follow back from notifications | 🟡 API: follow, duplicate and self-follow rules, follower lists. Follow back button shown in UI |
| Connection request: send, accept, decline | 🟡 API: mutual-follow rule, request, pending list, accept. Decline untested |
| Block and mute hide content as expected | ✅ API: block, unblock, re-block, mute, unmute, re-mute; blocked user cannot read the blocker's posts |
| Report content and review it in the moderation queue | 🟡 API: report works, normal user gets 403 on the queue, admin can open it. Review action untested |
| Search users, posts, hashtags, businesses | 🟡 API: users and hashtag pages. Posts and businesses untested |

### A.4 Messaging, calls and notifications

| Scenario | Result |
|----------|--------|
| Real-time 1:1 chat between two users, edit and delete a message | 🟡 API (REST path): send, edit own, delete own, cannot edit others', non-participant refused. WebSocket chat UI untested |
| Reply to a story from a DM | ⬜ |
| Voice and video call on `localhost` between two windows | ⬜ |
| Voice and video call between two devices over HTTPS | ⬜ |
| Missed call creates a notification and history entry | ⬜ |
| Notifications appear live (toast) for follow, like, comment, mention, share, tip | 🟡 Live socket delivery verified for follow, with the actor's name and no sensitive fields. Other types use the same path |
| Mark one and mark all notifications read | ✅ API and UI, unread badge clears |

### A.5 Commerce and money (test mode only)

| Scenario | Result |
|----------|--------|
| Create a product and a bookable service (API today, no seller UI yet) | ✅ API (13 checks) and UI (seller dashboard add product and service) |
| Create an order and confirm payment, check status and history | ✅ API and UI: cart, checkout, test-mode payment, order history with store link |
| Platform fee and seller share are correct on orders (5% default) | ✅ API and UI (40.00 order: fee 2.00, seller 38.00; dashboard fees 5.25 on 105.00) |
| Booking creation and fee calculation | ✅ API and UI (request, confirm, complete, cancel; 2.50 fee on 50.00) |
| Tip: create and confirm via API | ✅ API tested 2026-11-01 (fee 0.50 on 10.00, wrong-user 403, double confirm 400, self-tip 400, over limit 400, recipient notified) |
| Tip through the profile Tip button | ⬜ UI not yet exercised in the browser (API tested) |
| Analytics dashboard shows orders, revenue, fees, net revenue, tips | ✅ UI: orders, revenue, platform fees, net revenue shown; owner-only access tested |
| Changing `PLATFORM_COMMISSION_RATE` changes new orders only | ⬜ |
| Stock: oversell blocked, sell-out flips to out of stock, refund restores it | ✅ API |
| Seller fulfilment (process, ship, deliver) and cancel with refund | ✅ API and UI |
| Authorisation: only the owner can manage products, orders, bookings and the dashboard | ✅ API |

### A.6 Cross-cutting checks

| Scenario | Result |
|----------|--------|
| Works on desktop Chrome, Edge, Firefox, and Safari if available | ⬜ |
| Works on a phone browser over the LAN | ⬜ |
| Behaves sensibly on slow network (throttle to 3G) and when the backend is down | ⬜ |
| Permissions: users cannot read or change other users' private data (try via API with another user's token) | 🟡 Tested for posts, messages, moderation queue and deletes. Other resources untested |
| Input validation: very long text, special characters, emoji, wrong file types, oversize uploads | ⬜ |
| Concurrency: two users acting at once (double click, rapid like and unlike) | ⬜ |
| Load test with `scripts/load-test.js`, record baseline latencies | ⬜ |
| Restart the stack mid-use and confirm data and queues recover | ⬜ |

### A.7 Automated tests (so testing is repeatable)

| Item | Status | Notes |
|------|--------|-------|
| Existing API integration suite runs green locally (`backend/test/integration`) | ⬜ | Coverage unknown |
| Unit tests: commission split, tip rules, tagging validation, share validation | ⬜ | |
| Integration tests: auth, posts, feed, social, messaging, commerce, notifications | 🟡 | `scripts/smoke-phase1.ps1`: 77 checks covering all of these except commerce. Repeatable (resets test-account relationships first) |
| End-to-end browser tests (Playwright) for the main user journeys | ⬜ | Register, post, follow, DM, share, tip, order |
| Run all tests with one command and in CI later | ⬜ | |
| Lint and type-check clean | 🟡 | Known pre-existing warnings |

### A.8 Bug list

| # | Found in | Description | Severity | Status |
|---|----------|-------------|----------|--------|
| 1 | A.0 | Worker container reports unhealthy | Medium | ✅ Fixed (healthcheck) |
| 2 | A.0 | nginx returns 502 after backend restart | Low (dev only) | ✅ Fixed (dynamic DNS) |
| 3 | A.5 | Order prices are taken from the client request instead of the product table | High | ✅ Fixed, tested with a tampered price |
| 4 | A.5 | Confirm-order and confirm-tip endpoints trust the client instead of verifying with Stripe | High | ✅ Fixed: only the buyer can confirm, and `PAYMENTS_MODE=stripe` verifies the PaymentIntent with Stripe (not testable without Stripe keys) |
| 5 | 1.3 | Home feed shows all public posts, not just followed accounts | Medium | ✅ Fixed |
| 6 | A.4 | Notification relay would crash in the worker process (no socket server) and lacked the actor's name | High | ✅ Fixed (Redis pub/sub relay, whitelisted actor fields) |
| 7 | 1.8 | Any logged-in user could read and resolve the moderation queue | High | ✅ Fixed (role guard: admin, moderator) |
| 8 | 1.2 | Followers-only posts and blocked users' posts were readable by anyone via `GET /posts/:id`, and `GET /posts/user/:id` ignored visibility | High | ✅ Fixed |
| 9 | 1.2 | A followers-only post could be reposted publicly | High | ✅ Fixed |
| 10 | 1.4 | Blocking or muting again after an unblock returned 500 (unique constraint on a soft-deleted row) | Medium | ✅ Fixed, unmute endpoint added |
| 11 | 1.1 | Registration did not store the refresh token, so the first refresh failed | Medium | ✅ Fixed |
| 12 | 1.1 | Google sign-in redirect broke when `FRONTEND_URL` lists several origins | Medium | ✅ Fixed (untested against Google) |
| 13 | A.0 | Redis used `allkeys-lru`, which can evict queued jobs | Medium | ✅ Fixed (`noeviction`) |
| 14 | A.0 | File edits were not picked up on the Windows bind mount | Low (dev only) | ✅ Fixed (polling) |
| 15 | 2 | Any logged-in user could read any business's orders (`/commerce/orders/business/:id`) | High | ✅ Fixed (owner only) |
| 16 | 2 | Any logged-in user could read any business's analytics dashboard | High | ✅ Fixed (owner only) |
| 17 | 2 | Storefront page never loaded: route used `:id`, page read `bizId`, and it read snake_case fields the API does not return | High | ✅ Fixed |
| 18 | 2 | Creating a second business profile for the same user returned 500 | Medium | ✅ Fixed (409) and request validation added |
| 19 | 2 | Order and booking lists showed no business, product or buyer names | Medium | ✅ Fixed |
| 20 | 2 | Notifications without an actor were prefixed with "Someone" | Low | ✅ Fixed |
| 21 | 2 | Analytics page was locked to "business" profile type even for users who own a store | Low | ✅ Fixed |
| 22 | 3 | Raw `UPDATE ... RETURNING` through the ORM returns `[rows, count]`, so the first scheduler version published nothing | High | ✅ Fixed, with recovery of rows stuck in publishing |
| 23 | 3 | Phase 3 scheduler test raced the minute scheduler | Low | ✅ Fixed in the test |
| 24 | 4 | A campaign with a nearly empty wallet could be resumed and would stop again at once | Low | ✅ Fixed (needs enough for one billable event) |
| 25 | 5 | Consent switch accepted any text such as "maybe" as true because of implicit type conversion | Medium | ✅ Fixed (reads the raw value; caught by the Phase 5 suite) |
| 26 | 6 | The create-post dialog could grow taller than the screen once the product list was open, hiding the Post button | Low | ✅ Fixed (dialog scrolls) |
| 27 | 6 | Seller revenue ignored points discounts and affiliate commissions, so net revenue plus fees no longer matched gross revenue | Medium | ✅ Fixed (revenue is the item total; the dashboard shows affiliate commissions separately) |
| 28 | 7 | The first readiness check after a restart reported Redis as down because it ran before the connection was ready | Low | ✅ Fixed (the check waits for the connection) |
| 29 | 7 | Replayed idempotent responses included fields that the normal response hides | Low | ✅ Fixed (the saved response is stored in the same form it was sent) |
| 30 | 7 | Suspending an account used a browser prompt box, which some browsers and test tools block | Low | ✅ Fixed (reason is typed inline) |

### A.9 Features that blocked local testing

All four are now built and tested (see Phase 2):

1. ✅ Seller product and service management UI.
2. 🟡 Checkout UI: cart, address and test-mode payment done. The Stripe.js card form still needs a Stripe account.
3. ✅ Booking UI.
4. ✅ Seller order management and customer order tracking.

---

## Stage B and C: Cloud plan (starts only after Stage A exit criteria are met)

Nothing here should be built yet. It is listed so Stage A code does not make it harder.

### B. Cloud staging (first deployment)

| Item | Status | Notes |
|------|--------|-------|
| Choose cloud provider and region(s) based on where your first users are | ⬜ | Decide on cost, managed services, India and global coverage |
| Infrastructure as code (Terraform) and separate staging and production environments | ⬜ | |
| Container registry, CI/CD pipeline (build, test, scan, deploy) | ⬜ | |
| Managed PostgreSQL with backups and point-in-time recovery | ⬜ | |
| Managed Redis | ⬜ | |
| Object storage and CDN for media (replace the local volume) | ⬜ | Phase 7.1 **Foundation** |
| Run the app on a container platform (ECS, Kubernetes, Cloud Run or similar) with health probes | ⬜ | |
| Domain, DNS and HTTPS certificates | ⬜ | Also fixes calls on phones |
| Secrets manager (no secrets in the repo) | ⬜ | Rotate any credential that was ever stored in a file |
| Database migrations instead of `synchronize` | ⬜ | Phase 7.4 **Foundation** |
| Logging, metrics, tracing, error tracking, alerts | ⬜ | Phase 7.4 **Foundation** |
| Redis adapter for WebSockets, cron jobs moved to queues | ⬜ | Phase 7.1 **Foundation**. Safe to do in Stage A |
| TURN server for calls | ⬜ | |
| Load test against the Phase 7 targets | ⬜ | |
| Backup restore drill | ⬜ | |

### C. Public launch

| Item | Status | Notes |
|------|--------|-------|
| Terms, privacy policy, community guidelines, cookie consent | ⬜ | Phase 7.3 **Foundation** |
| Live Stripe keys, webhooks, KYC and payouts | 🔒 | |
| Admin roles and console, support channel | ⬜ | |
| Security review and penetration test | ⬜ | |
| Status page, on-call, incident runbooks | ⬜ | |
| Region-specific legal work for the first launch markets | ⬜ | |

---

## Phase 1: Social core and storefront basics

**Goal:** a social network people want to use on its own, plus the first tools that let businesses sell.

### 1.1 Accounts and identity

| Feature | Status | Notes |
|---------|--------|-------|
| Register / login with JWT access and refresh tokens | ✅ | Login field is `identifier` (email or username) |
| Google OAuth sign-in | ✅ | |
| Personal and business profile types | ✅ | |
| Edit profile (avatar, cover, bio, location, website) | ✅ | |
| Private accounts with preview-only view | ✅ | |
| Email verification flow | ✅ | Token emailed on register (24h, single use, hashed in DB), resend, banner in the app, verified by API and UI |
| Forgot / reset password | ✅ | 1h single-use token, revokes all sessions, same response for unknown emails. UI pages added |
| Two-factor authentication (TOTP) | ⬜ | Modern baseline expectation |
| Active sessions and device list, log out everywhere | ⬜ | |
| Account deletion and data export (GDPR-style) | ⬜ | Soft delete exists at row level only |
| Username and email change flow | ⬜ | |
| Sign in with Apple, Facebook, phone number (OTP) | ⬜ | Only Google today. Apple sign-in is required on iOS if other social logins exist |
| Passkeys (WebAuthn) | ⬜ | Modern passwordless login |
| Onboarding flow (pick interests, follow suggestions, profile setup) | ⬜ | Biggest lever for day-1 retention |
| Find friends (contacts import, invite links) | ⬜ | |
| Age gate and minimum-age handling | ⬜ | Required for legal compliance, see 7.3 |
| Language, region, timezone preferences | ⬜ | See 7.3 |
| Login alerts and suspicious-activity detection | ⬜ | |

### 1.2 Content

| Feature | Status | Notes |
|---------|--------|-------|
| Text, photo and video posts | ✅ | |
| Captions with `#hashtags` | ✅ | Hashtag pages and search work |
| Post visibility (public / followers) | ✅ | |
| Tag people you follow in posts | ✅ | Tagged users get a notification |
| Stories (24h expiry, auto-cleanup) | ✅ | |
| Tag people in stories | ✅ | |
| Story replies via DM | ✅ | |
| Likes, comments, threaded replies | ✅ | |
| Save / unsave posts | ✅ | |
| Repost (with optional thoughts) | ✅ | |
| Share a post to people via DM | ✅ | Embedded preview card and notification |
| Multi-image carousel posts | ⬜ | Backend stores multiple media, UI is single-file |
| Edit post and edit history | ⬜ | |
| Delete post from the UI | 🟡 | Soft delete exists in the backend, confirm UI exposure |
| Post drafts and scheduling | 🟡 | Built in Phase 3 (text only) |
| Mentions (`@username`) in captions and comments | ⬜ | Tagging exists, inline mentions do not |
| Link previews | ⬜ | |
| Reels / short-video feed with vertical swipe | ⬜ | Advanced feature, see Phase 6 ideas |
| Content warnings / sensitive-media blur | ⬜ | |
| Polls, questions and quizzes (posts and stories) | ⬜ | |
| Comment controls (limit, disable, hide words, pin, filter) | ⬜ | |
| Alt text on media | ⬜ | Accessibility requirement, see 7.3 |
| Location tags and place pages | ⬜ | |
| Music / audio on stories and short videos | ⬜ | Needs licensing |
| Collections (organise saved posts) | ⬜ | Save exists, no folders |
| Follow hashtags and topics | ⬜ | |
| Per-post insights (reach, saves, shares) for creators | ⬜ | |
| Story highlights and archive | ⬜ | |
| Close-friends stories | ⬜ | |
| Photo and video editor (crop, filters, trim) | ⬜ | |
| Mute and "not interested" feedback on feed items | ⬜ | Feeds the ranking model |

### 1.3 Discovery and feeds

| Feature | Status | Notes |
|---------|--------|-------|
| Home feed | ✅ | Own posts plus public and followers-only posts from accounts you follow. Discover shows all public posts |
| Discover feed | ✅ | Recency first, feed score breaks ties |
| Profile post grid + posts list modal | ✅ | |
| Search (users, posts, hashtags, businesses) | ✅ | |
| Suggested users | 🟡 | Endpoint exists, confirm UI placement |
| Infinite scroll on Home / Discover | 🟡 | Profile modals use infinite scroll. Discover is a single page of 20 |
| Trending hashtags and topics | ⬜ | |
| Explore by category / location | ⬜ | |

### 1.4 Social graph

| Feature | Status | Notes |
|---------|--------|-------|
| Follow / unfollow | ✅ | |
| Followers and following lists (modal, infinite scroll) | ✅ | |
| Connection requests (accept / decline) | ✅ | |
| Follow-back from notifications | ✅ | Session-only state, not persisted |
| Block and mute users | ✅ | |
| Close friends / custom lists | ⬜ | |

### 1.5 Messaging and calls

| Feature | Status | Notes |
|---------|--------|-------|
| Real-time 1:1 chat (WebSocket) | ✅ | |
| Edit and delete own messages | ✅ | |
| Read receipts | 🟡 | `mark_read` exists, confirm UI |
| Voice and video calls (WebRTC) | 🔒 | Works on localhost. Needs HTTPS for other devices. Uses public STUN only, no TURN, so calls fail on some networks |
| Call history | ✅ | |
| Group chats | ⬜ | |
| Typing indicators and online presence | ⬜ | |
| Image / file / voice-note messages | ⬜ | |
| Message reactions | ⬜ | |
| Message search | ⬜ | |
| Message requests and spam filtering for non-connections | ⬜ | |
| Disappearing messages | ⬜ | |
| End-to-end encryption (opt-in for 1:1 chats) | ⬜ | Large effort, strong trust signal |
| In-chat translation | ⬜ | See 7.3 |
| Broadcast channels (one-to-many) | ⬜ | Useful for businesses and creators |
| TURN servers for call reliability | 🔒 | See 7.1 |
| Call quality: reconnect, network indicators, screen share, group calls | ⬜ | |

### 1.6 Notifications

| Feature | Status | Notes |
|---------|--------|-------|
| In-app notification list | ✅ | Follow, like, comment, reply, connection, mention, share, tip, order, missed call |
| Real-time push over WebSocket with toast | ✅ | |
| Unread badge on the nav | ✅ | Updates live and clears on mark-all-read |
| Mark read / mark all read | ✅ | |
| Notification preferences (per type) | ⬜ | |
| Web push notifications (service worker) | ⬜ | |
| Email digests | ⬜ | |
| Click-through to the related post or profile | ✅ | View link for posts, orders and stories; actor name links to the profile; opening marks it read |

### 1.7 Business tools (first revenue)

| Feature | Status | Notes |
|---------|--------|-------|
| Business profile (name, category, logo, banner, address) | ✅ | |
| Product / service catalogue (backend) | ✅ | Create and list products |
| Storefront page | ✅ | Products and services, sold-out and low-stock labels, add to cart, book now, owner link to manage store |
| Product create / edit / delete UI for sellers | ✅ | Seller dashboard: add with images, edit price, stock and status, archive. Images cannot be changed after creation yet |
| Verified badge | 🟡 | `isVerified` flag only, no verification process |
| Subscription billing for business tools | ⬜ | `isSubscriptionActive` column only, nothing charges for it |
| Analytics dashboard (orders, revenue, views, engagement) | ✅ | |
| Business hours, contact buttons, map location | ⬜ | |
| Reviews and ratings on businesses and products | ⬜ | `averageRating` column exists, no review model |

### 1.8 Trust and safety

| Feature | Status | Notes |
|---------|--------|-------|
| Report content / users | ✅ | Backend endpoint |
| Moderation queue (admin) | ✅ | |
| Admin role separate from business accounts | ✅ | Role guard on the moderation queue and review (admin, moderator). Sidebar link only for those roles |
| Automated content screening (nudity, spam, abuse) | ⬜ | |
| Rate limiting and anti-spam | 🟡 | Confirm coverage per endpoint |
| Appeals process | ⬜ | |
| Abuse reporting inside DMs and calls | ⬜ | |
| Keyword and phrase filters, hidden-words list per user | ⬜ | |
| Legal takedown workflow (copyright, court orders) and transparency reports | ⬜ | See 7.3 |
| Known-illegal-media hash matching (CSAM and similar) | ⬜ | Legal duty for platforms hosting user media |
| Teen safety defaults (private by default, DM limits) | ⬜ | |
| Seller verification (KYC) and prohibited-goods policy | ⬜ | Needed before real payments |
| Fraud and scam detection (fake sellers, payment fraud, spam accounts) | ⬜ | |

---

## Phase 2: Transactions

**Goal:** people can buy, book and tip inside the app, and the platform earns a commission on each.

| Feature | Status | Notes |
|---------|--------|-------|
| Order creation and Stripe PaymentIntent (sandbox) | ✅ | |
| Order confirmation, status badges, order history page | ✅ | Read-only list |
| Marketplace commission on orders, bookings, tips | ✅ | `PLATFORM_COMMISSION_RATE`, default 5% |
| Fee and seller share stored per order and booking | ✅ | |
| Seller earnings ledger (pending payout entries) | ✅ | Recorded, no money moves yet |
| Commission, net revenue and tips on analytics dashboard | ✅ | |
| Tipping with notification | ✅ | $1 to $500, tested end to end |
| Booking creation and "my bookings" (backend) | ✅ | |
| Transaction history (backend) | ✅ | |
| **Checkout UI** (cart, address, card form with Stripe.js) | 🟡 | Cart, address form and test-mode payment done. The Stripe.js card form is not built, so `PAYMENTS_MODE=stripe` is blocked in the UI |
| Cart and "buy" button on products and posts | ⬜ | Core of "every post is transactable" |
| Server-side price lookup (never trust client prices) | ✅ | Prices, names, availability and stock always come from the catalogue |
| Stripe webhooks for payment confirmation | 🔒 | Not built. In `stripe` mode the confirm endpoint now verifies the PaymentIntent with Stripe, so webhooks are an extra. Needs a Stripe account to test |
| Booking UI (calendar, slots, confirm / cancel) | 🟡 | Request with date and time, seller confirm, complete, no-show, cancel, customer cancel. No slot or availability calendar, no online payment for bookings |
| Seller order management (fulfil, ship, cancel, refund) | ✅ | Dashboard with allowed next steps per status |
| Customer order tracking and cancel | ✅ | Orders page with status, cancel before processing |
| Real seller payouts (Stripe Connect onboarding) | 🔒 | Needs Stripe account and KYC |
| Live Stripe keys | 🔒 | Currently a placeholder key |
| Refunds and disputes | 🟡 | Refund on cancel (records a refund transaction, cancels the seller payout, restores stock, calls Stripe in stripe mode). No dispute workflow |
| Inventory and stock decrement | ✅ | Atomic decrement at payment, restored on refund, auto out-of-stock |
| Tax and shipping calculation | ⬜ | |
| Invoices and receipts (PDF, email) | ⬜ | |
| Digital product delivery (secure download links) | ⬜ | |
| Tip button on posts (profile only today) | ⬜ | |
| Buyer / seller messaging linked to an order | ⬜ | |
| Wishlist | ⬜ | |
| Coupons and promo codes | ⬜ | |
| Multi-currency | ⬜ | USD only |
| Regional payment methods (UPI, local cards, bank debit, wallets, BNPL, Apple / Google Pay) | ⬜ | Cards alone lose most global buyers |
| Saved payment methods and one-tap checkout | ⬜ | |
| Strong customer authentication (3-D Secure / PSD2) | ⬜ | |
| Escrow-style buyer protection and release on delivery | ⬜ | |
| Product variants (size, colour), bundles, pre-orders | ⬜ | |
| Shipping rates, carrier integrations, tracking numbers, cross-border customs | ⬜ | |
| Returns and exchanges (RMA workflow) | ⬜ | |
| Order and seller ratings, buyer reviews with photos | ⬜ | |
| Dispute resolution between buyer and seller | ⬜ | |
| Recurring payments (memberships, subscriptions boxes) | ⬜ | |
| Gift cards and store credit | ⬜ | |
| Marketplace search filters (price, rating, location, delivery) | ⬜ | |
| Address autocomplete and validation | ⬜ | |

---

## Phase 3: Power-user tier (freemium)

**Goal:** individual power users pay for extras.

| Feature | Status | Notes |
|---------|--------|-------|
| Subscription plans and billing (Stripe Billing) | 🟡 | Pro plan, $9.99 per 30 days (`PRO_PRICE_USD`), subscribe, cancel, resume, hourly renewal and expiry job, payment recorded. Mock billing only: card billing needs Stripe Billing and is refused when `PAYMENTS_MODE=stripe` |
| Pro badge | ✅ | Shown next to the name on profiles |
| Advanced profile customisation (themes, layouts) | 🟡 | Six cover themes and up to 8 bio links (http and https only). No custom layouts |
| Higher-quality uploads (larger files, HD video) | ⬜ | Same limits for everyone today |
| Post scheduling and drafts | 🟡 | Drafts free, scheduling Pro, scheduler runs every minute and is safe across API and worker. **Text only**: media is not stored with drafts yet |
| Ad-free browsing | ✅ | Pro members are never served ads (tested) |
| Advanced analytics on own content (reach, audience, best times) | 🟡 | Insights page: totals, engagement rate, follower growth, top posts, 7/30/90 days. No audience demographics or best-time analysis |
| Creator subscriptions (fans pay for exclusive content) | ⬜ | |
| Subscriber-only posts and stories | ⬜ | |
| Pinned posts, link-in-bio page | 🟡 | Pinned posts (1 free, 3 Pro) done. Link-in-bio is a list of links on the profile, not a separate public page |
| Bulk actions and content library | ⬜ | |

---

## Phase 4: Advertising

**Goal:** monetise scale with native, well-targeted ads.

| Feature | Status | Notes |
|---------|--------|-------|
| Sponsored posts in feed (clearly labelled) | ✅ | "Sponsored" card after the third post on Home and Discover, with "why am I seeing this", hide, and a Pro ad-free link. The view is reported only when the card is on screen |
| Ad manager UI (campaigns, budget, schedule, creative) | ✅ | Wallet, campaign list with live stats, create form, pause and resume, per-campaign report. Image upload supported. Start time is "now" (no future start picker) |
| Audience targeting (interests, location, demographics) | 🟡 | Location (matches profile text), age range, account type. No interest targeting (the platform does not track interests yet) |
| Ad auction and frequency capping | ✅ | Highest expected revenue per 1000 views wins (CPC bids scaled by a smoothed click rate), 3 views per ad per user per day, daily and total budget caps, hidden ads respected |
| Ad performance reporting (impressions, clicks, conversions) | 🟡 | Views, clicks, CTR, spend, average cost per click, daily breakdown. No conversion tracking |
| Boost an existing post | ✅ | Pick one of your public posts in the campaign form |
| Advertiser billing and invoices | 🟡 | Prepaid wallet with atomic billing per view or click, auto-stop when funds run out, auto-restart on top-up. Test-mode top-ups only; no invoices or card payments |
| Ad review and policy enforcement | ✅ | Banned-phrase check at creation and edit, destination link validation, moderator review queue with required rejection reason, creative edits go back to review, advertiser notified |
| Sponsored stories, search and Discover placements | 🟡 | Home and Discover feeds only |

---

## Phase 5: Data and insights (B2B)

**Goal:** sell aggregated, anonymised trends once real volume exists. Needs a privacy policy and opt-in framework first.

| Feature | Status | Notes |
|---------|--------|-------|
| Privacy policy, consent and opt-in framework | ✅ | Off by default. Privacy page with plain-language policy and an on/off switch, stored with the policy version and time, every change in the audit log, withdrawal takes effect on the next report. Policy wording is a draft: it needs legal review before launch. No "download my data" or "delete my data" tool yet |
| Anonymised aggregation pipeline (data warehouse) | 🟡 | Aggregation runs as SQL on the live database at request time, using only opted-in members, public posts and paid orders. Groups with fewer than `INSIGHTS_MIN_GROUP_SIZE` contributors are hidden (never below 2; 5 recommended, local `.env` uses 2 so a few test accounts can see data). A separate warehouse is only worth building at real volume |
| Trend reports by category, city and period | ✅ | Sales by business category or city (transactions, sales, average order, sellers, change vs the previous period) with a time series by day, week or month; trending hashtags with optional city filter. Cities are matched on free text, so spelling variants are separate groups |
| Insights dashboard for brands | ✅ | Market insights page for business accounts and admins |
| Scheduled report delivery and exports (CSV, API) | ✅ | CSV download (spreadsheet-safe), API keys (hashed, shown once, up to 5, revocable) for `/api/market-insights/v1/*`, weekly or monthly emailed reports with the CSV attached (hourly scheduler, safe against double sends) |
| Public / government data partnerships | ⬜ | Business and legal work, nothing to build locally |

---

## Phase 6: Advanced differentiators (proposed)

These go beyond the original five phases. They are the "new advanced features" intended to set the product apart. Built so far: shoppable posts, flash deals, loyalty points and badges, and the affiliate programme. The rest is unscheduled.

| Feature | Idea | Status |
|---------|------|--------|
| Shoppable posts | Tag products on a photo or video, tap to buy without leaving the post | ✅ Tag up to 5 products (your own, or products from sellers with an affiliate programme). Viewers see price, deal and an Add to cart button under the post. Tags are not placed on a spot in the image. Followers-only posts show products only to followers |
| Live shopping streams | Live video with product pinning, live chat and tips | ⬜ |
| AI caption, hashtag and product-description assistant | Draft and improve content | ⬜ Needs an AI provider and keys |
| AI-powered personalised feed ranking | Replace the score formula with a learned model | ⬜ |
| Smart search | Semantic search, typo tolerance, visual search by image | ⬜ |
| AI moderation and spam detection | Automated first-pass review | ⬜ |
| AI shopping assistant | Chat to find products or local services | ⬜ |
| Local discovery map | Nearby businesses, events and creators | ⬜ |
| Events and ticketing | Create events, RSVP, sell tickets | ⬜ |
| Communities / groups | Niche-dense spaces for sellers and fans | ⬜ |
| Collaborations | Co-authored posts, creator-brand deals marketplace | ⬜ |
| Affiliate / referral programme | Creators earn commission on sales they drive | ✅ Seller sets 0 to 30% (taken from the seller's share). Creators get tracked links and can tag products in posts. Commission is pending, becomes earned on delivery, and is voided if the order is cancelled. A pending payout is recorded; real payouts need Stripe Connect. Buyer and seller cannot earn on their own orders. No member-to-member referral (invite a friend) yet |
| Loyalty points and badges | Rewards for buyers and active members | ✅ 1 point per $1 on delivered orders, 100 points = $1, up to half an order, Bronze/Silver/Gold/Platinum tiers, 4 badges, history. Discounts are paid by the platform. Points reserved on an order come back if it is cancelled; an abandoned unpaid order holds them until it is cancelled |
| Group buying and flash deals | Time-limited offers | 🟡 Flash deals done (price and end time, ends by itself, applies to orders and bookings, Deals page). Group buying (price drops as more people join) not built |
| Digital wallet and in-app balance | Receive tips and earnings, spend inside the app | ⬜ |
| Multi-language and localisation | Including right-to-left layouts | ⬜ |
| Accessibility suite | Alt-text prompts, captions, screen-reader audit | ⬜ |
| Dark mode | | ⬜ |
| Installable PWA with offline support | | ⬜ |
| Native mobile apps | React Native or Capacitor wrapper | ⬜ |
| Public API and developer platform | Webhooks, OAuth apps | ⬜ |

---

## Cross-cutting work (all phases)

### Security
| Item | Status |
|---|---|
| Password hashing, JWT, refresh tokens, global validation pipe | ✅ |
| Audit log for every write, soft deletes, optimistic locking | ✅ |
| Server-side price lookup on orders | ✅ |
| Stripe webhook signature verification | ⬜ |
| Confirm-order endpoint should verify the PaymentIntent with Stripe | ⬜ |
| Secrets out of repo (`.env`, credentials in notes), rotate anything exposed | 🟡 |
| Rate limiting, brute-force lockout on login | 🟡 |
| Security headers, CSP, CORS review | 🟡 |
| Dependency and container scanning in CI | ⬜ |

### Infrastructure and operations
| Item | Status |
|---|---|
| Docker Compose dev setup with hot reload | ✅ |
| LAN access (nginx, Vite on 0.0.0.0) | ✅ |
| HTTPS (needed for calls on other devices) | 🔒 |
| Worker container healthcheck shows unhealthy | ✅ |
| nginx re-resolves the backend after a backend restart (currently returns 502 until nginx restarts) | ✅ |
| Database migrations (dev uses `synchronize`, production must not) | ⬜ |
| Production deployment, environments, CI/CD | ⬜ |
| Object storage / CDN for media (local volume today) | ⬜ |
| Backups and restore drills | ⬜ |
| Logging, metrics, tracing, alerting | ⬜ |
| Load testing (script exists in `scripts/load-test.js`) | 🟡 |

### Quality
| Item | Status |
|---|---|
| Integration test suite (`backend/test/integration`) | 🟡 Exists, coverage unknown |
| Unit tests for services (commission, tipping, tagging) | ⬜ |
| Frontend tests and end-to-end tests (Playwright) | ⬜ |
| Lint and typecheck gates in CI | ⬜ |
| Clean up pre-existing lint warnings (`await` in loops, unused imports) | ⬜ |

### Frontend experience
| Item | Status |
|---|---|
| Responsive layout (works on mobile browsers) | ✅ |
| Loading, empty and error states on every page | 🟡 |
| Skeleton loaders | ⬜ |
| Consistent modal behaviour (X-button close, accessibility lint clean) | ✅ |

---

## Phase 7: Global scale, premium experience and reliability

**Goal:** serve users worldwide with a fast, smooth, trustworthy product that keeps working as it grows from thousands to millions of users. This phase is not a late add-on. Items marked **Foundation** should be done before heavy user growth or real payments, because they are much harder to retrofit later.

**When to do what:** code-level **Foundation** items (WebSocket adapter, cron to queues, cursor pagination, i18n strings, idempotency keys) are cheap to do during Stage A. Anything that needs cloud services (CDN, multi-region, autoscaling, managed databases, on-call) waits for Stage B or later, as laid out in the release stages above.

**Proposed targets (to be agreed and measured):**

| Area | Target |
|------|--------|
| API latency | p95 under 200 ms for reads, under 500 ms for writes |
| Availability | 99.9% (then 99.95%) with published SLOs and error budgets |
| Page load | LCP under 2.5 s and INP under 200 ms on a mid-range phone over 4G |
| Feed first paint | Under 1 s from cache |
| Realtime | Message and notification delivery under 1 s p95 |
| Recovery | RPO under 5 minutes, RTO under 1 hour |
| Load | Proven at 10x current peak before each major launch |

### 7.1 Scalability architecture

Findings marked *(code)* come from reading the current implementation.

| Item | Status | Notes |
|------|--------|-------|
| Stateless API (JWT, no server sessions) | ✅ | Allows horizontal scaling |
| Background jobs on a queue (BullMQ: notifications, feed distribution) | ✅ | Keep extending to everything slow |
| Thumbnails generated for media | 🟡 | No multiple sizes or modern formats yet |
| **Foundation:** WebSocket scale-out with a Redis adapter and shared presence | ⬜ | *(code)* the gateway keeps connected sockets in an in-memory map, so a second API instance would not reach users connected to the first |
| **Foundation:** move scheduled jobs out of the API process | ⬜ | *(code)* `@Cron` tasks such as story expiry run in every API instance. Use BullMQ repeatable jobs or a leader lock |
| **Foundation:** object storage and CDN for media | ⬜ | *(code)* files are buffered in API memory and written to a local disk volume. Use S3-compatible storage with presigned direct uploads |
| **Foundation:** cursor (keyset) pagination everywhere | 🟡 | Home and Discover feeds support `paging=cursor` (stable while new posts arrive, no repeats or gaps) and the Home feed page uses it. Profile feeds, notifications, search and comments are still offset-based. A time-ordered index should be added before large scale |
| **Foundation:** observability (logs, metrics, traces) | 🟡 | Request ids, per-route metrics and a readiness probe exist (see 7.4). No traces, dashboards or alerting yet |
| Timeline architecture: precomputed home feeds in Redis (fan-out on write), fan-out on read for very large accounts | ⬜ | *(code)* home feed is a SQL query with an `IN` list of followed accounts. A `distribute-feed` job exists as a starting point |
| Feed ranking service with cached candidate sets | ⬜ | |
| Redis caching layer (profiles, feeds, product pages, counts) with invalidation rules | ⬜ | |
| HTTP caching, ETags, compression, HTTP/2 or HTTP/3 | ⬜ | |
| Hot-counter handling (likes, views, shares on viral posts) via Redis counters and batched writes | ⬜ | *(code)* counters are updated on the row in the request path, which creates lock contention |
| Connection pooling (PgBouncer) and query/index review with slow-query monitoring | ⬜ | |
| Read replicas for read-heavy endpoints | ⬜ | |
| Partition and archive large tables (messages, notifications, analytics events, audit log) | ⬜ | |
| Dedicated search engine (OpenSearch, Elasticsearch or Typesense) with typo tolerance and multilingual analysers | ⬜ | Postgres full-text search will not hold up at scale |
| Event backbone (Kafka, NATS or SQS) for analytics, search indexing and feed updates | ⬜ | |
| Analytics events written off the request path (batched) | ⬜ | |
| Idempotency keys on payments, orders and tips | ✅ | `Idempotency-Key` header on orders, bookings, tips and ad top-ups. A retry returns the saved result, the same key with a different request is refused, two simultaneous calls cannot both succeed, a failed attempt does not use up the key. Kept 24 hours. Checkout sends one key per distinct request |
| Transactional outbox so database writes and queued jobs never disagree | ⬜ | |
| Dead-letter queues, retry with backoff, job monitoring dashboard | ⬜ | The worker container currently reports unhealthy |
| Distributed rate limiting (Redis store), per-user and per-IP quotas | 🟡 | Throttler is configured, confirm it is shared across instances |
| Timeouts, circuit breakers and graceful degradation for third parties (Stripe, storage, email) | ⬜ | |
| Graceful shutdown and connection draining | 🟡 | Shutdown hooks are on; draining under load is not tested |
| Container orchestration with autoscaling (Kubernetes or ECS), readiness and liveness probes | ⬜ | |
| Zero-downtime deploys (rolling, blue/green or canary) | ⬜ | |
| nginx or ingress that re-resolves backends dynamically | ✅ | Fixed in Phase 1 (Docker DNS with a short TTL) |
| Own TURN servers (coturn) for calls | 🔒 | Public STUN alone fails behind many corporate and mobile networks |
| Selective-forwarding media server (LiveKit, mediasoup) for group calls and live streams | ⬜ | Peer-to-peer does not scale past 1:1 |
| Multi-region deployment: read replicas first, then active-active, with geo-routing | ⬜ | |
| Modular boundaries so messaging, media, feed and search can be split into services later | ⬜ | Keep the monolith modular, extract only when metrics demand it |
| Capacity planning, load tests in CI, cost dashboards | 🟡 | `scripts/load-test.js` exists |

### 7.2 Premium, smooth experience (frontend and perceived speed)

| Item | Status | Notes |
|------|--------|-------|
| Responsive layout | ✅ | |
| Code splitting and lazy-loaded routes, bundle-size budget | ✅ | Pages load on first visit and vendor libraries are split. First load is about 230 kB compressed (React 116, app 47, data 35, UI 18, realtime 15). No size gate in CI yet |
| Optimistic updates (like, follow, save, send message) with rollback | ⬜ | Makes the app feel instant |
| Skeleton loaders and consistent empty and error states | 🟡 | Feed skeletons and a page-level fallback. Most other pages still show a spinner |
| Virtualised long lists (feeds, chats, notifications) | ⬜ | |
| Infinite scroll with prefetch of the next page | 🟡 | Only the profile modals have it |
| Image placeholders (blurhash), lazy loading, responsive `srcset`, WebP / AVIF | ⬜ | |
| Adaptive video streaming (HLS / DASH), instant start, preload, autoplay rules | ⬜ | |
| Server-side transcoding pipeline (multiple bitrates, thumbnails, captions) | ⬜ | |
| Upload experience: progress, resumable and chunked uploads, background upload, client-side compression | ⬜ | |
| Auto-saved drafts across devices | ⬜ | |
| "New posts" pill and live feed updates | ⬜ | |
| WebSocket reconnect with backoff and missed-event catch-up | ⬜ | |
| Notification unread badge and in-app inbox grouping | ⬜ | |
| Undo for destructive actions (toast with undo) | ⬜ | |
| Design system with tokens, motion guidelines and haptics on mobile | ⬜ | |
| Dark mode and theme support | ⬜ | |
| Reduced-motion and high-contrast support | ⬜ | |
| Progressive Web App (install, offline shell, background sync) | 🟡 | Manifest, offline shell service worker (production builds only) and an offline banner. No background sync, SVG icon only, installability not tested on a device |
| Web push notifications and mobile push (FCM, APNs) | ⬜ | |
| Deep links and universal links | ⬜ | |
| Native mobile apps | ⬜ | See Phase 6 |
| Low-bandwidth / data-saver mode for emerging markets | ⬜ | |
| Core Web Vitals monitoring with real-user data | ⬜ | |
| Keyboard shortcuts and desktop power features | ⬜ | |
| Error boundaries and friendly failure screens | ✅ | A crashed page shows a message with reload and home buttons instead of a blank screen |

### 7.3 Global readiness (languages, money, law)

**Languages and culture**

| Item | Status | Notes |
|------|--------|-------|
| Internationalisation framework (ICU messages, plurals), externalised strings | 🟡 | Small in-house system: English, Spanish, Hindi and Arabic for the app shell (menus, settings, errors, offline notice), a language switcher, saved choice. No plural rules, and most page text is not extracted yet |
| Translation workflow (translation platform, review, fallbacks) | ⬜ | |
| Right-to-left layouts (Arabic, Hebrew, Urdu) | 🟡 | Choosing Arabic flips the page direction and the sidebar. Many pages use left and right spacing that does not mirror yet |
| Locale-aware dates, numbers, currency, units and timezones | 🟡 | Product prices use the browser's currency formatting for the chosen language. Other amounts and dates are not converted yet |
| Automatic translation of posts, comments and messages | ⬜ | |
| Multilingual search (CJK, Indic scripts, transliteration) | ⬜ | |
| Full Unicode, emoji and script-appropriate fonts | ⬜ | |
| Region and language aware feed and trending | ⬜ | |

**Commerce**

| Item | Status | Notes |
|------|--------|-------|
| Multi-currency pricing, FX handling and display in local currency | ⬜ | See Phase 2 |
| Local payment methods per country | ⬜ | See Phase 2 |
| Tax: VAT, GST, US sales tax calculation and invoices | ⬜ | |
| Cross-border shipping, duties and restricted-goods rules | ⬜ | |
| Local address and phone formats | ⬜ | |
| Local business categories and verification documents per country | ⬜ | |
| Seller payouts in local currencies and banks | 🔒 | Needs a payments partner in each region |

**Legal and compliance**

| Item | Status | Notes |
|------|--------|-------|
| Terms of service, privacy policy, community guidelines pages | 🟡 | Public draft pages, linked from sign-in and settings. They need legal review before launch |
| Cookie and tracking consent | 🟡 | The app sets no advertising or tracking cookies, only browser storage for sign-in, cart, language and speed, which the policy states. A consent banner becomes necessary if analytics or ad cookies are added |
| GDPR / UK GDPR, CCPA / CPRA, India DPDP Act, Brazil LGPD: access, export, deletion, correction | 🟡 | Download my data (JSON) and close my account (personal details erased, posts removed, order and payment records kept without the name, blocked while orders or ad-wallet money are open) are built and audited. Correction is the profile editor. No cooling-off period, no per-law review |
| Data residency options (regional storage for EU, India and others) | ⬜ | |
| Age verification and child-safety rules (COPPA, age-appropriate design codes) | ⬜ | |
| EU Digital Services Act: notice-and-action, statements of reasons, transparency reports | ⬜ | |
| Copyright takedown process | ⬜ | |
| Payment compliance: PCI-DSS via Stripe, PSD2 SCA, KYC / AML, sanctions screening | ⬜ | |
| Accessibility to WCAG 2.2 AA (and EU accessibility act) with audit | ⬜ | |
| Data processing agreements and sub-processor list | ⬜ | |

**Global delivery**

| Item | Status | Notes |
|------|--------|-------|
| CDN and edge caching with latency-based routing | ⬜ | |
| Regional deployments close to major user bases | ⬜ | |
| Performance budgets tested on low-end Android devices and slow networks | ⬜ | |

### 7.4 Reliability, observability and operations

| Item | Status | Notes |
|------|--------|-------|
| Audit log of every write | ✅ | |
| Structured logs with correlation IDs | 🟡 | Every response and error body carries an `X-Request-Id` (a caller's id is kept if it is safe) and each request is logged with it. Not JSON-formatted, not passed to other services |
| Metrics (Prometheus or cloud equivalent) and dashboards | 🟡 | `GET /api/ops/metrics` (admin only): request counts and latency histograms by route, uptime, memory. Readiness probe at `/api/ops/ready` (database and Redis). Per instance, no scraper, dashboards or alerts yet |
| Distributed tracing (OpenTelemetry) | ⬜ | |
| Error tracking (Sentry) for frontend and backend | ⬜ | |
| Alerting, on-call rota, incident runbooks, status page | ⬜ | |
| SLOs, error budgets and regular reviews | ⬜ | |
| Backups with point-in-time recovery, tested restores, disaster-recovery drills | ⬜ | |
| Safe schema migrations (expand and contract, no `synchronize` in production) | ⬜ | **Foundation** |
| Infrastructure as code (Terraform) and reproducible environments (dev, staging, production) | ⬜ | |
| CI/CD with automated tests, lint, type checks, security scans | ⬜ | |
| Feature flags, gradual rollouts and kill switches | 🟡 | Three kill switches with an admin screen: checkout, ads and sign-ups. Effective within seconds. No percentage rollouts |
| A/B testing and experiment platform | ⬜ | |
| Secrets manager and key rotation | ⬜ | |
| Chaos and failure-injection testing | ⬜ | |
| Product analytics (funnels, retention, cohorts) | ⬜ | |

### 7.5 Premium service and support

| Item | Status | Notes |
|------|--------|-------|
| In-app help centre and searchable FAQ | ✅ | Searchable FAQ of eight common questions, linked to support |
| Support tickets and live chat with SLAs | 🟡 | Tickets with threaded replies, reopening, solving, a limit of 5 open per member, and reply notifications. First-reply targets (4 hours priority, 24 standard) are shown and late tickets are flagged for staff, but nothing alerts anyone. No live chat |
| Priority support for Pro users and business subscribers | ✅ | Pro members and business accounts are marked priority and shown first to staff |
| Dedicated account management for large sellers | ⬜ | |
| Transactional email templates (receipts, security alerts, digests) with good deliverability | ⬜ | |
| Notification preferences and quiet hours | ⬜ | |
| Guided tours and seller onboarding checklist | ⬜ | |
| In-app feedback, ratings prompts and NPS | ⬜ | |
| Public status page and incident communication | ⬜ | |
| Account recovery assistance and identity verification | ⬜ | |

### 7.6 Admin and internal tools

| Item | Status | Notes |
|------|--------|-------|
| Moderation queue | ✅ | |
| Admin console: user management, suspensions, impersonation with audit | 🟡 | Search accounts, suspend with a recorded reason (signs the person out), reactivate, change roles, read the audit log, work the support queue. Admins cannot suspend themselves or other admins. No impersonation |
| Role-based access control (admin, moderator, finance, support) | 🟡 | Guard and decorator exist (admin, moderator). Finance and support roles and an admin console are still to do |
| Finance tools: payout reconciliation, refunds, commission reports, chargebacks | ⬜ | |
| Fraud review dashboard | ⬜ | |
| Configuration and feature-flag console | 🟡 | Feature switches only |
| Business intelligence dashboards for the team | ⬜ | |
| Content and catalogue management tools | ⬜ | |

### 7.7 Growth and discoverability

| Item | Status | Notes |
|------|--------|-------|
| Server-rendered or pre-rendered public profiles, posts and storefronts for SEO | ⬜ | Single-page app alone ranks poorly |
| Sitemaps, structured data (schema.org Product, LocalBusiness), canonical URLs | ⬜ | |
| Rich link previews (Open Graph, Twitter cards) for shared posts and products | ⬜ | |
| Referral and invite programme with tracking | ⬜ | |
| Embeddable posts and "Buy" widgets for other websites | ⬜ | |
| Re-engagement emails and push with smart batching and frequency caps | ⬜ | |
| Cross-posting and sharing to other platforms | ⬜ | |
| Import from other platforms (followers, products, posts) | ⬜ | |
| Verified-creator and verified-business programmes | ⬜ | |

---

## Recommended next steps (in order)

**Stage A: local build, test and stabilise (now)**

1. **Fix the local environment** (A.0): reseed or create test accounts, find out why the worker is unhealthy, set Wi-Fi to Private for second-device testing, get Stripe test keys.
2. **Decide the Home feed rule** (followers and following only vs all public) and implement it.
3. **Close the high-severity bugs** (A.8): server-side price lookup on orders, and verify payments with Stripe instead of trusting the client.
4. **Build the missing UIs** that block testing (A.9): seller product management, checkout with Stripe.js in test mode, booking, seller and customer order management.
5. **Quick wins:** notification unread badge and click-through links.
6. **Run the local test plan** (A.1 to A.6) area by area, fix bugs as they appear, and record results in the tables.
7. **Automate it** (A.7): unit and integration tests, then Playwright journeys, so each change can be re-checked quickly.
8. **Cheap foundations while code is fresh** (Phase 7): Redis adapter for WebSockets, move `@Cron` jobs to queues, cursor pagination, idempotency keys, i18n strings, structured logging.
9. **Account recovery and security**: email verification, password reset, 2FA, onboarding.
10. **Business subscription billing** to complete the Phase 1 revenue stream.
11. **Stage A sign-off:** all test results ✅, automated tests green, load-test baseline recorded.

**Stage B: cloud staging (after sign-off)**

12. Pick provider and region, set up infrastructure as code, CI/CD, managed Postgres and Redis, object storage with a CDN, HTTPS and a domain, secrets manager, migrations, monitoring and backups.
13. Deploy to staging, re-run the full test plan there, load test against the Phase 7 targets, restore a backup.

**Stage C and D: launch and grow**

14. Legal pages, live Stripe and payouts, admin roles, support and on-call, security review, then public launch.
15. Phase 3 (Pro tier), then the Phase 6 differentiators that best fit the strategy (shoppable posts and live shopping first). Premium-smoothness work (7.2) and globalisation (7.3) run continuously alongside.

---

## Change log

| Date | Change |
|------|--------|
| 2026-11-01 | Phase 7 (local-feasible subset): observability foundations, idempotency, keyset paging, kill switches, admin console, support, data export and deletion, lazy routes, language switcher, PWA shell |
| 2026-11-01 | Phase 6: shoppable posts, flash deals, loyalty, affiliate. Phase 5: market insights. Phase 4: advertising |
| 2026-11-01 | Roadmap reorganised around release stages: Stage A local testing (test plan, local readiness, bug list, automated tests), then cloud staging, launch and scale |
| 2026-11-01 | Roadmap audit: added Phase 7 (global scale, premium experience, reliability, compliance, support, admin, growth) and filled gaps in Phases 1 and 2 |
| 2026-11-01 | Phase 2 backend: marketplace commission, tipping, seller earnings ledger, analytics fee and tip metrics |
| 2026-11-01 | Real-time notifications, shared-post DM cards and recipient notifications |
| 2026-10-31 | Tag-your-following on posts and stories, follower / following / post list modals, Discover ordering fix |
| Earlier | Save, share-via-DM, repost, voice/video calling fixes |

> Keep this file current: when a feature ships, change its mark to ✅, update the phase summary table and add a line to the change log.
