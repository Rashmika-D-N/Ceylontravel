# CeylonDrive

A Sri Lanka marketplace for self-drive vehicles, chauffeur bookings, independent drivers and driver-only rentals from vehicle owners.

## Run locally

Use Node.js 24 or newer. The app has no npm dependencies.

```sh
npm start
```

Open [localhost:3000](http://localhost:3000). The app saves accounts, bookings, itineraries and listings in `data/marketplace.sqlite`. Development mode loads sample listings, including one driver profile. Sample bookings are marked in the app and do not contact a provider.

| Account | Workflow |
| --- | --- |
| Traveller | Filter available rides, save favourites, build an itinerary, request a booking and see its status. |
| Driver | Submit a driver profile, optionally list a vehicle, manage bookings and rent from owners once the driver profile is approved. |
| Vehicle owner | Set prices and availability. Offer vehicles with a driver, for self-drive, for approved-driver rental or for a combination of these uses. |
| Administrator | Review listing documents and approve a listing or return it for changes. |

Providers approve or decline booking requests in their dashboard. Open requests reserve the dates for up to 48 hours. Date ranges are inclusive. Overlapping reservations and blocked dates are checked by the server. Confirmed trips can be marked complete on or after the end date, then reviewed by the traveller. Travellers and providers can exchange messages within a booking.

## Deploy

Use one Node process or one container replica behind an HTTPS reverse proxy. Retain the data directory on persistent storage writable by the service account and back up the SQLite database, including verification documents. Use SQLite's backup mechanism or a consistent snapshot. The service supports the following environment variables.

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` enables secure cookies and starts without sample listings. |
| `APP_ORIGIN` | Full public HTTPS origin, such as `https://booking.example.com`. Required in production. |
| `HOST` | Bind address. Defaults to loopback. The Docker image uses `0.0.0.0`. |
| `PORT` | HTTP port. Defaults to `3000`. |
| `DATA_DIR` | Database directory, defaulting to project-local `data`. The Docker image uses `/app/data`. |
| `ADMIN_EMAIL` and `ADMIN_PASSWORD` | Supply these through your host’s secret configuration on the first run to create the administrator. Use a unique password with at least 14 characters. The variables can be removed once the account exists. |
| `CEYLON_DEMO` | Use `0` for a clean catalogue and required verification uploads, or `1` for an isolated demo. |

For a container, build from this folder with `docker build -t ceylondrive .`, then supply the environment settings above. Mount a persistent volume at `/app/data` and forward the proxy to port 3000. A plain Node deployment uses `npm start`.

This release uses provider-approved booking requests. Online payment, email and SMS notifications, and self-service password recovery require integrations. Arrange those separately if your launch requires them. The included generated imagery is illustrative. Replace it with actual fleet photos where available.

## Checks

```sh
npm run check
npm test
```

The integration test launches the app with an isolated local database and synthetic accounts. It checks listing review, owner-only controls, private documents, driver-rental authorization, availability, concurrent booking requests, messages and itinerary persistence.
