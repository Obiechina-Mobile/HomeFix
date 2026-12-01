# HomeFix

HomeFix contains the Expo mobile app, the Supabase backend, and the React admin
dashboard. Payments are intentionally not implemented.

## Mobile app

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` to your Supabase project URL and publishable
   (anon) key.
3. Start the app with `npx expo start`.

The mobile app uses Expo Router and the `homefix` deep-link scheme. Configure
Supabase Auth redirect URLs before testing signup confirmation or password
recovery; see [the deployment guide](./docs/DEPLOYMENT.md).

## Admin dashboard

1. In `admin-web`, install dependencies with `npm install`.
2. Copy `admin-web/.env.example` to `admin-web/.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the same project URL
   and publishable (anon) key.
4. Run `npm run dev` for local development or `npm run build` to create the
   production bundle.

Never place a Supabase service-role key in either frontend environment.

## Checks

From the repository root:

```text
npm run test:bookings-db
npx tsc --noEmit
npx expo lint
```

From `admin-web`, run `npm run build`. Android export and the ordered Supabase
migration deployment procedure are documented in
[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).
