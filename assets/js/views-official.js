/* Barangay Officials module: dashboard, hotspot map (DBSCAN), reports; shared Activity History */
(function () {
  'use strict';
  const { esc, $, $$, route, toast, baseMap, catIcon, statusPill, catBadge, areaName, fmtDate, fmtDateTime, ago, onLeave, dueText, catOf } = UI;
  const DAY = 86400000;
  const GROUPS = [
    { key: 'open', label: 'Open', color: '#1B3FA0', test: c => Algo.OPEN_STATUSES.includes(c.status) },
    { key: 'done', label: 'Resolved / Closed', color: '#2E7D32', test: c => ['Resolved', 'Closed'].includes(c.status) },
    { key: 'rej', label: 'Rejected / duplicate', color: '#9CA3AF', test: c => c.status === 'Rejected' }
  ];
  const PERIODS = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['180', 'Last 6 months'], ['365', 'Last 12 months'], ['all', 'All time']];
  const inPeriod = (c, p) => p === 'all' || (Date.now() - new Date(c.createdAt)) <= +p * DAY;

  /** Stacked horizontal bars (status groups) — legend + hover title + count label. */
  function stackedBars(rows) {
    const max = Math.max(1, ...rows.map(r => r.total));
    return `<div class="bars">${rows.map(r => `<div class="bar-row"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.label)}">${esc(r.label)}</span>
      <div class="bar-track" style="background:transparent;gap:2px;width:${Math.max(2, (r.total / max) * 100)}%">${GROUPS.map(g => r[g.key] ? `<div class="bar-seg" style="flex:${r[g.key]};background:${g.color};border-radius:3px" title="${esc(r.label)} · ${g.label}: ${r[g.key]}"></div>` : '').join('')}</div>
      <span class="n">${r.total}</span></div>`).join('')}</div>
      <div class="legend">${GROUPS.map(g => `<span><i style="background:${g.color}"></i>${g.label}</span>`).join('')}</div>`;
  }
  function tally(list, keyFn, labels) {
    return labels.map(([k, label]) => {
      const sub = list.filter(c => keyFn(c) === k);
      const r = { label, total: sub.length };
      GROUPS.forEach(g => (r[g.key] = sub.filter(g.test).length));
      return r;
    });
  }

  /* ---------- Dashboard ---------- */
  route('/o', {
    roles: ['official'], title: 'Dashboard',
    async render(el) {
      const s = await Store.getSettings();
      const all = await Store.listConcerns();
      let period = sessionStorage.getItem('dashPeriod') || '90';
      el.innerHTML = `<main><div class="page-head"><div><h1>Dashboard</h1><p>Barangay Talipapa community concerns at a glance.</p></div>
        <select id="period" style="max-width:200px">${PERIODS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div><div id="dash"></div></main>`;
      $('#period').value = period;
      let m = null;
      onLeave(() => m && m.map.remove());
      const draw = () => {
        if (m) { m.map.remove(); m = null; }
        const list = all.filter(c => inPeriod(c, period));
        const open = all.filter(c => Algo.OPEN_STATUSES.includes(c.status)); // open is "right now", not period-bound
        const overdue = open.filter(c => Algo.isOverdue(c, Date.now())).sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
        const done = list.filter(c => c.resolvedAt);
        const avg = done.length ? done.reduce((t, c) => t + (new Date(c.resolvedAt) - new Date(c.createdAt)) / DAY, 0) / done.length : 0;
        const onTime = done.filter(c => c.dueAt && new Date(c.resolvedAt) <= new Date(c.dueAt)).length;
        const dupLinked = list.filter(c => c.duplicateOf).length;
        $('#dash').innerHTML = `
          <div class="grid grid-4">
            <div class="kpi"><div class="label">Open now</div><div class="value">${open.length}</div><div class="sub">${open.filter(c => c.status === 'Submitted').length} awaiting verification</div></div>
            <div class="kpi red"><div class="label">Overdue</div><div class="value" style="color:var(--red)">${overdue.length}</div><div class="sub">past their working-day due date</div></div>
            <div class="kpi green"><div class="label">Resolved</div><div class="value">${done.length}</div><div class="sub">${done.length ? Math.round((onTime / done.length) * 100) + '% on time · avg ' + avg.toFixed(1) + ' days' : 'none in period'}</div></div>
            <div class="kpi gold"><div class="label">Duplicates linked</div><div class="value">${dupLinked}</div><div class="sub">reports handled once instead of twice</div></div>
          </div>
          <div class="grid grid-2" style="margin-top:1rem">
            <div class="card"><h3>Concerns by category</h3><p class="muted" style="font-size:.82rem">Reports filed in the selected period</p>${stackedBars(tally(list, c => c.categoryId, s.categories.map(c => [c.id, c.short])))}</div>
            <div class="card"><h3>Concerns by area</h3><p class="muted" style="font-size:.82rem">Reports filed in the selected period</p>${stackedBars(tally(list, c => c.areaId, s.areas.map(a => [a.id, a.name]).concat([[null, 'No area']])).filter(r => r.total || r.label !== 'No area'))}</div>
          </div>
          <div class="split" style="margin-top:1rem">
            <div class="card flush"><div class="card-head"><h3>${Icon.clock.replace('<svg ', '<svg width="18" height="18" style="vertical-align:-3px;color:var(--red)" ')} Overdue concerns</h3><a class="btn btn-sm btn-ghost" href="#/o/reports">All reports →</a></div>
              ${overdue.length ? `<div class="table-wrap"><table><thead><tr><th>Ref</th><th>Category</th><th>Area</th><th>Assigned to</th><th>Due</th></tr></thead><tbody>
              ${overdue.map(c => `<tr class="overdue"><td><b>${esc(c.ref)}</b></td><td>${catBadge(c.categoryId)}</td><td>${esc(areaName(c.areaId))}</td><td>${esc(Store.userName(c.assignedTo))}</td><td>${dueText(c)}</td></tr>`).join('')}</tbody></table></div>`
                : `<div class="empty">${Icon.checkCircle}<p>Nothing overdue.</p></div>`}</div>
            <div class="card"><div class="row between"><h3 style="margin:0">Open concerns</h3><a class="btn btn-sm btn-ghost" href="#/o/hotspots">${Icon.flame} Hotspots →</a></div><div id="map" class="map" style="margin-top:.6rem;height:340px"></div>
              <div class="legend">${s.categories.map(c => `<span><i style="background:${c.color}"></i>${esc(c.short)}</span>`).join('')}</div></div>
          </div>`;
        m = baseMap($('#map'), { areas: true, scroll: false });
        open.filter(c => !c.duplicateOf).forEach(c => L.marker([c.lat, c.lng], { icon: catIcon(c.categoryId) }).bindPopup(`<b>${esc(c.ref)}</b> ${statusPill(c.status)}<br>${esc(c.description)}`).addTo(m.map));
      };
      $('#period').onchange = e => { period = e.target.value; sessionStorage.setItem('dashPeriod', period); draw(); };
      draw();
    }
  });

  /* ---------- Hotspot map (Algorithm 3: DBSCAN) ---------- */
  route('/o/hotspots', {
    roles: ['official', 'admin'], title: 'Hotspot Map',
    async render(el, p, user) {
      const s = await Store.getSettings();
      const all = await Store.listConcerns();
      el.innerHTML = `<main><div class="page-head"><div><h1>Hotspot map</h1><p>Where concerns keep coming back. Use this to plan collection, road repair, fogging and trimming schedules.</p></div></div>
        <div class="card" style="margin-bottom:1rem"><div class="row" style="align-items:flex-end">
          <label class="field" style="margin:0;min-width:200px"><span>Category</span><select id="hc"><option value="all">All categories (each separately)</option>${s.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
          <label class="field" style="margin:0;min-width:160px"><span>Period</span><select id="hp">${PERIODS.map(([v, l]) => `<option value="${v}" ${v === '180' ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="field" style="margin:0;width:120px"><span>Radius ε (m)</span><input type="number" id="he" min="10" max="1000" value="${s.dbscan.epsM}"></label>
          <label class="field" style="margin:0;width:120px"><span>Min. reports</span><input type="number" id="hm" min="2" max="50" value="${s.dbscan.minPts}"></label>
          <label class="check" style="margin-bottom:.6rem"><input type="checkbox" id="hn" checked><span>Show isolated reports</span></label>
          <button class="btn" id="run" style="margin-left:auto">${Icon.refresh} Update map</button>
        </div>
        <p class="muted" style="font-size:.8rem;margin:.6rem 0 0">Rejected reports and confirmed duplicates are excluded. ${user.role === 'admin' ? 'Default ε and minimum are set in Settings.' : 'Defaults are set by the administrator; changes here are for this view only.'}</p></div>
        <div class="split"><div><div id="map" class="map tall"></div><div class="legend" id="lg"></div></div>
        <div class="card flush"><div class="card-head"><h3>Hotspots found</h3><span id="hcount" class="pill pill-red"></span></div><div id="hl" style="max-height:520px;overflow:auto"></div></div></div></main>`;
      const m = baseMap($('#map'), { areas: true });
      onLeave(() => m.map.remove());
      const layer = L.layerGroup().addTo(m.map);
      const run = () => {
        const eps = Math.max(10, +$('#he').value || s.dbscan.epsM), minPts = Math.max(2, +$('#hm').value || s.dbscan.minPts);
        const period = $('#hp').value, catSel = $('#hc').value, showNoise = $('#hn').checked;
        const cats = catSel === 'all' ? s.categories : s.categories.filter(c => c.id === catSel);
        layer.clearLayers();
        const found = [];
        let noiseN = 0;
        for (const c of cats) {
          const pts = all.filter(x => x.categoryId === c.id && x.status !== 'Rejected' && !x.duplicateOf && inPeriod(x, period));
          const res = Algo.dbscan(pts, eps, minPts);
          res.clusters.forEach(cl => found.push({ ...cl, cat: c }));
          noiseN += res.noise.length;
          if (showNoise) res.noise.forEach(x => L.circleMarker([x.lat, x.lng], { radius: 4, color: '#fff', weight: 1.5, fillColor: c.color, fillOpacity: .55 }).bindTooltip(`${x.ref} · isolated`).addTo(layer));
        }
        found.sort((a, b) => b.members.length - a.members.length);
        found.forEach((h, i) => {
          h.n = i + 1;
          const area = Algo.geofence(h.centroid[0], h.centroid[1], s.boundary, s.areas);
          h.area = area.areaId ? areaName(area.areaId) : '—';
          L.circle(h.centroid, { radius: Math.max(h.radius + 15, 25), color: h.cat.color, weight: 2, fillColor: h.cat.color, fillOpacity: .18 }).addTo(layer);
          h.members.forEach(x => L.circleMarker([x.lat, x.lng], { radius: 4, color: '#fff', weight: 1.5, fillColor: h.cat.color, fillOpacity: 1 }).bindTooltip(x.ref).addTo(layer));
          const size = 26 + Math.min(20, h.members.length * 2);
          L.marker(h.centroid, { icon: L.divIcon({ className: '', html: `<div class="cluster-label" style="width:${size}px;height:${size}px;background:${h.cat.color}">${h.members.length}</div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }) })
            .bindPopup(`<b>Hotspot #${h.n} · ${esc(h.cat.short)}</b><br>${h.members.length} reports · ${esc(h.area)}<br>${fmtDate(h.from)} – ${fmtDate(h.to)}<br><small>${h.members.map(x => x.ref).join(', ')}</small>`).addTo(layer);
        });
        $('#hcount').textContent = found.length;
        $('#lg').innerHTML = cats.map(c => `<span><i style="background:${c.color}"></i>${esc(c.short)}</span>`).join('') + `<span>Numbered circle = reports in hotspot · small dot = isolated report (${noiseN})</span>`;
        $('#hl').innerHTML = found.length ? `<table><thead><tr><th>#</th><th>Category</th><th>Reports</th><th>Area</th><th>Dates</th></tr></thead><tbody>${found.map(h =>
          `<tr class="clickable" data-h="${h.n}"><td><b>${h.n}</b></td><td>${catBadge(h.cat.id)}</td><td><b>${h.members.length}</b></td><td>${esc(h.area)}</td><td style="font-size:.8rem">${fmtDate(h.from)}<br>– ${fmtDate(h.to)}</td></tr>`).join('')}</tbody></table>`
          : `<div class="empty">${Icon.map}<p>No hotspots with these settings. Try a larger radius, fewer minimum reports, or a longer period.</p></div>`;
        $$('#hl tr[data-h]').forEach(tr => tr.onclick = () => { const h = found[+tr.dataset.h - 1]; m.map.setView(h.centroid, 18); });
      };
      $('#run').onclick = run;
      ['hc', 'hp', 'hn'].forEach(id => $('#' + id).onchange = run);
      run();
    }
  });

  /* ---------- Reports (table, CSV, print) ---------- */
  route('/o/reports', {
    roles: ['official'], title: 'Reports',
    async render(el) {
      const s = await Store.getSettings();
      const all = await Store.listConcerns();
      const iso = d => Algo.isoDate(d);
      el.innerHTML = `<main><div class="page-head"><div><h1>Reports</h1><p>Filter, then print or export to Excel (CSV).</p></div>
        <div class="row no-print"><button class="btn btn-outline" id="csv">${Icon.download} Export CSV</button><button class="btn" id="print">${Icon.printer} Print</button></div></div>
        <div class="card no-print" style="margin-bottom:1rem"><div class="grid grid-4" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">
          <label class="field" style="margin:0"><span>From</span><input type="date" id="f1" value="${iso(Date.now() - 90 * DAY)}"></label>
          <label class="field" style="margin:0"><span>To</span><input type="date" id="f2" value="${iso(Date.now())}"></label>
          <label class="field" style="margin:0"><span>Category</span><select id="fc"><option value="">All</option>${s.categories.map(c => `<option value="${c.id}">${esc(c.short)}</option>`).join('')}</select></label>
          <label class="field" style="margin:0"><span>Area</span><select id="fa"><option value="">All</option>${s.areas.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>
          <label class="field" style="margin:0"><span>Status</span><select id="fs"><option value="">All</option><option value="__open">Open (any)</option><option value="__overdue">Overdue</option>${['Submitted', 'Verified', 'Assigned', 'In Progress', 'Resolved', 'Closed', 'Rejected'].map(x => `<option>${x}</option>`).join('')}</select></label>
        </div></div>
        <div id="printHead" class="hidden" style="text-align:center;margin-bottom:1rem"><img src="assets/img/seal.svg" width="60" alt=""><h2>Barangay Talipapa, Quezon City</h2><div id="phSub"></div></div>
        <div class="grid grid-4" id="sum" style="margin-bottom:1rem"></div>
        <div class="card flush table-wrap"><table><thead><tr><th>Ref</th><th>Filed</th><th>Category</th><th>Area</th><th>Status</th><th>Assigned to</th><th>Due</th><th>Resolved</th><th>Days</th></tr></thead><tbody id="tb"></tbody></table></div></main>`;
      let rows = [];
      const fill = () => {
        const from = new Date($('#f1').value + 'T00:00:00'), to = new Date($('#f2').value + 'T23:59:59');
        const fc = $('#fc').value, fa = $('#fa').value, fs = $('#fs').value;
        rows = all.filter(c => {
          const t = new Date(c.createdAt);
          if (t < from || t > to) return false;
          if (fc && c.categoryId !== fc) return false;
          if (fa && c.areaId !== fa) return false;
          if (fs === '__open') return Algo.OPEN_STATUSES.includes(c.status);
          if (fs === '__overdue') return Algo.isOverdue(c, Date.now());
          return !fs || c.status === fs;
        }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        const days = c => c.resolvedAt ? ((new Date(c.resolvedAt) - new Date(c.createdAt)) / DAY).toFixed(1) : '';
        $('#tb').innerHTML = rows.map(c => `<tr class="${Algo.isOverdue(c, Date.now()) ? 'overdue' : ''}"><td><b>${esc(c.ref)}</b></td><td>${fmtDate(c.createdAt)}</td><td>${esc(catOf(c.categoryId).short)}</td><td>${esc(areaName(c.areaId))}</td><td>${statusPill(c.status)}</td><td>${c.assignedTo ? esc(Store.userName(c.assignedTo)) : '—'}</td><td>${c.dueAt ? fmtDate(c.dueAt) : '—'}</td><td>${c.resolvedAt ? fmtDate(c.resolvedAt) : '—'}</td><td>${days(c)}</td></tr>`).join('') || `<tr><td colspan="9" class="empty">No reports match these filters.</td></tr>`;
        const res = rows.filter(c => c.resolvedAt);
        $('#sum').innerHTML = `<div class="kpi"><div class="label">Reports</div><div class="value">${rows.length}</div></div>
          <div class="kpi gold"><div class="label">Open</div><div class="value">${rows.filter(c => Algo.OPEN_STATUSES.includes(c.status)).length}</div></div>
          <div class="kpi green"><div class="label">Resolved</div><div class="value">${res.length}</div><div class="sub">${res.length ? 'avg ' + (res.reduce((t, c) => t + (new Date(c.resolvedAt) - new Date(c.createdAt)) / DAY, 0) / res.length).toFixed(1) + ' days' : ''}</div></div>
          <div class="kpi red"><div class="label">Overdue</div><div class="value">${rows.filter(c => Algo.isOverdue(c, Date.now())).length}</div></div>`;
        $('#phSub').textContent = `Community concerns report · ${fmtDate(from)} – ${fmtDate(to)} · generated ${fmtDateTime(new Date())}`;
      };
      $$('input,select', el).forEach(x => x.onchange = fill);
      fill();
      $('#print').onclick = () => { $('#printHead').classList.remove('hidden'); window.print(); $('#printHead').classList.add('hidden'); };
      $('#csv').onclick = () => {
        const head = ['Reference', 'Filed', 'Category', 'Area', 'Status', 'Latitude', 'Longitude', 'Description', 'Assigned to', 'Due', 'Resolved', 'Linked reports'];
        const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
        const lines = [head.map(q).join(',')].concat(rows.map(c => [c.ref, fmtDateTime(c.createdAt), catOf(c.categoryId).name, areaName(c.areaId), c.status, c.lat.toFixed(6), c.lng.toFixed(6), c.description, c.assignedTo ? Store.userName(c.assignedTo) : '', c.dueAt ? fmtDate(c.dueAt) : '', c.resolvedAt ? fmtDateTime(c.resolvedAt) : '', (c.duplicateCount || 0) + 1].map(q).join(',')));
        const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = `mytalipapa-report-${$('#f1').value}-to-${$('#f2').value}.csv`;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        toast(`Exported ${rows.length} rows.`, 'ok');
      };
    }
  });

  /* ---------- Activity history (staff, officials, admin) ---------- */
  route('/activity', {
    roles: ['staff', 'official', 'admin'], title: 'Activity History',
    async render(el) {
      const acts = await Store.listActivity();
      const actions = [...new Set(acts.map(a => a.action))].sort();
      const users = [...new Set(acts.map(a => a.userId))].map(id => [id, Store.userName(id)]).sort((a, b) => a[1].localeCompare(b[1]));
      el.innerHTML = `<main><div class="page-head"><div><h1>Activity history</h1><p>Every submission, verification, duplicate decision, assignment, status change and settings change, with who did it and when.</p></div></div>
        <div class="card flush"><div class="card-head"><div class="row" style="flex:1">
          <input type="search" id="q" placeholder="Search reference or details…" style="max-width:280px">
          <select id="fa" style="max-width:190px"><option value="">All actions</option>${actions.map(a => `<option>${esc(a)}</option>`).join('')}</select>
          <select id="fu" style="max-width:190px"><option value="">All users</option>${users.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</select>
          <span class="muted right" id="cnt" style="font-size:.85rem"></span></div></div>
        <div class="table-wrap"><table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Reference</th><th>Details</th></tr></thead><tbody id="tb"></tbody></table></div>
        <div style="padding:.75rem;text-align:center"><button class="btn btn-outline btn-sm" id="more">Show more</button></div></div></main>`;
      let limit = 50;
      const fill = () => {
        const q = $('#q').value.toLowerCase(), fa = $('#fa').value, fu = $('#fu').value;
        const rows = acts.filter(a => (!fa || a.action === fa) && (!fu || a.userId === fu) && (!q || ((a.ref || '') + ' ' + (a.details || '')).toLowerCase().includes(q)));
        $('#cnt').textContent = rows.length + ' entries';
        $('#tb').innerHTML = rows.slice(0, limit).map(a => `<tr><td style="white-space:nowrap">${fmtDateTime(a.at)}</td><td>${esc(Store.userName(a.userId))}</td><td><span class="pill pill-outline">${esc(a.action)}</span></td><td>${a.ref ? `<b>${esc(a.ref)}</b>` : ''}</td><td>${esc(a.details || '')}</td></tr>`).join('');
        $('#more').classList.toggle('hidden', rows.length <= limit);
      };
      ['q', 'fa', 'fu'].forEach(id => $('#' + id).oninput = () => { limit = 50; fill(); });
      $('#more').onclick = () => { limit += 50; fill(); };
      fill();
    }
  });
})();
