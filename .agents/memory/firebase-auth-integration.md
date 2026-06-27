---
name: Firebase Auth Integration in IPO Mint
description: Lessons from adding Firebase Auth + admin panel to the Express/RN stack
---

## Drizzle-ORM dual virtual store (CRITICAL)

**Rule:** When `firebase-admin` is installed in a workspace package, it transitively brings in `@opentelemetry/api` — which drizzle-orm has as an optional peer dep. This causes pnpm to create TWO virtual store entries for drizzle-orm (`drizzle-orm@x_@types+pg...` vs `drizzle-orm@x_@opentelemetry+api@1.9.1_@types+pg...`), resulting in TS2769 "private property 'shouldInlineParams'" type conflicts across the entire api-server.

**Fix:** Install `@opentelemetry/api` as an optional dep in `@workspace/db` too:
```bash
pnpm --filter @workspace/db add --optional @opentelemetry/api
```
This ensures ALL packages in the workspace resolve the same opentelemetry-flavored drizzle-orm virtual store.

**Why:** pnpm creates separate virtual store entries per unique peer dep combination. Adding the peer to db forces both packages to use the same entry.

## Firebase phone auth — React Native vs Web SDK

In `@react-native-firebase/auth`, phone auth uses a confirmation object pattern (NOT `PhoneAuthProvider.verifyPhoneNumber`):
```ts
// Send OTP
const confirmation = await auth().signInWithPhoneNumber('+91XXXXXXXXXX');
// Verify OTP
await confirmation.confirm(otpCode);
```
Store the `confirmation` object in a `useRef` between the two steps. The web SDK's `PhoneAuthProvider` approach does not apply to RN Firebase.

## Express 5 route params typing

In routes with `:paramName`, always cast:
```ts
const userId = req.params.userId as string;
```
Without the cast, TypeScript infers `string | string[]` which causes overload resolution failures with drizzle-orm's `eq()`.

## Admin panel routing

The API server's `artifact.toml` `paths` array must include `/admin` for the reverse proxy to route `/admin` to the API server:
```toml
paths = ["/api", "/admin"]
```
Without this, `/admin` falls through to the mobile Expo app.

## Expo Router typed routes

For screens not in the static route map (like `/login`), cast router calls:
```ts
router.replace("/login" as never);
// and segment comparisons:
(segments[0] as string) === "login"
```
