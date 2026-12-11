# Play Console: Data safety answers and launch checklist

> **BEFORE LAUNCH: NOT DONE YET. The privacy policy already states these as fact.**
> - [ ] Create the PostHog project (none exists yet).
> - [ ] In that project turn on **Discard client IP data** (the policy says "our PostHog project is set to
>   discard IP addresses"; that is untrue until this is done).
> - [ ] Set `POSTHOG_KEY` (and `POSTHOG_HOST` if EU) in `www/js/stats.js`. It is `""` now, so nothing is sent.
> - [ ] Fill `[EFFECTIVE DATE]`, `[DEVELOPER NAME]` and `[CONTACT EMAIL]` in `www/privacy.html`.
> - [ ] Host `www/privacy.html` at a public HTTPS URL and enter that URL in Play Console.

Based on what the code sends as of 2026-12-11 (`www/js/stats.js`). If `ALLOW` / `PROP_TYPES` in that file
change, or any other network call is added (crash reporting, purchases, ads), redo this form and
`www/privacy.html`.

## What actually leaves the device

Only when the user chose "Yes, share anonymous statistics" (first-run screen or Settings > Privacy) **and**
`POSTHOG_KEY` is set in `www/js/stats.js`:

- `POST https://us.i.posthog.com/batch/` over HTTPS to PostHog (analytics processor acting for the developer).
- Per event: event name from a fixed list; fixed-value props (drink kind, category, booleans, counts, and
  the built-in recipe catalogue id for `recipe_viewed` / `recipe_favorited`);
  client timestamp rounded down to the hour (no `sent_at`); `platform` (android/web); `$lib: "port-and-pour"`; `distinct_id` = random per-install
  UUID (`state.installId`); `$process_person_profile: false`; `$geoip_disable: true`.
- Never: notes, drink/trip/person names, search text, prices, location, contacts, device hardware IDs,
  advertising ID.
- PostHog receives the connection's IP address in transit. Turn on **Discard client IP data** in the PostHog
  project settings so it is not stored (https://posthog.com/docs/product-analytics/privacy).

Opting out sends nothing more (there is no "opted out" event) and deletes unsent events.

Everything else (drinks, notes, trips, settings) is stored on the device. The app has no account and no
server copy of the log; Play does not count on-device storage as collection ("On-device access/processing
... does not need to be disclosed"). The app keeps `allowBackup` on, so if the user has Android backup turned
on, the log is included in **their own** Google backup and in device-to-device transfer. That is
Android's backup made for the user, not data sent to the developer. The "Copy full backup" export leaves out
the install ID.

## Data safety form answers

Source for definitions: https://support.google.com/googleplay/android-developer/answer/10787469

**Data collection and security**

| Question | Answer | Why |
|---|---|---|
| Does your app collect or share any of the required user data types? | **Yes** | The install ID is pseudonymous; Play says "User data collected pseudonymously must be disclosed". |
| Is all of the user data collected by your app encrypted in transit? | **Yes** | HTTPS only (`https://*.posthog.com`, enforced by the page CSP `connect-src`). |
| Do you provide a way for users to request that their data is deleted? | **No** (recommended answer) | Users cannot see their install ID and events hold no contact details, so a request cannot be matched. Opting out deletes unsent events on the phone; uninstall/clear data deletes the ID. If you later show the install ID in Settings and accept deletion requests by email, change to Yes. |

**Data types** (select only these two)

| Data type | Collected | Shared | Processed ephemerally | Required or optional | Purpose |
|---|---|---|---|---|---|
| App activity > **App interactions** | Yes | No | No | **Optional** (user can opt out and still use the app) | **Analytics** |
| Device or other IDs > **Device or other IDs** (random app install ID) | Yes | No | No | **Optional** | **Analytics** |

- **Shared: No.** PostHog processes the data on the developer's behalf, and Play's form says transfers to a
  "service provider" that "processes user data on behalf of the developer and based on the developer's
  instructions" do not need to be disclosed as sharing.
- Do **not** select: Location, Personal info, Financial info (prices stay on device), Health and fitness,
  Messages, Photos, Contacts, In-app search history (search text is never sent; only that a search happened),
  Other user-generated content, App info and performance (no crash logs), Web browsing.
- Not selling data, no ads, no advertising ID: there is no "advertising or marketing" purpose.

**Security practices summary shown to users** should then read roughly: "Data is encrypted in transit",
"You can request that data be deleted" = not shown, and "Data collected: App activity, Device or other IDs
(optional, analytics)".

If `POSTHOG_KEY` is still empty when you publish, nothing is sent. You may then answer "No data collected",
but you must update the form **before** releasing a build that has the key set. Simplest: answer as above
from the start.

## Other Play Console declarations touched by this app

- **Privacy policy URL**: required for every app, plus "a privacy policy link or text within the app itself"
  (User Data policy, https://support.google.com/googleplay/android-developer/answer/10144311).
  `www/privacy.html` is the single copy: it ships in the app (linked from the first-run screen and from
  Settings > Privacy, works offline) and the same file must be hosted at a public HTTPS URL for Play Console
  (see the pre-launch box at the top).
- **Ads**: No. **App access**: all features available without login.
- **Target audience and content**: 18+ only. **Content rating**: see `docs/store-listing.md`.
- **Alcohol policy**: no sale of alcohol, no encouragement of excessive drinking, not aimed at minors
  (https://support.google.com/googleplay/android-developer/answer/9878810).

## Launch checklist for a new personal developer account

Each item checked against Play Console Help on 2026-12-11. Re-verify on the linked page before acting; these
rules change.

- [ ] **Closed test: at least 12 testers, opted in continuously for 14 days**, before you can apply for
  production access. Applies to personal accounts created after November 13, 2023. "At least 12 testers must
  be opted in to your closed test when you apply for production access, and they must have been opted in
  continuously for the preceding 14 days." Then apply for production access from the Dashboard and answer
  the questions about testing.
  https://support.google.com/googleplay/android-developer/answer/14151465
  Tip: recruit 15-20 testers so drop-outs do not reset the count; keep them installed for the full 14 days.
- [ ] **Target API level**: from August 31, 2026, new apps and updates must target **Android 16 (API level 36)**
  or higher (phone apps). Check `android/app/build.gradle` / `variables.gradle` `targetSdkVersion`.
  https://support.google.com/googleplay/android-developer/answer/11926878
- [ ] **App signing**: upload an Android App Bundle (`.aab`) signed with your upload key; Google holds the app
  signing key via Play App Signing. Back up the upload keystore and its passwords outside the repo.
  https://support.google.com/googleplay/android-developer/answer/9842756
- [ ] **Privacy policy URL** in App content, and link in the app (see above).
  https://support.google.com/googleplay/android-developer/answer/10144311
- [ ] **Data safety form** filled as above.
  https://support.google.com/googleplay/android-developer/answer/10787469
- [ ] **Content rating questionnaire** and **Target audience** (18+).
  https://support.google.com/googleplay/android-developer/answer/9898843
- [ ] **Store listing assets**: icon 512 x 512, feature graphic 1024 x 500, 2-8 phone screenshots.
  https://support.google.com/googleplay/android-developer/answer/9866151
- [ ] **Set up and review the app** (app access, ads, etc.) and prepare for review:
  https://support.google.com/googleplay/android-developer/answer/113469 and
  https://support.google.com/googleplay/android-developer/answer/9859455
- [ ] Set `POSTHOG_KEY` (and `POSTHOG_HOST` for EU) in `www/js/stats.js`, turn on "Discard client IP data" in
  PostHog, and confirm events arrive from a test device before the closed test starts.
