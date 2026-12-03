/* =========================================================
   MyTalipapa — data layer (PHASE 1: browser demo, localStorage)
   ---------------------------------------------------------
   Every method is async and mirrors a future PHP endpoint, e.g.
     Store.submitConcern(data)  ->  POST /api/concerns.php
     Store.assign(id, userId)   ->  POST /api/concerns.php?action=assign
   In Phase 2 only this file is replaced by fetch() calls; the views stay.
   All seeded people and reports are FICTIONAL (Data Privacy Act).
   ========================================================= */
(function (global) {
  'use strict';
  const KEY = 'mytalipapa.db.v1';
  const SESSION = 'mytalipapa.session';
  const DAY = 86400000;
  let db = null;

  /* ---------- Temporary geography (replace via Admin › Boundary & Areas) ----------
     Approximation of Barangay Talipapa (PhilAtlas centroid 14.6872, 121.0248;
     extent ≈ 14.679–14.693 N, 121.015–121.032 E). NOT OFFICIAL. */
  const O = [14.6860, 121.0235];
  const V = {
    A: [14.6925, 121.0170], B: [14.6930, 121.0235], C: [14.6918, 121.0310], D: [14.6860, 121.0320],
    E: [14.6800, 121.0295], F: [14.6795, 121.0235], G: [14.6805, 121.0160], H: [14.6860, 121.0152]
  };
  const TEMP_BOUNDARY = [V.A, V.B, V.C, V.D, V.E, V.F, V.G, V.H];
  const TEMP_AREAS = [
    { id: 'area-1', name: 'Area 1', polygon: [V.H, V.A, V.B, O] },
    { id: 'area-2', name: 'Area 2', polygon: [V.B, V.C, V.D, O] },
    { id: 'area-3', name: 'Area 3', polygon: [V.D, V.E, V.F, O] },
    { id: 'area-4', name: 'Area 4', polygon: [V.F, V.G, V.H, O] }
  ];

  const CATEGORIES = [
    { id: 'garbage', name: 'Garbage & Recyclables Collection', short: 'Garbage', icon: 'trash', color: '#2E7D32',
      examples: 'Uncollected garbage, overflowing collection points, recyclables awaiting pickup',
      severity: 3, processingDays: 3, dupRadiusM: 50, dupWindowDays: 3, active: true },
    { id: 'pothole', name: 'Pothole / Road Repair', short: 'Pothole', icon: 'pothole', color: '#E8860C',
      examples: 'Potholes and damaged pavement on public roads covered by the barangay',
      severity: 3, processingDays: 7, dupRadiusM: 30, dupWindowDays: 14, active: true },
    { id: 'fogging', name: 'Fogging (Mosquito Control)', short: 'Fogging', icon: 'fog', color: '#8B3FD9',
      examples: 'Requests for fogging in areas with mosquito concerns',
      severity: 2, processingDays: 7, dupRadiusM: 150, dupWindowDays: 14, active: true },
    { id: 'tree', name: 'Tree Trimming', short: 'Tree', icon: 'tree', color: '#0891B2',
      examples: 'Overgrown branches near roads, houses, or power lines',
      severity: 2, processingDays: 10, dupRadiusM: 30, dupWindowDays: 14, active: true }
  ];

  // 2026–2027 Philippine holidays (regular + special non-working). Admin should
  // verify against the official Presidential Proclamation each year; Eid dates
  // are announced separately and must be added when proclaimed.
  const HOLIDAYS = [
    ['2026-01-01', "New Year's Day"], ['2026-02-17', 'Chinese New Year'], ['2026-04-02', 'Maundy Thursday'],
    ['2026-04-03', 'Good Friday'], ['2026-04-04', 'Black Saturday'], ['2026-04-09', 'Araw ng Kagitingan'],
    ['2026-05-01', 'Labor Day'], ['2026-06-12', 'Independence Day'], ['2026-08-21', 'Ninoy Aquino Day'],
    ['2026-08-31', 'National Heroes Day'], ['2026-11-01', "All Saints' Day"], ['2026-11-02', "All Souls' Day"],
    ['2026-11-30', 'Bonifacio Day'], ['2026-12-08', 'Immaculate Conception'], ['2026-12-24', 'Christmas Eve'],
    ['2026-12-25', 'Christmas Day'], ['2026-12-30', 'Rizal Day'], ['2026-12-31', 'Last Day of the Year'],
    ['2027-01-01', "New Year's Day"], ['2027-02-06', 'Chinese New Year'], ['2027-03-25', 'Maundy Thursday'],
    ['2027-03-26', 'Good Friday'], ['2027-03-27', 'Black Saturday'], ['2027-04-09', 'Araw ng Kagitingan'],
    ['2027-05-01', 'Labor Day'], ['2027-06-12', 'Independence Day'], ['2027-08-21', 'Ninoy Aquino Day'],
    ['2027-08-30', 'National Heroes Day'], ['2027-11-01', "All Saints' Day"], ['2027-11-02', "All Souls' Day"],
    ['2027-11-30', 'Bonifacio Day'], ['2027-12-08', 'Immaculate Conception'], ['2027-12-24', 'Christmas Eve'],
    ['2027-12-25', 'Christmas Day'], ['2027-12-30', 'Rizal Day'], ['2027-12-31', 'Last Day of the Year']
  ].map(([date, name]) => ({ date, name }));

  // Numbers from ehotlines.e.gov.ph and quezoncity.gov.ph — admin should re-verify.
  const HOTLINES = [
    { id: 'h911', name: 'National Emergency Hotline', number: '911', desc: 'Police, fire, medical — 24/7', primary: true },
    { id: 'hqc', name: 'QC Helpline', number: '122', desc: 'Quezon City 24/7 helpline', primary: true },
    { id: 'hdrrmo', name: 'QC DRRMO', number: '(02) 8927-5914', alt: '(02) 8928-4396', desc: 'Disaster & rescue' },
    { id: 'hmmda', name: 'MMDA', number: '136', desc: 'Metro Manila traffic & road emergencies' },
    { id: 'hpnp', name: 'PNP Hotline', number: '117', alt: 'Text 0917-847-5757', desc: 'Philippine National Police' },
    { id: 'hbfp', name: 'BFP (Fire)', number: '(02) 8426-0219', alt: '(02) 8426-0246', desc: 'Bureau of Fire Protection' },
    { id: 'hprc', name: 'Philippine Red Cross', number: '143', alt: '(02) 8790-2300', desc: 'Ambulance & rescue' },
    { id: 'hbrgy', name: 'Barangay Talipapa Hall', number: 'To be provided', desc: 'Set this in Admin › Settings', placeholder: true }
  ];

  /* ---------- helpers ---------- */
  let seedRng = 7;
  const rnd = () => ((seedRng = (seedRng * 16807) % 2147483647) - 1) / 2147483646;
  const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clone = o => JSON.parse(JSON.stringify(o));
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { throw new Error('Browser storage is full. Use “Reset demo data” in the footer.'); }
  };
  const nowIso = () => new Date().toISOString();
  const ok = v => Promise.resolve(clone(v));

  function jitter(center, metres) {
    const r = metres * Math.sqrt(rnd());
    const t = rnd() * 2 * Math.PI;
    return [center[0] + (r * Math.cos(t)) / 111320, center[1] + (r * Math.sin(t)) / (111320 * Math.cos(center[0] * Math.PI / 180))];
  }
  function randomInside() {
    for (;;) {
      const p = [14.6800 + rnd() * 0.0125, 121.0158 + rnd() * 0.0160];
      if (Algo.pointInPolygon(p[0], p[1], TEMP_BOUNDARY)) return p;
    }
  }
  function nextRef(d) {
    const year = new Date(d || Date.now()).getFullYear();
    db.meta.refSeq = (db.meta.refSeq || 0) + 1;
    return 'MT-' + year + '-' + String(db.meta.refSeq).padStart(4, '0');
  }

  /* ---------- Seed ---------- */
  function seed() {
    seedRng = 7;
    const t0 = Date.now();
    db = {
      meta: { version: 1, seededAt: nowIso(), refSeq: 0 },
      settings: {
        categories: clone(CATEGORIES),
        weights: { severity: 10, duplicates: 5, age: 1 },
        dbscan: { epsM: 100, minPts: 3 },
        holidays: clone(HOLIDAYS),
        hotlines: clone(HOTLINES),
        boundary: clone(TEMP_BOUNDARY),
        boundaryIsTemporary: true,
        areas: clone(TEMP_AREAS),
        resolutionMaxDistanceM: 100
      },
      users: [], concerns: [], activity: [], notifications: []
    };
    const U = (o) => { const u = Object.assign({ id: uid('u'), status: 'active', password: 'demo123', createdAt: new Date(t0 - 120 * DAY).toISOString() }, o); db.users.push(u); return u; };
    const admin = U({ username: 'admin', name: 'Admin Account', role: 'admin' });
    const staff = U({ username: 'staff', name: 'Maria Santos', role: 'staff', position: 'Barangay Secretary' });
    const f1 = U({ username: 'field1', name: 'Jose Reyes', role: 'field', teams: ['garbage', 'pothole'], position: 'Street Sweeper / Road Crew' });
    const f2 = U({ username: 'field2', name: 'Ramon Cruz', role: 'field', teams: ['fogging', 'tree'], position: 'Health & Environment Crew' });
    U({ username: 'official', name: 'Hon. Ana Villanueva', role: 'official', position: 'Barangay Kagawad' });
    const res = U({ username: 'resident', name: 'Juan Dela Cruz', role: 'resident', contact: '09171234567', address: '12 Sampaguita St.', areaId: 'area-2', verifyMethod: 'details', rbiNo: '' });
    const res2 = U({ username: 'liza', name: 'Liza Mercado', role: 'resident', contact: '09181112222', address: '45 Rosal St.', areaId: 'area-3', verifyMethod: 'qcid' });
    const res3 = U({ username: 'pedro', name: 'Pedro Bautista', role: 'resident', contact: '09192223333', address: '8 Ilang-Ilang St.', areaId: 'area-1', verifyMethod: 'details', rbiNo: 'RBI-164-00231' });
    U({ username: 'carla', name: 'Carla Ramos', role: 'resident', status: 'pending', contact: '09201234567', address: '3 Camia St.', areaId: 'area-4', verifyMethod: 'qcid', qcIdPhoto: 'placeholder:qcid', createdAt: new Date(t0 - 1 * DAY).toISOString() });
    U({ username: 'mark', name: 'Mark Villareal', role: 'resident', status: 'pending', contact: '09211239876', address: '27 Dahlia St.', areaId: 'area-2', verifyMethod: 'details', rbiNo: 'RBI-164-01877', createdAt: new Date(t0 - 2 * DAY).toISOString() });
    const residents = [res, res2, res3];
    const fieldFor = cat => (cat === 'garbage' || cat === 'pothole') ? f1 : f2;

    const descs = {
      garbage: ['Garbage not collected for 3 days, already smells.', 'Overflowing collection point near the corner store.', 'Sacks of recyclables waiting for pickup since last week.', 'Trash bags torn by stray dogs, scattered on the street.'],
      pothole: ['Deep pothole in the middle of the road, tricycles swerve to avoid it.', 'Damaged pavement causing water to pool.', 'Pothole near the pedestrian lane, dangerous at night.', 'Road crack getting wider after the rain.'],
      fogging: ['Many mosquitoes in our street, two neighbors had dengue.', 'Requesting fogging, stagnant water nearby.', 'Lots of mosquitoes near the vacant lot.'],
      tree: ['Branches touching the power lines.', 'Overgrown tree blocking the streetlight.', 'Large branch hanging over the road, might fall.']
    };
    const make = (cat, pos, daysAgo, forceStatus) => {
      const c = CATEGORIES.find(x => x.id === cat);
      const created = new Date(t0 - daysAgo * DAY - Math.floor(rnd() * 8) * 3600000);
      const geo = Algo.geofence(pos[0], pos[1], TEMP_BOUNDARY, TEMP_AREAS);
      const resident = residents[Math.floor(rnd() * residents.length)];
      const list = descs[cat];
      const con = {
        id: uid('c'), ref: '', categoryId: cat, description: list[Math.floor(rnd() * list.length)],
        landmark: '', lat: pos[0], lng: pos[1], areaId: geo.areaId, photo: 'placeholder:' + cat,
        residentId: resident.id, status: 'Submitted', createdAt: created.toISOString(),
        duplicateCount: 0, duplicateFlag: null, duplicateOf: null
      };
      // progress the workflow based on age
      let s = forceStatus;
      if (!s) {
        const r = rnd();
        if (daysAgo > 30) s = r < .75 ? 'Closed' : r < .9 ? 'Resolved' : 'Rejected';
        else if (daysAgo > 12) s = r < .4 ? 'Closed' : r < .6 ? 'Resolved' : r < .8 ? 'In Progress' : 'Assigned';
        else if (daysAgo > 3) s = r < .25 ? 'Resolved' : r < .5 ? 'In Progress' : r < .8 ? 'Assigned' : 'Verified';
        else s = r < .6 ? 'Submitted' : 'Verified';
      }
      const order = ['Submitted', 'Verified', 'Assigned', 'In Progress', 'Resolved', 'Closed'];
      const reach = s === 'Rejected' ? 0 : order.indexOf(s);
      let t = created.getTime();
      const step = () => (t += (0.3 + rnd() * 1.5) * DAY, new Date(Math.min(t, t0 - 3600000)).toISOString());
      if (s === 'Rejected') { con.status = 'Rejected'; con.rejectedAt = step(); con.rejectedReason = 'Not within the four service categories.'; }
      if (reach >= 1) { con.verifiedAt = step(); con.verifiedBy = staff.id; }
      if (reach >= 2) {
        con.assignedAt = step(); con.assignedTo = fieldFor(cat).id; con.assignedBy = staff.id;
        con.dueAt = Algo.addWorkingDays(con.assignedAt, c.processingDays, HOLIDAYS);
      }
      if (reach >= 3) con.startedAt = step();
      if (reach >= 4) {
        con.resolvedAt = step();
        const rp = jitter(pos, 15);
        con.resolution = { photo: 'placeholder:done', lat: rp[0], lng: rp[1], note: 'Work completed.', distanceM: Math.round(Algo.haversine(pos[0], pos[1], rp[0], rp[1])) };
      }
      if (reach >= 5) { con.closedAt = step(); con.closedBy = staff.id; }
      if (reach >= 0) con.status = s;
      con.updatedAt = con.closedAt || con.resolvedAt || con.startedAt || con.assignedAt || con.verifiedAt || con.rejectedAt || con.createdAt;
      db.concerns.push(con);
      return con;
    };

    // Hotspot clusters (so the DBSCAN map has something to find)
    const hs = [
      ['garbage', [14.6902, 121.0282], 45, 7], ['garbage', [14.6826, 121.0192], 45, 5],
      ['pothole', [14.6858, 121.0246], 35, 6], ['fogging', [14.6821, 121.0266], 70, 5],
      ['tree', [14.6890, 121.0190], 40, 3]
    ];
    for (const [cat, center, spread, n] of hs) {
      for (let i = 0; i < n; i++) {
        let p; do { p = jitter(center, spread); } while (!Algo.pointInPolygon(p[0], p[1], TEMP_BOUNDARY));
        make(cat, p, 4 + Math.floor(rnd() * 160));
      }
    }
    // Scattered (noise)
    const cats = ['garbage', 'pothole', 'fogging', 'tree'];
    for (let i = 0; i < 18; i++) make(cats[i % 4], randomInside(), Math.floor(rnd() * 170));
    // A few fresh reports for today's queue
    make('garbage', randomInside(), 0, 'Submitted');
    make('tree', randomInside(), 1, 'Submitted');
    make('pothole', randomInside(), 0, 'Verified');
    // Overdue examples
    const od1 = make('pothole', jitter([14.6875, 121.0280], 30), 16, 'Assigned');
    od1.dueAt = new Date(t0 - 3 * DAY).toISOString();
    const od2 = make('garbage', jitter([14.6840, 121.0222], 30), 9, 'In Progress');
    od2.dueAt = new Date(t0 - 1 * DAY).toISOString();

    // Duplicate scenarios: an open original + a new report flagged as likely duplicate (pending staff review)
    const orig1 = make('garbage', [14.68830, 121.02160], 1, 'Verified');
    const dup1 = make('garbage', [14.68848, 121.02178], 0, 'Submitted');
    dup1.duplicateFlag = { candidateId: orig1.id, distanceM: Math.round(Algo.haversine(dup1.lat, dup1.lng, orig1.lat, orig1.lng)), state: 'pending' };
    const orig2 = make('fogging', [14.68110, 121.02090], 5, 'Assigned');
    const dup2 = make('fogging', [14.68170, 121.02150], 2, 'Submitted');
    dup2.duplicateFlag = { candidateId: orig2.id, distanceM: Math.round(Algo.haversine(dup2.lat, dup2.lng, orig2.lat, orig2.lng)), state: 'pending' };
    // A confirmed duplicate already linked
    const orig3 = make('pothole', [14.68650, 121.02520], 6, 'In Progress');
    const dup3 = make('pothole', [14.68660, 121.02530], 4, 'Rejected');
    dup3.rejectedReason = 'Confirmed duplicate of an earlier report.'; dup3.duplicateOf = orig3.id;
    dup3.duplicateFlag = { candidateId: orig3.id, distanceM: Math.round(Algo.haversine(dup3.lat, dup3.lng, orig3.lat, orig3.lng)), state: 'confirmed' };
    orig3.duplicateCount = 1;
    // Make sure Juan (main demo resident) owns a variety
    [dup1, orig3, od1].forEach(c => (c.residentId = res.id));

    // Reference numbers in chronological order + activity log
    db.concerns.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    for (const c of db.concerns) {
      c.ref = nextRef(c.createdAt);
      const L = (at, userId, action, details) => db.activity.push({ id: uid('a'), at, userId, action, entity: 'concern', entityId: c.id, ref: c.ref, details });
      L(c.createdAt, c.residentId, 'Submitted', 'Report filed');
      if (c.verifiedAt) L(c.verifiedAt, staff.id, 'Verified', 'Report verified');
      if (c.assignedAt) L(c.assignedAt, staff.id, 'Assigned', 'Assigned to ' + db.users.find(u => u.id === c.assignedTo).name);
      if (c.startedAt) L(c.startedAt, c.assignedTo, 'In Progress', 'Work started');
      if (c.resolvedAt) L(c.resolvedAt, c.assignedTo, 'Resolved', 'Resolution photo uploaded');
      if (c.closedAt) L(c.closedAt, staff.id, 'Closed', 'Resolution reviewed');
      if (c.status === 'Rejected') L(c.rejectedAt || c.updatedAt, staff.id, 'Rejected', c.rejectedReason);
    }
    db.activity.push({ id: uid('a'), at: new Date(t0 - 120 * DAY).toISOString(), userId: admin.id, action: 'Settings', entity: 'settings', details: 'Initial configuration (temporary boundary and 4 areas)' });
    db.activity.sort((a, b) => new Date(b.at) - new Date(a.at));
    db.notifications.push({ id: uid('n'), userId: res.id, at: new Date(t0 - 2 * 3600000).toISOString(), concernId: orig3.id, text: 'Your report ' + orig3.ref + ' is now In Progress.', read: false });
    save();
  }

  function load() {
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db || !db.meta || db.meta.version !== 1) seed();
  }

  /* ---------- internal ---------- */
  const me = () => db.users.find(u => u.id === localStorage.getItem(SESSION)) || null;
  const cat = id => db.settings.categories.find(c => c.id === id);
  const findC = id => { const c = db.concerns.find(x => x.id === id); if (!c) throw new Error('Concern not found'); return c; };
  function log(action, entity, entityId, details, ref) {
    const u = me();
    db.activity.unshift({ id: uid('a'), at: nowIso(), userId: u ? u.id : null, action, entity, entityId, ref, details });
  }
  function notify(userId, concern, text) {
    db.notifications.unshift({ id: uid('n'), userId, at: nowIso(), concernId: concern.id, text, read: false });
  }
  function requireRole(...roles) {
    const u = me();
    if (!u || !roles.includes(u.role)) throw new Error('You do not have permission to do this.');
    return u;
  }
  function transition(c, from, to) {
    if (!from.includes(c.status)) throw new Error(`Cannot move from ${c.status} to ${to}.`);
    c.status = to; c.updatedAt = nowIso();
  }

  /* ---------- Public API ---------- */
  const Store = {
    init() { load(); },
    reset() { localStorage.removeItem(KEY); localStorage.removeItem(SESSION); seed(); },
    placeholderUsers: () => ['admin', 'staff', 'field1', 'field2', 'official', 'resident'],

    /* session */
    async login(username, password) {
      const u = db.users.find(x => x.username.toLowerCase() === String(username).trim().toLowerCase());
      if (!u || u.password !== password) throw new Error('Incorrect username or password.');
      if (u.status === 'rejected') throw new Error('This registration was not approved. Please visit the barangay hall.');
      if (u.status === 'inactive') throw new Error('This account is deactivated.');
      localStorage.setItem(SESSION, u.id);
      log('Login', 'user', u.id, u.username + ' signed in');
      save();
      return clone(u);
    },
    async logout() { const u = me(); if (u) { log('Logout', 'user', u.id, u.username + ' signed out'); save(); } localStorage.removeItem(SESSION); },
    currentUser() { const u = me(); return u ? clone(u) : null; },

    /* settings */
    async getSettings() { return ok(db.settings); },
    settingsSync() { return db.settings; },
    async saveSettings(patch, what) {
      requireRole('admin');
      Object.assign(db.settings, clone(patch));
      log('Settings', 'settings', null, what || 'Settings updated');
      save(); return ok(db.settings);
    },
    async reassignAreas() {
      requireRole('admin');
      let changed = 0;
      for (const c of db.concerns) {
        const g = Algo.geofence(c.lat, c.lng, db.settings.boundary, db.settings.areas);
        if (g.areaId !== c.areaId) { c.areaId = g.areaId; changed++; }
      }
      log('Settings', 'settings', null, `Re-assigned areas of existing reports (${changed} changed)`);
      save(); return changed;
    },

    /* users */
    async listUsers(filter = {}) {
      return ok(db.users.filter(u => (!filter.role || u.role === filter.role) && (!filter.status || u.status === filter.status)));
    },
    userName(id) { const u = db.users.find(x => x.id === id); return u ? u.name : '—'; },
    async register(data) {
      if (db.users.some(u => u.username.toLowerCase() === data.username.toLowerCase())) throw new Error('That username is already taken.');
      const u = { id: uid('u'), role: 'resident', status: 'pending', createdAt: nowIso(), teams: [], ...data };
      db.users.push(u);
      db.activity.unshift({ id: uid('a'), at: nowIso(), userId: u.id, action: 'Registered', entity: 'user', entityId: u.id, details: `${u.name} registered (${u.verifyMethod === 'qcid' ? 'QC ID photo' : 'personal details'})` });
      save(); return ok(u);
    },
    async reviewResident(id, approve, note) {
      requireRole('staff', 'admin');
      const u = db.users.find(x => x.id === id);
      u.status = approve ? 'active' : 'rejected';
      u.reviewNote = note || '';
      log(approve ? 'Account approved' : 'Account rejected', 'user', id, u.name + (note ? ' — ' + note : ''));
      save(); return ok(u);
    },
    async saveUser(data) {
      requireRole('admin');
      if (data.id) {
        const u = db.users.find(x => x.id === data.id);
        Object.assign(u, data);
        log('User updated', 'user', u.id, `${u.name} (${u.role}, ${u.status})`);
      } else {
        if (db.users.some(u => u.username.toLowerCase() === data.username.toLowerCase())) throw new Error('That username is already taken.');
        const u = { id: uid('u'), status: 'active', createdAt: nowIso(), teams: [], ...data };
        db.users.push(u);
        log('User created', 'user', u.id, `${u.name} (${u.role})`);
      }
      save(); return true;
    },

    /* concerns */
    async listConcerns() { return ok(db.concerns); },
    async getConcern(id) { return ok(findC(id)); },
    category: id => clone(cat(id)),

    /** Algorithm 1 + 2 at submission time */
    async submitConcern(data) {
      const u = requireRole('resident');
      if (u.status !== 'active') throw new Error('Your account is still waiting for verification.');
      const g = Algo.geofence(data.lat, data.lng, db.settings.boundary, db.settings.areas);
      if (!g.inside) throw new Error('The pin is outside Barangay Talipapa. Please move it inside the boundary.');
      const c = {
        id: uid('c'), ref: nextRef(), categoryId: data.categoryId, description: data.description.trim(),
        landmark: (data.landmark || '').trim(), lat: data.lat, lng: data.lng, areaId: g.areaId, photo: data.photo,
        residentId: u.id, status: 'Submitted', createdAt: nowIso(), updatedAt: nowIso(),
        duplicateCount: 0, duplicateFlag: null, duplicateOf: null, locationSource: data.locationSource || 'pin'
      };
      const dup = Algo.findLikelyDuplicate(c, db.concerns, cat(c.categoryId));
      if (dup) c.duplicateFlag = { candidateId: dup.id, distanceM: Math.round(dup.distance), state: 'pending' };
      db.concerns.push(c);
      log('Submitted', 'concern', c.id, 'Report filed' + (dup ? ` · flagged as likely duplicate of ${findC(dup.id).ref} (${Math.round(dup.distance)} m)` : ''), c.ref);
      save(); return ok(c);
    },
    async verify(id) {
      requireRole('staff');
      const c = findC(id);
      if (c.duplicateFlag && c.duplicateFlag.state === 'pending') throw new Error('Review the duplicate flag first.');
      transition(c, ['Submitted'], 'Verified');
      c.verifiedAt = nowIso(); c.verifiedBy = me().id;
      log('Verified', 'concern', id, 'Report verified', c.ref);
      notify(c.residentId, c, `Your report ${c.ref} was verified by the barangay.`);
      save(); return ok(c);
    },
    async reject(id, reason) {
      requireRole('staff');
      const c = findC(id);
      transition(c, ['Submitted', 'Verified'], 'Rejected');
      c.rejectedAt = nowIso(); c.rejectedReason = reason;
      log('Rejected', 'concern', id, reason, c.ref);
      notify(c.residentId, c, `Your report ${c.ref} was not accepted: ${reason}`);
      save(); return ok(c);
    },
    async confirmDuplicate(id) {
      requireRole('staff');
      const c = findC(id);
      const o = findC(c.duplicateFlag.candidateId);
      c.duplicateFlag.state = 'confirmed'; c.duplicateOf = o.id;
      transition(c, ['Submitted'], 'Rejected');
      c.rejectedAt = nowIso(); c.rejectedReason = 'Confirmed duplicate of ' + o.ref;
      o.duplicateCount = (o.duplicateCount || 0) + 1; o.updatedAt = nowIso();
      log('Duplicate confirmed', 'concern', id, `Linked to ${o.ref}; ${o.ref} now has ${o.duplicateCount + 1} reports`, c.ref);
      notify(c.residentId, c, `Your report ${c.ref} was linked to ${o.ref}, which is already ${o.status}. You can follow its status.`);
      save(); return ok(c);
    },
    async dismissDuplicate(id) {
      requireRole('staff');
      const c = findC(id);
      c.duplicateFlag.state = 'dismissed';
      log('Duplicate dismissed', 'concern', id, 'Staff marked as a separate concern', c.ref);
      save(); return ok(c);
    },
    async assign(id, personnelId) {
      requireRole('staff');
      const c = findC(id);
      transition(c, ['Verified'], 'Assigned');
      c.assignedTo = personnelId; c.assignedAt = nowIso(); c.assignedBy = me().id;
      c.dueAt = Algo.addWorkingDays(c.assignedAt, cat(c.categoryId).processingDays, db.settings.holidays);
      const p = db.users.find(u => u.id === personnelId);
      log('Assigned', 'concern', id, `Assigned to ${p.name}, due ${new Date(c.dueAt).toLocaleDateString('en-PH')}`, c.ref);
      notify(c.residentId, c, `Your report ${c.ref} was assigned to barangay personnel.`);
      notify(personnelId, c, `New task ${c.ref} assigned to you.`);
      save(); return ok(c);
    },
    async startWork(id) {
      const u = requireRole('field');
      const c = findC(id);
      if (c.assignedTo !== u.id) throw new Error('This task is not assigned to you.');
      transition(c, ['Assigned'], 'In Progress');
      c.startedAt = nowIso();
      log('In Progress', 'concern', id, 'Work started', c.ref);
      notify(c.residentId, c, `Work on your report ${c.ref} has started.`);
      save(); return ok(c);
    },
    async resolve(id, r) {
      const u = requireRole('field');
      const c = findC(id);
      if (c.assignedTo !== u.id) throw new Error('This task is not assigned to you.');
      if (!r.photo) throw new Error('A resolution photo is required.');
      if (r.lat == null) throw new Error('The photo location is required.');
      transition(c, ['In Progress'], 'Resolved');
      c.resolvedAt = nowIso();
      c.resolution = { photo: r.photo, lat: r.lat, lng: r.lng, note: r.note || '', distanceM: Math.round(Algo.haversine(c.lat, c.lng, r.lat, r.lng)) };
      log('Resolved', 'concern', id, `Resolution photo uploaded ${c.resolution.distanceM} m from the report`, c.ref);
      notify(c.residentId, c, `Your report ${c.ref} has been resolved.`);
      save(); return ok(c);
    },
    async close(id) {
      requireRole('staff');
      const c = findC(id);
      transition(c, ['Resolved'], 'Closed');
      c.closedAt = nowIso(); c.closedBy = me().id;
      log('Closed', 'concern', id, 'Resolution reviewed and closed', c.ref);
      save(); return ok(c);
    },
    async returnToField(id, note) {
      requireRole('staff');
      const c = findC(id);
      transition(c, ['Resolved'], 'In Progress');
      c.returnNote = note;
      log('Returned', 'concern', id, 'Returned to field personnel: ' + note, c.ref);
      notify(c.assignedTo, c, `${c.ref} was returned: ${note}`);
      save(); return ok(c);
    },

    /* activity + notifications */
    async listActivity() { return ok(db.activity); },
    async myNotifications() { const u = me(); return ok(u ? db.notifications.filter(n => n.userId === u.id) : []); },
    async markNotificationsRead() { const u = me(); db.notifications.forEach(n => { if (n.userId === u.id) n.read = true; }); save(); }
  };

  global.Store = Store;
})(window);
