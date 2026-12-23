# MedRecords

Family health records PWA by CleartrackApps: medications, appointments, vitals, medical records, physicians, pharmacies, emergency contacts, medical spending and a care log.

- **Live app:** https://cleartrackapps.com/medical-records-keeper/
- **Demo repo:** https://github.com/rapunzlnflt-afk/medical-records-demo

## Layout

| Path | Purpose |
|------|---------|
| `client/src/pages/` | App screens |
| `client/src/lib/db.ts` | On-device database (Dexie, `MedicalRecordsKeeper`) |
| `client/public/caregiver.html` | Caregiver link page |
| `client/public/sw.js` | Service worker |
| `supabase/` | Edge Functions and migrations for reminders, sharing and key delivery |
| `REMINDERS_SETUP.md` | Phone reminder setup, and what data leaves the device |

## Develop

`npm ci`, then `npm run dev`. `npm run check` runs the type check and `npm run build` writes `dist/public`.

## Release

Pushing to `main` builds and deploys through `.github/workflows/deploy-pages.yml`. Supabase migrations and Edge Functions are not deployed by that workflow; release them separately.

All CleartrackApps apps and demos share the cleartrackapps.com origin, so they share one browser storage area. Keep database, storage and cache names unique to this app. User-facing changes also need to be made in the demo repo.
