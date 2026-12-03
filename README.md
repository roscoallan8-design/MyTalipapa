# MyTalipapa — Prototype (Phase 1: clickable front-end)

A web-based geotagged community concern reporting and service management system
with duplicate report detection and hotspot mapping for **Barangay Talipapa, Quezon City**.

> **Phase 1 status:** every screen and all four algorithms work in the browser with
> **fictional sample data** saved in the browser (localStorage). Nothing is sent to a server yet.
> **Phase 2** replaces only `assets/js/store.js` with PHP + MySQL endpoints.

---

## Run it on XAMPP

1. Copy the whole `mytalipapa` folder into `C:\xampp\htdocs\`.
2. Start **Apache** in the XAMPP Control Panel. MySQL isn't needed until Phase 2.
3. Open **http://localhost/mytalipapa/** in Chrome or Edge.
4. Click **Log in** and use a demo account. The password for all of them is `demo123`.

| Username | Role | Use it to… |
|---|---|---|
| `resident` | Resident (Juan Dela Cruz) | Report a concern, track reports |
| `staff` | Barangay Staff | Verify, review duplicate flags, assign, close, approve accounts |
| `field1` | Field Personnel (garbage & pothole) | Start work, resolve with photo + GPS |
| `field2` | Field Personnel (fogging & tree) | Same, other team |
| `official` | Barangay Official | Dashboard, hotspot map, reports (print/CSV) |
| `admin` | Administrator | Users, settings, holidays, hotlines, boundary & areas |

To start over, use **Reset demo data** in the footer of the landing page.

### Testing on a phone (important)
Phones allow **location and camera only over HTTPS** or on `localhost`.
Opening `http://192.168.x.x/mytalipapa` from a phone on the same Wi-Fi will show the
page, but GPS won't work (you can still drag the pin). Options:
- Use Chrome DevTools device mode on the laptop (localhost counts as secure), or
- Enable XAMPP's built-in HTTPS (`https://<laptop-ip>/mytalipapa`, accept the warning), or
- Use a tunnel such as ngrok during demos.

Map tiles come from OpenStreetMap, so the computer needs internet access.

---

## What's in the prototype (maps to Chapter 1 objectives)

| Objective / module | Where |
|---|---|
| 1.1 Account registration, user & role management | `#/register`, Staff › Resident Accounts, Admin › Users & Roles |
| 1.2 Concern reporting with geotagging & map pinning | Resident › Report a Concern (4-step wizard) |
| 1.3 Verification & duplicate review | Staff › Concerns (tabs: To verify, Duplicate flags) |
| 1.4 Assignment, workflow, resolution tracking | Staff › To assign / In the field / To close; Field › My Tasks |
| 1.5 Dashboard, hotspot map, reports | Official › Dashboard, Hotspot Map, Reports |
| 1.6 System settings & activity history | Admin › Settings, Boundary & Areas; Activity |
| Emergency hotlines | Landing page section + red ribbon at the bottom of every other page |

### The four algorithms: `assets/js/algorithms.js`
1. **Geofence:** ray-casting point-in-polygon against the barangay boundary, then each area. It runs live while the resident drags the pin.
2. **Duplicate detection:** finds open reports of the same category within the last *D* days, filters them with a bounding box, then uses haversine distance within radius *r*. The nearest match is flagged for staff, and staff confirm or dismiss it.
3. **DBSCAN hotspots:** runs on each category's reports for the selected period using haversine distance. ε and minPts come from Settings.
4. **Priority and deadlines:** score = w₁·severity + w₂·linked duplicates + w₃·days open. Due date = processing days counted in working days, skipping weekends and listed holidays.

---

## Decisions & assumptions (please confirm)

- **Categories:** Garbage & Recyclables, **Pothole / Road Repair** (replaces drainage, as instructed), Fogging, Tree Trimming.
- **Starting settings** (all editable under Admin › Settings):

  | Category | Severity | Processing time | Dup. radius | Dup. window |
  |---|---|---|---|---|
  | Garbage | 3 | 3 working days | 50 m | 3 days |
  | Pothole | 3 | 7 working days | 30 m | 14 days |
  | Fogging | 2 | 7 working days | 150 m | 14 days |
  | Tree trimming | 2 | 10 working days | 30 m | 14 days |

  DBSCAN ε = 100 m, minPts = 3. Priority weights 10 / 5 / 1. Resolution photo expected within 100 m of the pin.
- **Boundary & areas are TEMPORARY.** They're an approximation around Talipapa's published centroid (14.6872 N, 121.0248 E), split into 4 placeholder "Areas", and the map shows them dashed.
  When the official map arrives, use **Admin › Boundary & Areas** to:
  - trace it by clicking on the map (a Satellite view is available), or
  - **import** GeoJSON or **KML from Google My Maps** (⋮ › Export to KML/KMZ, choosing KML). Then untick "temporary", save, and click **Re-assign areas of existing reports**.
- **Resident verification:** the resident chooses either a QC ID photo upload, or name + address + mobile number with an optional RBI number. Staff approve or reject the account before the resident can file reports.
- **Hotlines** come from the national e-Hotlines directory and the QC government site: 911, QC Helpline 122, QC DRRMO, MMDA 136, PNP 117, BFP, and Red Cross 143.
  The **Barangay Talipapa hall number is a placeholder.** Set it in Admin › Settings. Re-verify all numbers before deployment.
- **Holidays:** the 2026–2027 regular and special non-working days are pre-loaded. Add the Eid holidays when they're proclaimed.
- **Logo:** `assets/img/seal.svg` is a simplified redraw of the barangay seal. To use the official seal, replace that file, or save a PNG as `assets/img/seal.png` and change `seal.svg` to `seal.png` in `index.html`, `ui.js` and `views-public.js`.
- **Colors:** royal blue `#1B3FA0` is the primary color, gold `#E8B11C` is for actions and highlights, and blood red `#A4161A` is for emergencies and overdue items. Green `#2E7D32` comes from the seal and marks resolved items. The category colors passed a colorblind-safety check.
- **Notifications** are in-app only. SMS is excluded in your delimitations.

## Phase 2 (next): PHP + MySQL on XAMPP
- `database/schema.sql`: tables for users, concerns, concern_photos, assignments, activity_log, categories, settings, holidays, areas and hotlines.
- `api/*.php`: one endpoint per `Store` method. Passwords hashed with `password_hash()`, PHP sessions with role checks on every endpoint, prepared statements, and photos saved to `uploads/` with size and type checks.
- The algorithms will be ported 1:1 to PHP, so the geofence and duplicate checks are enforced on the server.
- The views stay the same; `store.js` switches to `fetch()` calls.

## File map
```
index.html                 entry page (single-page app, hash routes)
assets/css/styles.css      theme + components
assets/js/algorithms.js    Algorithms 1–4 (pure functions)
assets/js/store.js         data layer: Phase 1 localStorage; Phase 2 → PHP API
assets/js/ui.js            router, layout, emergency ribbon, map & photo helpers
assets/js/views-*.js       pages per role (public, resident, staff, field, official, admin)
assets/vendor/leaflet/     Leaflet 1.9.4 (bundled locally, no CDN needed)
assets/img/seal.svg        placeholder seal
```
