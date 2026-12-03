/* =========================================================
   MyTalipapa — core algorithms (Chapter 1, Algorithms 1–4)
   Pure functions, no DOM. The Phase 2 PHP back end will port these 1:1.
   Polygons are arrays of [lat, lng] points (first point NOT repeated).
   ========================================================= */
(function (global) {
  'use strict';

  const EARTH_RADIUS_M = 6371000; // mean Earth radius (Sinnott, 1984)
  const OPEN_STATUSES = ['Submitted', 'Verified', 'Assigned', 'In Progress'];
  const DAY = 86400000;

  /* ---------- Algorithm 1: Geofence (ray-casting point-in-polygon) ----------
     Cast a horizontal ray from the point and count edge crossings.
     Odd = inside, even = outside. O(n) for n edges. */
  function pointInPolygon(lat, lng, polygon) {
    if (!polygon || polygon.length < 3) return false;
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const yi = polygon[i][0], xi = polygon[i][1];
      const yj = polygon[j][0], xj = polygon[j][1];
      const crosses = (yi > lat) !== (yj > lat) &&
        lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      if (crosses) inside = !inside;
    }
    return inside;
  }

  /** Validate a pin: inside barangay? which area? */
  function geofence(lat, lng, boundary, areas) {
    if (!pointInPolygon(lat, lng, boundary)) {
      return { inside: false, areaId: null, message: 'This location is outside Barangay Talipapa.' };
    }
    const area = (areas || []).find(a => pointInPolygon(lat, lng, a.polygon));
    return { inside: true, areaId: area ? area.id : null, message: area ? 'Inside Barangay Talipapa · ' + area.name : 'Inside Barangay Talipapa (no area matched)' };
  }

  /* ---------- Haversine distance (metres) ---------- */
  function haversine(lat1, lng1, lat2, lng2) {
    const toRad = d => (d * Math.PI) / 180;
    const dPhi = toRad(lat2 - lat1);
    const dLam = toRad(lng2 - lng1);
    const a = Math.sin(dPhi / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLam / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  /* ---------- Algorithm 2: Rule-based duplicate detection ----------
     1. open reports of same category filed within last D days
     2. bounding-box pre-filter
     3. haversine to each remaining candidate
     4. nearest within radius r => likely duplicate */
  function findLikelyDuplicate(report, concerns, category) {
    const r = Number(category.dupRadiusM);
    const windowMs = Number(category.dupWindowDays) * DAY;
    const t = new Date(report.createdAt).getTime();
    // ~ metres per degree; generous box so we never drop a true candidate
    const dLat = r / 111320;
    const dLng = r / (111320 * Math.cos((report.lat * Math.PI) / 180));

    let best = null;
    for (const c of concerns) {
      if (c.id === report.id) continue;
      if (c.categoryId !== report.categoryId) continue;
      if (!OPEN_STATUSES.includes(c.status)) continue;
      if (c.duplicateOf) continue; // compare against originals only
      const age = t - new Date(c.createdAt).getTime();
      if (age < 0 || age > windowMs) continue;
      if (Math.abs(c.lat - report.lat) > dLat || Math.abs(c.lng - report.lng) > dLng) continue;
      const d = haversine(report.lat, report.lng, c.lat, c.lng);
      if (d <= r && (!best || d < best.distance)) best = { id: c.id, distance: d };
    }
    return best; // null when not a likely duplicate
  }

  /* ---------- Algorithm 3: DBSCAN hotspot clustering (haversine) ----------
     points: [{id, lat, lng, ...}]  eps in metres, minPts includes the point itself.
     Returns { clusters: [{id, members:[points], centroid:[lat,lng], radius}], noise:[points] }
     Direct O(n^2) neighbour search — fine for on-demand barangay volumes. */
  function dbscan(points, epsM, minPts) {
    const n = points.length;
    const labels = new Array(n).fill(undefined); // undefined=unvisited, -1=noise, k>=0 cluster
    const neighbours = i => {
      const out = [];
      for (let j = 0; j < n; j++) {
        if (haversine(points[i].lat, points[i].lng, points[j].lat, points[j].lng) <= epsM) out.push(j);
      }
      return out;
    };
    let k = -1;
    for (let i = 0; i < n; i++) {
      if (labels[i] !== undefined) continue;
      const nb = neighbours(i);
      if (nb.length < minPts) { labels[i] = -1; continue; }
      k++;
      labels[i] = k;
      const seeds = nb.filter(j => j !== i);
      for (let s = 0; s < seeds.length; s++) {
        const q = seeds[s];
        if (labels[q] === -1) labels[q] = k; // border point
        if (labels[q] !== undefined) continue;
        labels[q] = k;
        const nq = neighbours(q);
        if (nq.length >= minPts) {
          for (const x of nq) if (!seeds.includes(x)) seeds.push(x);
        }
      }
    }
    const clusters = [];
    for (let c = 0; c <= k; c++) {
      const members = points.filter((_, i) => labels[i] === c);
      const lat = members.reduce((s, p) => s + p.lat, 0) / members.length;
      const lng = members.reduce((s, p) => s + p.lng, 0) / members.length;
      const radius = Math.max(...members.map(p => haversine(lat, lng, p.lat, p.lng)));
      const times = members.map(p => new Date(p.createdAt).getTime());
      clusters.push({
        id: c + 1, members, centroid: [lat, lng], radius,
        from: new Date(Math.min(...times)).toISOString(),
        to: new Date(Math.max(...times)).toISOString()
      });
    }
    clusters.sort((a, b) => b.members.length - a.members.length);
    clusters.forEach((c, i) => (c.id = i + 1));
    return { clusters, noise: points.filter((_, i) => labels[i] === -1) };
  }

  /* ---------- Algorithm 4: Priority scoring + working-day deadlines ---------- */
  function daysOpen(concern, now) {
    return Math.max(0, Math.floor((new Date(now) - new Date(concern.createdAt)) / DAY));
  }

  /** score = wS*severity + wD*linkedDuplicates + wA*daysOpen */
  function priorityScore(concern, category, weights, now) {
    const sev = Number(category ? category.severity : 1);
    const dups = Number(concern.duplicateCount || 0);
    const age = daysOpen(concern, now);
    return Math.round((weights.severity * sev + weights.duplicates * dups + weights.age * age) * 10) / 10;
  }

  function isoDate(d) {
    const z = new Date(d);
    return z.getFullYear() + '-' + String(z.getMonth() + 1).padStart(2, '0') + '-' + String(z.getDate()).padStart(2, '0');
  }

  /** Add N working days (skip Sat/Sun and listed holidays) to a start date. */
  function addWorkingDays(start, n, holidays) {
    const hol = new Set((holidays || []).map(h => h.date));
    const d = new Date(start);
    d.setHours(17, 0, 0, 0); // due end of office day
    let added = 0;
    while (added < n) {
      d.setDate(d.getDate() + 1);
      const wd = d.getDay();
      if (wd === 0 || wd === 6) continue;
      if (hol.has(isoDate(d))) continue;
      added++;
    }
    return d.toISOString();
  }

  function isOverdue(concern, now) {
    return !!concern.dueAt && OPEN_STATUSES.includes(concern.status) && new Date(concern.dueAt) < new Date(now);
  }

  global.Algo = {
    OPEN_STATUSES, pointInPolygon, geofence, haversine, findLikelyDuplicate,
    dbscan, priorityScore, addWorkingDays, isOverdue, daysOpen, isoDate
  };
})(window);
