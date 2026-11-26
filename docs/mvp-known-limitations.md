# MVP Known Limitations

These are intentional limitations for the first Family Engine release.

## Product Scope

- No escrow.
- SubsMarket does not accept money.
- SubsMarket does not verify bank transfers.
- Payment happens directly between participant and owner.
- Member payment receipts and arbitration disputes are not included in this
  release (owner yearly `FamilyPaymentProof` screenshots and Telegram bot
  moderation ARE implemented).
- Full complaints/reviews are not included (public profiles `public_name`/`bio`,
  completed deals count, and 1–5 deal ratings `UserRating` ARE implemented).
- Web admin panel is not included (admin bot commands `/verify`, `/unverify`,
  and yearly family moderation buttons ARE implemented).
- Account sales are a bulletin board: SubsMarket does not verify payment,
  credentials, delivery, or ownership of an account.
- Mobile-data sales are a bulletin board: SubsMarket does not verify stock,
  payment, or transfer of GB.

## Families

- Owner counts as one family member.
- Free owner limit is two active owner families.
- This limit can become paid later.
- Family subscriptions and family tariffs use the same Family Engine.
- Tariffs do not have slot types yet: one place means one participant.
- Full families are hidden from search.
- Invite code can still open the family card, even if the family is full.

## Requests

- A candidate can have at most three active requests for one service.
- Rejected request cannot be sent again to the same family.
- Candidate self-cancel does not count as rejection.
- Expired request does not punish the candidate.
- Owner rejection has no reason in MVP.

## Access And Payments

- Owner gives access first.
- Participant pays only after confirming access.
- Payment requisites are hidden until access is confirmed.
- Only phone numbers are allowed as payment requisites.
- Card numbers and IBAN are forbidden.
- First payment has a 30-minute timer, but the platform does not automatically
  remove a participant for non-payment.
- Regular payments are tracked by reminders and owner confirmation.
- Money conflicts are resolved by users in Telegram chat, outside SubsMarket.

## Operations

- Current production uses Render/Vercel plus Supabase/Postgres.
- Redis rate limiting is connected through Upstash.
- Healthchecks.io checks heartbeat pings from `ops/cloudflare-jobs-scheduler`
  and uptime monitoring covers `/health`.
- GitHub Actions also has a fallback jobs and uptime workflow.
- Free infrastructure can have cold starts or slower `/ready` checks.
- Paid Render/Supabase plans are recommended before a large public launch.

## Later Modules

- Member monthly payment receipts (if needed beyond yearly proofs).
- Disputes & arbitration.
- Complaints/penalties and web admin panel.
