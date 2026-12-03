/* Administrator module: users & roles, system settings, boundary & area editor */
(function () {
  'use strict';
  const { esc, $, $$, route, toast, modal, confirmBox, onLeave, fmtDate, areaName } = UI;
  const ROLES = [['resident', 'Resident'], ['staff', 'Barangay Staff'], ['field', 'Field Personnel'], ['official', 'Barangay Official'], ['admin', 'Administrator']];
  const roleLabel = r => (ROLES.find(x => x[0] === r) || [, r])[1];

  /* ---------- Users & roles ---------- */
  route('/a/users', {
    roles: ['admin'], title: 'Users & Roles',
    async render(el) {
      const s = await Store.getSettings();
      const users = await Store.listUsers();
      el.innerHTML = `<main><div class="page-head"><div><h1>Users &amp; roles</h1><p>Each person gets only the functions of their role.</p></div>
        <button class="btn btn-gold" id="add">${Icon.plus} Add user</button></div>
        <div class="card flush"><div class="card-head"><div class="row" style="flex:1">
          <input type="search" id="q" placeholder="Search name or username…" style="max-width:260px">
          <select id="fr" style="max-width:190px"><option value="">All roles</option>${ROLES.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
          <select id="fs" style="max-width:160px"><option value="">All statuses</option><option value="active">Active</option><option value="pending">Pending</option><option value="inactive">Inactive</option><option value="rejected">Rejected</option></select></div></div>
        <div class="table-wrap"><table><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Team / position</th><th>Status</th><th>Created</th><th></th></tr></thead><tbody id="tb"></tbody></table></div></div>
        <div class="card" style="margin-top:1rem"><h3>What each role can do</h3><div class="table-wrap"><table><thead><tr><th>Role</th><th>Functions</th></tr></thead><tbody>
          <tr><td><b>Resident</b></td><td>Register, report concerns with photo &amp; pin, track own reports, view hotlines</td></tr>
          <tr><td><b>Barangay Staff</b></td><td>Verify/reject reports, review duplicate flags, assign with due dates, close resolutions, approve resident accounts</td></tr>
          <tr><td><b>Field Personnel</b></td><td>See own assigned tasks on a map, start work, resolve with geotagged photo</td></tr>
          <tr><td><b>Barangay Official</b></td><td>Dashboard, hotspot map, reports (print/CSV), activity history</td></tr>
          <tr><td><b>Administrator</b></td><td>Users &amp; roles, categories &amp; thresholds, holidays, hotlines, boundary &amp; areas, activity history</td></tr>
        </tbody></table></div></div></main>`;
      const statusPill = st => `<span class="pill ${st === 'active' ? 'st-Resolved' : st === 'pending' ? 'st-InProgress' : 'st-Rejected'}">${st}</span>`;
      const fill = () => {
        const q = $('#q').value.toLowerCase(), fr = $('#fr').value, fs = $('#fs').value;
        $('#tb').innerHTML = users.filter(u => (!fr || u.role === fr) && (!fs || u.status === fs) && (!q || (u.name + u.username).toLowerCase().includes(q)))
          .map(u => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td>${roleLabel(u.role)}</td>
            <td>${u.role === 'field' ? (u.teams || []).map(t => UI.catBadge(t)).join(' ') : esc(u.position || (u.role === 'resident' ? areaName(u.areaId) : ''))}</td>
            <td>${statusPill(u.status)}</td><td>${fmtDate(u.createdAt)}</td><td><button class="btn btn-sm btn-ghost" data-edit="${u.id}">${Icon.edit} Edit</button></td></tr>`).join('');
        $$('[data-edit]').forEach(b => b.onclick = () => edit(users.find(u => u.id === b.dataset.edit)));
      };
      const edit = async u => {
        const isNew = !u; u = u || { role: 'staff', status: 'active', teams: [] };
        const ok = await modal({
          title: isNew ? 'Add user' : 'Edit ' + u.name,
          body: `<label class="field"><span>Full name</span><input id="un" type="text" value="${esc(u.name || '')}"></label>
            <div class="grid grid-2"><label class="field"><span>Username</span><input id="uu" type="text" value="${esc(u.username || '')}" ${isNew ? '' : 'disabled'}></label>
            <label class="field"><span>${isNew ? 'Password' : 'New password'}</span><input id="up" type="password" placeholder="${isNew ? 'min. 8 characters' : 'leave blank to keep'}"></label></div>
            <div class="grid grid-2"><label class="field"><span>Role</span><select id="ur">${ROLES.map(([k, l]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label class="field"><span>Status</span><select id="us">${['active', 'pending', 'inactive', 'rejected'].map(x => `<option ${u.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
            <label class="field"><span>Position <small class="muted">(optional)</small></span><input id="upos" type="text" value="${esc(u.position || '')}"></label>
            <div id="teamBox" class="${u.role === 'field' ? '' : 'hidden'}"><span class="label">Handles categories</span>${s.categories.map(c => `<label class="check"><input type="checkbox" data-team="${c.id}" ${(u.teams || []).includes(c.id) ? 'checked' : ''}><span>${esc(c.name)}</span></label>`).join('')}</div>`,
          onOpen: b => { $('#ur', b).onchange = e => $('#teamBox', b).classList.toggle('hidden', e.target.value !== 'field'); },
          actions: [{ label: 'Cancel', cls: 'btn-ghost', value: false }, { label: 'Save', cls: 'btn', onClick: async b => {
            const d = { name: $('#un', b).value.trim(), role: $('#ur', b).value, status: $('#us', b).value, position: $('#upos', b).value.trim(), teams: $$('[data-team]', b).filter(x => x.checked).map(x => x.dataset.team) };
            const pw = $('#up', b).value;
            if (d.name.length < 3) { toast('Enter a name.', 'err'); return false; }
            if (isNew) {
              d.username = $('#uu', b).value.trim();
              if (!/^[a-zA-Z0-9_.]{4,20}$/.test(d.username)) { toast('Username: 4–20 letters/numbers.', 'err'); return false; }
              if (pw.length < 8) { toast('Password must be at least 8 characters.', 'err'); return false; }
            }
            if (pw) { if (pw.length < 8) { toast('Password must be at least 8 characters.', 'err'); return false; } d.password = pw; }
            if (d.role === 'field' && !d.teams.length) { toast('Pick at least one category for field personnel.', 'err'); return false; }
            if (!isNew) d.id = u.id;
            try { await Store.saveUser(d); return true; } catch (e) { toast(e.message, 'err'); return false; }
          } }]
        });
        if (ok) { toast('User saved.', 'ok'); UI.router(); }
      };
      ['q', 'fr', 'fs'].forEach(id => $('#' + id).oninput = fill);
      $('#add').onclick = () => edit(null);
      fill();
    }
  });

  /* ---------- Settings ---------- */
  route('/a/settings', {
    roles: ['admin'], title: 'Settings',
    async render(el) {
      const s = await Store.getSettings();
      el.innerHTML = `<main><div class="page-head"><div><h1>System settings</h1><p>Changes are recorded in the activity history.</p></div></div>
      <div class="stack">
        <div class="card flush"><div class="card-head"><h3>Concern categories</h3><button class="btn btn-sm" id="saveCats">Save categories</button></div>
          <div class="table-wrap"><table><thead><tr><th>Category</th><th>Active</th><th title="1 = low, 5 = high">Severity (1–5)</th><th>Processing time (working days)</th><th>Duplicate radius (m)</th><th>Duplicate window (days)</th></tr></thead><tbody>
          ${s.categories.map(c => `<tr data-cat="${c.id}"><td>${UI.catBadge(c.id)}<br><input type="text" data-k="name" value="${esc(c.name)}" style="margin-top:.3rem;min-width:200px"></td>
            <td><input type="checkbox" data-k="active" ${c.active ? 'checked' : ''} style="width:20px;height:20px"></td>
            <td><input type="number" data-k="severity" min="1" max="5" value="${c.severity}" style="width:80px"></td>
            <td><input type="number" data-k="processingDays" min="1" max="60" value="${c.processingDays}" style="width:90px"></td>
            <td><input type="number" data-k="dupRadiusM" min="5" max="1000" value="${c.dupRadiusM}" style="width:90px"></td>
            <td><input type="number" data-k="dupWindowDays" min="1" max="90" value="${c.dupWindowDays}" style="width:90px"></td></tr>`).join('')}</tbody></table></div>
          <p class="muted" style="font-size:.8rem;padding:0 1.1rem 1rem;margin:0">A new report is flagged as a likely duplicate when an open report of the same category lies within the radius and was filed within the window.</p></div>

        <div class="grid grid-2">
          <div class="card"><h3>Priority score weights</h3><p class="muted" style="font-size:.85rem">score = severity × w₁ + linked duplicates × w₂ + days open × w₃</p>
            <div class="grid grid-3" style="grid-template-columns:repeat(3,1fr)">
              <label class="field"><span>w₁ severity</span><input type="number" id="w1" min="0" max="100" step="0.5" value="${s.weights.severity}"></label>
              <label class="field"><span>w₂ duplicates</span><input type="number" id="w2" min="0" max="100" step="0.5" value="${s.weights.duplicates}"></label>
              <label class="field"><span>w₃ days open</span><input type="number" id="w3" min="0" max="100" step="0.5" value="${s.weights.age}"></label></div>
            <h3 style="margin-top:.5rem">Hotspot clustering (DBSCAN)</h3>
            <div class="grid grid-2"><label class="field"><span>Radius ε (metres)</span><input type="number" id="eps" min="10" max="1000" value="${s.dbscan.epsM}"></label>
              <label class="field"><span>Minimum reports (minPts)</span><input type="number" id="mp" min="2" max="50" value="${s.dbscan.minPts}"></label></div>
            <label class="field"><span>Expected max. distance of resolution photo from pin (m)</span><input type="number" id="rmax" min="10" max="1000" value="${s.resolutionMaxDistanceM}"></label>
            <button class="btn btn-sm" id="saveAlg">Save</button></div>

          <div class="card"><h3>Holidays (skipped in due dates)</h3>
            <div class="row" style="margin-bottom:.6rem"><input type="date" id="hd" style="max-width:170px"><input type="text" id="hn" placeholder="Holiday name" style="flex:1;min-width:140px"><button class="btn btn-sm" id="hadd">${Icon.plus} Add</button></div>
            <div style="max-height:300px;overflow:auto"><table><tbody id="hl"></tbody></table></div>
            <p class="muted" style="font-size:.78rem;margin-top:.5rem">Verify against the yearly Presidential Proclamation. Add Eid'l Fitr / Eid'l Adha and special holidays when announced.</p></div>
        </div>

        <div class="card flush"><div class="card-head"><h3>Emergency hotlines</h3><div class="row"><button class="btn btn-sm btn-outline" id="hlAdd">${Icon.plus} Add</button><button class="btn btn-sm" id="saveHl">Save hotlines</button></div></div>
          <div class="table-wrap"><table><thead><tr><th>Name</th><th>Number</th><th>Alternate</th><th>Description</th><th>Pinned</th><th></th></tr></thead><tbody id="hot"></tbody></table></div></div>
      </div></main>`;

      // categories
      $('#saveCats').onclick = async () => {
        const cats = s.categories.map(c => {
          const tr = $(`tr[data-cat="${c.id}"]`); const v = k => $(`[data-k="${k}"]`, tr);
          return { ...c, name: v('name').value.trim(), active: v('active').checked, severity: +v('severity').value, processingDays: +v('processingDays').value, dupRadiusM: +v('dupRadiusM').value, dupWindowDays: +v('dupWindowDays').value };
        });
        const bad = cats.find(c => !c.name || c.severity < 1 || c.severity > 5 || c.processingDays < 1 || c.processingDays > 60 || c.dupRadiusM < 5 || c.dupRadiusM > 1000 || c.dupWindowDays < 1 || c.dupWindowDays > 90);
        if (bad) return toast(`Check the values for "${bad.short}": a number is out of range.`, 'err');
        await Store.saveSettings({ categories: cats }, 'Updated categories (severity, processing time, duplicate thresholds)');
        toast('Categories saved.', 'ok');
      };
      $('#saveAlg').onclick = async () => {
        const w = { severity: +$('#w1').value, duplicates: +$('#w2').value, age: +$('#w3').value };
        const d = { epsM: +$('#eps').value, minPts: +$('#mp').value };
        if (Object.values(w).some(x => x < 0 || x > 100) || d.epsM < 10 || d.epsM > 1000 || d.minPts < 2 || d.minPts > 50) return toast('A value is out of range.', 'err');
        await Store.saveSettings({ weights: w, dbscan: d, resolutionMaxDistanceM: +$('#rmax').value }, `Priority weights ${w.severity}/${w.duplicates}/${w.age}; DBSCAN ε=${d.epsM} m, minPts=${d.minPts}`);
        toast('Saved.', 'ok');
      };
      // holidays
      let hol = s.holidays.slice();
      const drawHol = () => {
        hol.sort((a, b) => a.date.localeCompare(b.date));
        $('#hl').innerHTML = hol.map((h, i) => `<tr><td style="white-space:nowrap">${fmtDate(h.date + 'T00:00:00')}</td><td>${esc(h.name)}</td><td><button class="icon-btn" style="color:var(--red)" data-hdel="${i}" aria-label="Remove">${Icon.x}</button></td></tr>`).join('');
        $$('[data-hdel]').forEach(b => b.onclick = async () => { const h = hol.splice(+b.dataset.hdel, 1)[0]; await Store.saveSettings({ holidays: hol }, 'Removed holiday ' + h.date); drawHol(); });
      };
      $('#hadd').onclick = async () => {
        const date = $('#hd').value, name = $('#hn').value.trim();
        if (!date || !name) return toast('Enter a date and a name.', 'err');
        if (hol.some(h => h.date === date)) return toast('That date is already listed.', 'err');
        hol.push({ date, name }); await Store.saveSettings({ holidays: hol }, `Added holiday ${date} (${name})`);
        $('#hd').value = ''; $('#hn').value = ''; drawHol(); toast('Holiday added.', 'ok');
      };
      drawHol();
      // hotlines
      let hl = s.hotlines.map(h => ({ ...h }));
      const drawHl = () => {
        $('#hot').innerHTML = hl.map((h, i) => `<tr data-i="${i}"><td><input type="text" data-k="name" value="${esc(h.name)}"></td><td><input type="text" data-k="number" value="${esc(h.placeholder ? '' : h.number)}" placeholder="${h.placeholder ? 'e.g. (02) 8xxx-xxxx' : ''}"></td>
          <td><input type="text" data-k="alt" value="${esc(h.alt || '')}"></td><td><input type="text" data-k="desc" value="${esc(h.desc || '')}"></td>
          <td><input type="checkbox" data-k="primary" ${h.primary ? 'checked' : ''} title="Highlighted in red"></td><td><button class="icon-btn" style="color:var(--red)" data-del="${i}" aria-label="Remove">${Icon.x}</button></td></tr>`).join('');
        $$('[data-del]').forEach(b => b.onclick = () => { collect(); hl.splice(+b.dataset.del, 1); drawHl(); });
      };
      const collect = () => $$('#hot tr').forEach(tr => {
        const h = hl[+tr.dataset.i]; const v = k => $(`[data-k="${k}"]`, tr);
        h.name = v('name').value.trim(); h.alt = v('alt').value.trim(); h.desc = v('desc').value.trim(); h.primary = v('primary').checked;
        const num = v('number').value.trim(); h.placeholder = !num; h.number = num || 'To be provided';
      });
      $('#hlAdd').onclick = () => { collect(); hl.push({ id: 'h' + Date.now(), name: '', number: '', placeholder: true }); drawHl(); };
      $('#saveHl').onclick = async () => {
        collect();
        if (hl.some(h => !h.name)) return toast('Every hotline needs a name.', 'err');
        await Store.saveSettings({ hotlines: hl }, 'Updated emergency hotlines');
        toast('Hotlines saved.', 'ok'); UI.router();
      };
      drawHl();
    }
  });

  /* ---------- Boundary & area editor ---------- */
  const AREA_COLORS = ['#C9940A', '#A4161A', '#2E7D32', '#8B3FD9', '#0891B2', '#E8860C', '#475569', '#BE185D'];

  function parseGeo(text, filename) {
    // returns [{name, polygon:[[lat,lng],...]}]
    const out = [];
    const ring = coords => { const r = coords.map(([lng, lat]) => [lat, lng]); if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop(); return r; };
    if (/^\s*</.test(text) || /\.kml$/i.test(filename || '')) {
      const doc = new DOMParser().parseFromString(text, 'text/xml');
      $$('Placemark', doc).forEach((pm, i) => {
        const nm = pm.querySelector('name'); const co = pm.querySelector('Polygon outerBoundaryIs coordinates, Polygon coordinates, LineString coordinates');
        if (!co) return;
        const pts = co.textContent.trim().split(/\s+/).map(t => t.split(',').map(Number)).filter(a => a.length >= 2 && !isNaN(a[0]));
        if (pts.length >= 3) out.push({ name: nm ? nm.textContent.trim() : 'Polygon ' + (i + 1), polygon: ring(pts) });
      });
      return out;
    }
    const g = JSON.parse(text);
    const feats = g.type === 'FeatureCollection' ? g.features : g.type === 'Feature' ? [g] : [{ type: 'Feature', properties: {}, geometry: g }];
    feats.forEach((f, i) => {
      const p = f.properties || {}, geom = f.geometry || {};
      const name = p.name || p.NAME || p.Name || p.area || p.purok || 'Polygon ' + (i + 1);
      if (geom.type === 'Polygon') out.push({ name, polygon: ring(geom.coordinates[0]) });
      else if (geom.type === 'MultiPolygon') geom.coordinates.forEach((pc, j) => out.push({ name: geom.coordinates.length > 1 ? `${name} (${j + 1})` : name, polygon: ring(pc[0]) }));
    });
    return out;
  }

  route('/a/map', {
    roles: ['admin'], title: 'Boundary & Areas',
    async render(el) {
      const s = await Store.getSettings();
      const work = { boundary: s.boundary.map(p => p.slice()), areas: s.areas.map(a => ({ ...a, polygon: a.polygon.map(p => p.slice()) })), temp: s.boundaryIsTemporary };
      let sel = 'boundary'; // 'boundary' or area id
      let history = [];
      let dirty = false;

      el.innerHTML = `<main><div class="page-head"><div><h1>Boundary &amp; areas</h1><p>The barangay boundary and its areas are used to accept or refuse pins and to assign each report to an area.</p></div>
        <div class="row"><button class="btn btn-outline" id="imp">${Icon.upload} Import GeoJSON / KML</button><button class="btn btn-outline" id="exp">${Icon.download} Export GeoJSON</button><button class="btn btn-gold" id="save">${Icon.check} Save changes</button></div></div>
        ${work.temp ? `<div class="alert alert-warn" style="margin-bottom:1rem">${Icon.alert}<div><b>Temporary boundary and areas.</b> These were drawn approximately for the prototype. When the official map arrives, trace it here or import it (GeoJSON, or KML exported from Google My Maps), then untick “temporary”.</div></div>` : ''}
        <div class="split" style="grid-template-columns:minmax(0,1.6fr) minmax(280px,1fr)">
          <div><div class="row" style="margin-bottom:.5rem"><div class="chip-toggle"><button data-base="osm" class="active">Streets</button><button data-base="sat">Satellite</button></div>
            <span class="muted" style="font-size:.82rem">Click the map to add a point · drag points to move · drag a small mid-point to insert · right-click a point to delete</span></div>
            <div id="map" class="map tall"></div></div>
          <div class="stack">
            <div class="card"><h3>Editing</h3><div id="layers" class="list"></div>
              <button class="btn btn-outline btn-sm" id="addArea" style="margin-top:.75rem">${Icon.plus} Add area</button></div>
            <div class="card"><h3>Tools</h3><div class="row">
              <button class="btn btn-sm btn-outline" id="undo">${Icon.undo} Undo</button>
              <button class="btn btn-sm btn-outline" id="redraw">${Icon.edit} Redraw from scratch</button>
              <button class="btn btn-sm btn-outline" id="splitBtn" title="Split the boundary into equal temporary areas">Auto-split into areas</button></div>
              <label class="check" style="margin-top:.8rem"><input type="checkbox" id="temp" ${work.temp ? 'checked' : ''}><span>Boundary is temporary (shown dashed)</span></label>
              <div id="warn" style="margin-top:.75rem"></div></div>
            <div class="card"><h3>Existing reports</h3><p class="muted" style="font-size:.85rem">After changing areas, update the area of reports already filed.</p><button class="btn btn-sm" id="reassign">${Icon.refresh} Re-assign areas of existing reports</button></div>
          </div></div></main>`;

      const ctx = UI.baseMap($('#map'), { fill: false });
      const map = ctx.map;
      map.removeLayer(ctx.boundary);
      onLeave(() => map.remove());
      const osm = Object.values(map._layers).find(l => l instanceof L.TileLayer);
      const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery &copy; Esri' });
      $$('[data-base]').forEach(b => b.onclick = () => {
        $$('[data-base]').forEach(x => x.classList.toggle('active', x === b));
        if (b.dataset.base === 'sat') { map.removeLayer(osm); sat.addTo(map); } else { map.removeLayer(sat); osm.addTo(map); }
      });
      const shapes = L.layerGroup().addTo(map);
      const handles = L.layerGroup().addTo(map);
      const cur = () => sel === 'boundary' ? work.boundary : work.areas.find(a => a.id === sel).polygon;
      const setCur = pts => { if (sel === 'boundary') work.boundary = pts; else work.areas.find(a => a.id === sel).polygon = pts; };
      const snapshot = () => { history.push(JSON.stringify(work)); if (history.length > 50) history.shift(); dirty = true; };
      const colorOf = a => AREA_COLORS[work.areas.indexOf(a) % AREA_COLORS.length];

      function drawShapes() {
        shapes.clearLayers();
        if (work.boundary.length >= 2) L.polygon(work.boundary, { color: '#1B3FA0', weight: sel === 'boundary' ? 4 : 3, fillOpacity: sel === 'boundary' ? .08 : .02, dashArray: work.temp ? '8 6' : null, interactive: false }).addTo(shapes);
        work.areas.forEach(a => {
          if (a.polygon.length < 2) return;
          const on = sel === a.id;
          L.polygon(a.polygon, { color: colorOf(a), weight: on ? 3 : 1.5, fillOpacity: on ? .25 : .08, dashArray: on ? null : '4 4', interactive: false })
            .bindTooltip(a.name, { permanent: true, direction: 'center', className: 'area-label' }).addTo(shapes);
        });
      }
      function drawHandles() {
        handles.clearLayers();
        const pts = cur();
        pts.forEach((p, i) => {
          const mk = L.marker(p, { draggable: true, icon: L.divIcon({ className: '', html: `<div class="vertex-handle ${i === 0 ? 'first' : ''}"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] }), zIndexOffset: 1000 }).addTo(handles);
          mk.on('dragstart', snapshot);
          mk.on('drag', e => { pts[i] = [e.latlng.lat, e.latlng.lng]; drawShapes(); });
          mk.on('dragend', () => { drawHandles(); validate(); });
          mk.on('contextmenu', () => { if (pts.length <= 3) return toast('A polygon needs at least 3 points.', 'err'); snapshot(); pts.splice(i, 1); refresh(); });
        });
        if (pts.length >= 3) pts.forEach((p, i) => {
          const q = pts[(i + 1) % pts.length];
          const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          const mk = L.marker(mid, { draggable: true, opacity: .6, icon: L.divIcon({ className: '', html: '<div class="vertex-handle" style="width:10px;height:10px;border-width:2px"></div>', iconSize: [10, 10], iconAnchor: [5, 5] }) }).addTo(handles);
          mk.on('dragstart', () => { snapshot(); pts.splice(i + 1, 0, mid); });
          mk.on('drag', e => { pts[i + 1] = [e.latlng.lat, e.latlng.lng]; drawShapes(); });
          mk.on('dragend', () => { drawHandles(); validate(); });
        });
      }
      function drawLayers() {
        $('#layers').innerHTML = `<button class="item" data-sel="boundary" style="cursor:pointer;font:inherit;text-align:left;${sel === 'boundary' ? 'border-color:var(--blue);background:var(--blue-50)' : ''}">
            <span style="width:14px;height:14px;border:3px solid #1B3FA0;border-radius:3px"></span><div class="body"><div class="title">Barangay boundary</div><div class="meta">${work.boundary.length} points</div></div></button>` +
          work.areas.map(a => `<div class="item" data-sel="${a.id}" style="cursor:pointer;${sel === a.id ? 'border-color:var(--blue);background:var(--blue-50)' : ''}">
            <span style="width:14px;height:14px;background:${colorOf(a)};border-radius:3px;flex:none"></span>
            <div class="body"><input type="text" value="${esc(a.name)}" data-name="${a.id}" style="min-height:32px;padding:.2rem .4rem"><div class="meta">${a.polygon.length} points</div></div>
            <button class="icon-btn" style="color:var(--red)" data-delarea="${a.id}" aria-label="Delete area">${Icon.x}</button></div>`).join('');
        $$('[data-sel]').forEach(b => b.onclick = e => { if (e.target.closest('input,[data-delarea]')) return; select(b.dataset.sel); });
        $$('[data-name]').forEach(i => i.oninput = () => { work.areas.find(a => a.id === i.dataset.name).name = i.value; dirty = true; drawShapes(); });
        $$('[data-delarea]').forEach(b => b.onclick = async () => {
          const a = work.areas.find(x => x.id === b.dataset.delarea);
          if (!(await confirmBox('Delete area?', `Delete <b>${esc(a.name)}</b>? Reports in it will have no area until you re-assign.`, 'Delete', 'btn-red'))) return;
          snapshot(); work.areas = work.areas.filter(x => x !== a); if (sel === a.id) sel = 'boundary'; refresh();
        });
      }
      function validate() {
        const w = [];
        if (work.boundary.length < 3) w.push('The barangay boundary needs at least 3 points.');
        work.areas.forEach(a => {
          if (a.polygon.length < 3) w.push(`${a.name} needs at least 3 points.`);
          const outside = a.polygon.filter(p => !Algo.pointInPolygon(p[0], p[1], work.boundary) && !work.boundary.some(b => Algo.haversine(b[0], b[1], p[0], p[1]) < 3)).length;
          if (outside) w.push(`${a.name}: ${outside} point(s) lie outside the barangay boundary.`);
        });
        $('#warn').innerHTML = w.length ? `<div class="alert alert-warn">${Icon.alert}<div>${w.map(esc).join('<br>')}</div></div>` : `<div class="alert alert-ok">${Icon.checkCircle}<div>Shapes look valid.</div></div>`;
        return w;
      }
      const refresh = () => { drawShapes(); drawHandles(); drawLayers(); validate(); };
      const select = id => { sel = id; refresh(); };

      map.on('click', e => { snapshot(); cur().push([e.latlng.lat, e.latlng.lng]); refresh(); });
      $('#undo').onclick = () => { if (!history.length) return toast('Nothing to undo.'); Object.assign(work, JSON.parse(history.pop())); if (sel !== 'boundary' && !work.areas.some(a => a.id === sel)) sel = 'boundary'; refresh(); };
      $('#redraw').onclick = async () => { if (await confirmBox('Redraw?', `Clear all points of <b>${sel === 'boundary' ? 'the barangay boundary' : esc(work.areas.find(a => a.id === sel).name)}</b> and start clicking new ones?`, 'Clear points', 'btn-red')) { snapshot(); setCur([]); refresh(); toast('Click on the map to place points in order around the shape.'); } };
      $('#addArea').onclick = () => { snapshot(); const a = { id: 'area-' + Date.now().toString(36), name: 'Area ' + (work.areas.length + 1), polygon: [] }; work.areas.push(a); select(a.id); toast('Click on the map to draw ' + a.name + '.'); };
      $('#temp').onchange = e => { work.temp = e.target.checked; dirty = true; drawShapes(); };
      $('#splitBtn').onclick = async () => {
        const n = await modal({ title: 'Auto-split into temporary areas', body: `<p class="muted">Replaces all areas with equal vertical strips of the boundary. Useful as a placeholder only.</p><label class="field"><span>Number of areas</span><input type="number" id="ns" min="2" max="12" value="4"></label>`,
          actions: [{ label: 'Cancel', cls: 'btn-ghost', value: null }, { label: 'Split', cls: 'btn', onClick: b => +$('#ns', b).value }] });
        if (!n || n < 2) return;
        snapshot();
        work.areas = splitStrips(work.boundary, n).map((poly, i) => ({ id: 'area-' + (i + 1) + '-' + Date.now().toString(36), name: 'Area ' + (i + 1), polygon: poly }));
        sel = 'boundary'; refresh();
      };
      $('#imp').onclick = async () => {
        let parsed = [];
        const r = await modal({
          title: 'Import boundary or areas',
          body: `<p class="muted" style="font-size:.88rem">Accepts <b>GeoJSON</b> (Polygon / MultiPolygon / FeatureCollection) or <b>KML</b> (e.g. exported from Google My Maps: ⋮ › Export to KML).</p>
            <label class="photo-drop" style="padding:.9rem"><input type="file" id="gf" accept=".geojson,.json,.kml,application/json,application/vnd.google-earth.kml+xml">${Icon.upload}<div><b>Choose file</b></div></label>
            <p style="text-align:center;margin:.5rem 0" class="muted">or paste</p><textarea id="gt" placeholder='{"type":"FeatureCollection", ...}' style="font-family:monospace;font-size:.8rem"></textarea>
            <div id="gres" style="margin-top:.6rem"></div>
            <span class="label" style="margin-top:.6rem">Import as</span>
            <label class="check"><input type="radio" name="gtarget" value="boundary" checked><span>Barangay boundary (uses the largest polygon)</span></label>
            <label class="check"><input type="radio" name="gtarget" value="areas"><span>Areas (one area per polygon; replaces current areas)</span></label>`,
          onOpen: b => {
            const parse = (txt, fn) => {
              try { parsed = parseGeo(txt, fn); $('#gres', b).innerHTML = parsed.length ? `<div class="alert alert-ok">${Icon.checkCircle}<div>Found ${parsed.length} polygon(s): ${parsed.slice(0, 6).map(p => esc(p.name)).join(', ')}${parsed.length > 6 ? '…' : ''}</div></div>` : `<div class="alert alert-danger">${Icon.alert}<div>No polygons found.</div></div>`; }
              catch (e) { parsed = []; $('#gres', b).innerHTML = `<div class="alert alert-danger">${Icon.alert}<div>Could not read this file: ${esc(e.message)}</div></div>`; }
            };
            $('#gf', b).onchange = e => { const f = e.target.files[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => parse(fr.result, f.name); fr.readAsText(f); };
            $('#gt', b).oninput = e => e.target.value.trim() && parse(e.target.value);
          },
          actions: [{ label: 'Cancel', cls: 'btn-ghost', value: null }, { label: 'Import', cls: 'btn', onClick: b => { if (!parsed.length) { toast('Nothing to import yet.', 'err'); return false; } return $('input[name=gtarget]:checked', b).value; } }]
        });
        if (!r) return;
        snapshot();
        if (r === 'boundary') {
          const area = poly => Math.abs(poly.reduce((s2, p, i) => { const q = poly[(i + 1) % poly.length]; return s2 + p[1] * q[0] - q[1] * p[0]; }, 0));
          work.boundary = parsed.slice().sort((a, b) => area(b.polygon) - area(a.polygon))[0].polygon; sel = 'boundary';
        } else {
          work.areas = parsed.map((p, i) => ({ id: 'area-' + i + '-' + Date.now().toString(36), name: p.name, polygon: p.polygon })); sel = 'boundary';
        }
        refresh();
        map.fitBounds(L.polygon(work.boundary.length >= 3 ? work.boundary : parsed[0].polygon).getBounds(), { padding: [20, 20] });
        toast('Imported. Review, then Save changes.', 'ok');
      };
      $('#exp').onclick = () => {
        const close = r => r.map(([lat, lng]) => [lng, lat]).concat(r.length ? [[r[0][1], r[0][0]]] : []);
        const fc = { type: 'FeatureCollection', features: [
          { type: 'Feature', properties: { name: 'Barangay Talipapa', kind: 'boundary', temporary: work.temp }, geometry: { type: 'Polygon', coordinates: [close(work.boundary)] } },
          ...work.areas.map(a => ({ type: 'Feature', properties: { name: a.name, kind: 'area' }, geometry: { type: 'Polygon', coordinates: [close(a.polygon)] } }))] };
        const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'talipapa-boundary-areas.geojson'; a.click();
      };
      $('#save').onclick = async () => {
        const w = validate();
        if (work.boundary.length < 3 || work.areas.some(a => a.polygon.length < 3)) return toast('Fix the shapes with fewer than 3 points first.', 'err');
        if (w.length && !(await confirmBox('Save with warnings?', w.map(esc).join('<br>'), 'Save anyway', 'btn-gold'))) return;
        await Store.saveSettings({ boundary: work.boundary, areas: work.areas, boundaryIsTemporary: work.temp }, `Updated boundary (${work.boundary.length} pts) and ${work.areas.length} areas${work.temp ? ' [temporary]' : ' [official]'}`);
        dirty = false; history = [];
        toast('Boundary and areas saved.', 'ok');
        if (await confirmBox('Re-assign existing reports?', 'Update the area of every report already filed using the new shapes?', 'Re-assign', 'btn')) {
          const n = await Store.reassignAreas(); toast(`${n} report(s) moved to a different area.`, 'ok');
        }
      };
      $('#reassign').onclick = async () => {
        if (dirty) return toast('Save your changes first.', 'err');
        const n = await Store.reassignAreas(); toast(`${n} report(s) moved to a different area.`, 'ok');
      };
      const beforeUnload = e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
      window.addEventListener('beforeunload', beforeUnload);
      onLeave(() => window.removeEventListener('beforeunload', beforeUnload));
      refresh();
    }
  });

  /** Split a polygon into n vertical strips by clipping against longitude bands (Sutherland–Hodgman). */
  function splitStrips(poly, n) {
    const lngs = poly.map(p => p[1]); const min = Math.min(...lngs), max = Math.max(...lngs);
    const clip = (pts, x, keepLeft) => {
      const out = []; const inside = p => keepLeft ? p[1] <= x : p[1] >= x;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const ia = inside(a), ib = inside(b);
        if (ia) out.push(a);
        if (ia !== ib) { const t = (x - a[1]) / (b[1] - a[1]); out.push([a[0] + t * (b[0] - a[0]), x]); }
      }
      return out;
    };
    const res = [];
    for (let i = 0; i < n; i++) {
      const x0 = min + (max - min) * i / n, x1 = min + (max - min) * (i + 1) / n;
      const strip = clip(clip(poly, x0, false), x1, true);
      if (strip.length >= 3) res.push(strip);
    }
    return res;
  }
})();
