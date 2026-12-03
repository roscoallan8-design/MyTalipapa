/* Barangay Staff module: concern queue, verification & duplicate review, assignment, closing, resident accounts */
(function () {
  'use strict';
  const { esc, $, $$, route, toast, modal, confirmBox, photoSrc, baseMap, catIcon, concernItem, statusPill, catBadge, prioPill,
    priority, areaName, fmtDate, fmtDateTime, ago, timelineHtml, onLeave, dueText, catOf } = UI;

  const REJECT_REASONS = [
    'Not within the four service categories',
    'Photo is unclear or does not show the concern',
    'Concern is on private property',
    'Already addressed / no longer present',
    'Insufficient details to locate the concern'
  ];

  /* ---------- Concern queue ---------- */
  route('/s', {
    roles: ['staff'], title: 'Concerns',
    async render(el) {
      const all = await Store.listConcerns();
      const byPrio = (a, b) => priority(b) - priority(a);
      const tabs = [
        { id: 'verify', label: 'To verify', list: all.filter(c => c.status === 'Submitted' && !(c.duplicateFlag && c.duplicateFlag.state === 'pending')).sort(byPrio), hint: 'New reports, highest priority first. Verify that each is valid and inside the barangay.' },
        { id: 'dups', label: 'Duplicate flags', list: all.filter(c => c.status === 'Submitted' && c.duplicateFlag && c.duplicateFlag.state === 'pending').sort(byPrio), hint: 'The system found an open report of the same category nearby. Confirm to link them, or dismiss.' },
        { id: 'assign', label: 'To assign', list: all.filter(c => c.status === 'Verified').sort(byPrio), hint: 'Verified concerns waiting for field personnel. Due dates are computed in working days.' },
        { id: 'field', label: 'In the field', list: all.filter(c => ['Assigned', 'In Progress'].includes(c.status)).sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt)), hint: 'Assigned work, earliest due first. Overdue items are marked red.' },
        { id: 'close', label: 'To close', list: all.filter(c => c.status === 'Resolved').sort((a, b) => new Date(a.resolvedAt) - new Date(b.resolvedAt)), hint: 'Field personnel uploaded a resolution photo. Review and close, or return to field.' },
        { id: 'all', label: 'All', list: all.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)), hint: '' }
      ];
      let cur = sessionStorage.getItem('staffTab') || 'verify';
      const overdue = all.filter(c => Algo.isOverdue(c, Date.now())).length;
      el.innerHTML = `<main>
        <div class="page-head"><div><h1>Concerns</h1><p>Work through each tab from left to right.</p></div>
        ${overdue ? `<span class="pill pill-red" style="font-size:.85rem;padding:.35rem .8rem">${Icon.clock} ${overdue} overdue</span>` : ''}</div>
        <div class="tabs" role="tablist">${tabs.map(t => `<button role="tab" data-tab="${t.id}">${t.label}<span class="count">${t.list.length}</span></button>`).join('')}</div>
        <div id="tabBody"></div></main>`;
      const show = id => {
        cur = id; sessionStorage.setItem('staffTab', id);
        $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === id));
        const t = tabs.find(x => x.id === id);
        if (id === 'all') return showAll(t.list);
        $('#tabBody').innerHTML = (t.hint ? `<p class="muted" style="margin-top:-.25rem">${t.hint}</p>` : '') +
          (t.list.length ? `<div class="list">${t.list.map(c => concernItem(c, '#/s/c/' + c.id,
            prioPill(priority(c)) + (c.duplicateCount ? `<span class="pill pill-gold">${Icon.users} ${c.duplicateCount + 1} reports</span>` : '') +
            (c.duplicateFlag && c.duplicateFlag.state === 'pending' ? `<span class="pill pill-gold">${Icon.link} Likely duplicate · ${c.duplicateFlag.distanceM} m</span>` : '') +
            (c.assignedTo ? `<span class="pill pill-outline">${Icon.user} ${esc(Store.userName(c.assignedTo))}</span>` : ''))).join('')}</div>`
            : `<div class="empty card">${Icon.checkCircle}<p>Nothing here. Good work!</p></div>`);
      };
      const showAll = list => {
        $('#tabBody').innerHTML = `<div class="card flush"><div class="card-head"><div class="row" style="flex:1">
          <input type="search" id="q" placeholder="Search ref, description, landmark…" style="max-width:320px">
          <select id="fs" style="max-width:170px"><option value="">All statuses</option>${['Submitted', 'Verified', 'Assigned', 'In Progress', 'Resolved', 'Closed', 'Rejected'].map(s => `<option>${s}</option>`).join('')}</select>
          <select id="fc" style="max-width:170px"><option value="">All categories</option>${Store.settingsSync().categories.map(c => `<option value="${c.id}">${esc(c.short)}</option>`).join('')}</select></div></div>
          <div class="table-wrap"><table><thead><tr><th>Ref</th><th>Category</th><th>Status</th><th>Area</th><th>Filed</th><th>Due</th><th>Priority</th></tr></thead><tbody id="tb"></tbody></table></div></div>`;
        const fill = () => {
          const q = $('#q').value.toLowerCase(), fs = $('#fs').value, fc = $('#fc').value;
          const rows = list.filter(c => (!fs || c.status === fs) && (!fc || c.categoryId === fc) && (!q || (c.ref + c.description + (c.landmark || '')).toLowerCase().includes(q)));
          $('#tb').innerHTML = rows.map(c => `<tr class="clickable ${Algo.isOverdue(c, Date.now()) ? 'overdue' : ''}" data-id="${c.id}"><td><b>${esc(c.ref)}</b></td><td>${catBadge(c.categoryId)}</td><td>${statusPill(c.status)}</td><td>${esc(areaName(c.areaId))}</td><td>${fmtDate(c.createdAt)}</td><td>${c.dueAt ? fmtDate(c.dueAt) : '—'}</td><td>${Algo.OPEN_STATUSES.includes(c.status) ? prioPill(priority(c)) : ''}</td></tr>`).join('') || `<tr><td colspan="7" class="empty">No matches.</td></tr>`;
          $$('#tb tr[data-id]').forEach(tr => tr.onclick = () => (location.hash = '#/s/c/' + tr.dataset.id));
        };
        ['q', 'fs', 'fc'].forEach(id => $('#' + id).oninput = fill);
        fill();
      };
      $$('.tabs button').forEach(b => b.onclick = () => show(b.dataset.tab));
      show(cur);
    }
  });

  /* ---------- Concern detail + actions ---------- */
  route('/s/c/:id', {
    roles: ['staff'], title: 'Concern',
    async render(el, { id }) {
      const s = await Store.getSettings();
      const c = await Store.getConcern(id);
      const cat = catOf(c.categoryId);
      const resident = (await Store.listUsers()).find(u => u.id === c.residentId) || {};
      const cand = c.duplicateFlag ? await Store.getConcern(c.duplicateFlag.candidateId) : null;
      const pendingDup = c.duplicateFlag && c.duplicateFlag.state === 'pending';
      const score = priority(c);
      const days = Algo.daysOpen(c, Date.now());

      let action = '';
      if (c.status === 'Submitted' && pendingDup) {
        const hrs = Math.round(Math.abs(new Date(c.createdAt) - new Date(cand.createdAt)) / 3600000);
        action = `<div class="card" style="border:2px solid var(--gold)"><h3>${Icon.link.replace('<svg ', '<svg width="20" height="20" style="vertical-align:-4px;color:var(--gold-600)" ')} Likely duplicate. Please review</h3>
          <p class="muted">Same category, <b>${c.duplicateFlag.distanceM} m</b> apart (limit ${cat.dupRadiusM} m), filed ${hrs < 48 ? hrs + ' hours' : Math.round(hrs / 24) + ' days'} apart (window ${cat.dupWindowDays} days).</p>
          <div class="grid grid-2">
            <div><span class="label">This report · ${esc(c.ref)}</span><img class="photo" src="${photoSrc(c.photo)}" alt=""><p style="font-size:.9rem;margin-top:.4rem">${esc(c.description)}</p></div>
            <div><span class="label">Earlier report · <a href="#/s/c/${cand.id}">${esc(cand.ref)}</a> ${statusPill(cand.status)}</span><img class="photo" src="${photoSrc(cand.photo)}" alt=""><p style="font-size:.9rem;margin-top:.4rem">${esc(cand.description)}</p></div>
          </div>
          <div class="row" style="margin-top:.75rem"><button class="btn btn-gold" id="dupYes">${Icon.link} Same problem: link to ${esc(cand.ref)}</button><button class="btn btn-outline" id="dupNo">Different problem</button></div></div>`;
      } else if (c.status === 'Submitted') {
        action = `<div class="card"><h3>Verify this report</h3><p class="muted">Check the photo and that the pin is in the right place. The system already confirmed it's inside Barangay Talipapa (${esc(areaName(c.areaId))}).</p>
          <div class="row"><button class="btn btn-green btn-lg" id="verify">${Icon.check} Verify</button><button class="btn btn-outline btn-red" id="reject">${Icon.x} Reject</button></div></div>`;
      } else if (c.status === 'Verified') {
        const field = (await Store.listUsers({ role: 'field', status: 'active' }));
        const team = field.filter(u => (u.teams || []).includes(c.categoryId));
        const other = field.filter(u => !(u.teams || []).includes(c.categoryId));
        const due = Algo.addWorkingDays(new Date(), cat.processingDays, s.holidays);
        action = `<div class="card"><h3>Assign to field personnel</h3>
          <label class="field"><span>Personnel</span><select id="who">
            ${team.length ? `<optgroup label="${esc(cat.short)} team">${team.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</optgroup>` : ''}
            ${other.length ? `<optgroup label="Other personnel">${other.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</optgroup>` : ''}
          </select></label>
          <div class="alert alert-info" style="margin-bottom:.9rem">${Icon.clock}<div>Due <b>${new Date(due).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</b>: ${cat.processingDays} working days from today, skipping weekends and holidays.</div></div>
          <div class="row"><button class="btn btn-lg" id="assign">${Icon.user} Assign</button><button class="btn btn-ghost" id="reject">Reject instead</button></div></div>`;
      } else if (c.status === 'Resolved') {
        const far = c.resolution.distanceM > s.resolutionMaxDistanceM;
        action = `<div class="card" style="border:2px solid var(--green)"><h3>Review resolution</h3>
          <div class="grid grid-2">
            <div><span class="label">Before</span><img class="photo" src="${photoSrc(c.photo)}" alt=""></div>
            <div><span class="label">After · ${fmtDateTime(c.resolvedAt)}</span><img class="photo" src="${photoSrc(c.resolution.photo)}" alt=""></div>
          </div>
          <p style="margin-top:.6rem">${esc(c.resolution.note || '')}</p>
          <div class="alert ${far ? 'alert-warn' : 'alert-ok'}" style="margin-bottom:.9rem">${Icon.pin}<div>Resolution photo was taken <b>${c.resolution.distanceM} m</b> from the reported location${far ? `, more than the ${s.resolutionMaxDistanceM} m expected. Please double-check.` : '.'}</div></div>
          <div class="row"><button class="btn btn-green btn-lg" id="close">${Icon.check} Close concern</button><button class="btn btn-outline" id="return">${Icon.undo} Return to field</button></div></div>`;
      } else if (['Assigned', 'In Progress'].includes(c.status)) {
        action = `<div class="card"><h3>In the field</h3><dl class="kv"><dt>Assigned to</dt><dd>${esc(Store.userName(c.assignedTo))}</dd><dt>Assigned</dt><dd>${fmtDateTime(c.assignedAt)}</dd><dt>Due</dt><dd>${fmtDate(c.dueAt)} ${dueText(c)}</dd>${c.startedAt ? `<dt>Started</dt><dd>${fmtDateTime(c.startedAt)}</dd>` : ''}</dl></div>`;
      }

      el.innerHTML = `<main>
        <a href="#/s" class="btn btn-ghost btn-sm" style="margin-bottom:.5rem">${Icon.back} Concerns</a>
        <div class="page-head"><div><div class="row" style="margin-bottom:.3rem">${catBadge(c.categoryId)}${statusPill(c.status)}${dueText(c)}${c.duplicateCount ? `<span class="pill pill-gold">${Icon.users} ${c.duplicateCount + 1} reports</span>` : ''}</div>
          <h1>${esc(c.ref)}</h1><p>Filed ${fmtDateTime(c.createdAt)} (${ago(c.createdAt)}) · ${esc(areaName(c.areaId))}</p></div>
          ${Algo.OPEN_STATUSES.includes(c.status) ? `<div class="card" style="padding:.6rem .9rem"><div class="muted" style="font-size:.75rem;font-weight:700">PRIORITY SCORE</div><div style="font-size:1.6rem;font-weight:800;color:var(--blue-900)">${score}</div>
            <div class="muted" style="font-size:.72rem">${s.weights.severity}×severity ${cat.severity} + ${s.weights.duplicates}×dups ${c.duplicateCount || 0} + ${s.weights.age}×days ${days}</div></div>` : ''}
        </div>
        <div class="split">
          <div class="stack">
            ${action}
            <div class="card"><h3>Report</h3>
              <img class="photo" src="${photoSrc(c.photo)}" alt="" style="max-height:340px">
              <p style="margin-top:.75rem">${esc(c.description)}</p>
              <dl class="kv">
                ${c.landmark ? `<dt>Landmark</dt><dd>${esc(c.landmark)}</dd>` : ''}
                <dt>Coordinates</dt><dd>${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}</dd>
                <dt>Reported by</dt><dd>${esc(resident.name || '—')}${resident.contact ? ` · <a href="tel:${resident.contact}">${esc(resident.contact)}</a>` : ''}</dd>
                ${c.status === 'Rejected' ? `<dt>Rejected</dt><dd>${esc(c.rejectedReason)}</dd>` : ''}
                ${c.duplicateOf ? `<dt>Linked to</dt><dd><a href="#/s/c/${c.duplicateOf}">${esc(cand ? cand.ref : 'original')}</a></dd>` : ''}
              </dl>
            </div>
          </div>
          <div class="stack">
            <div class="card"><h3>Map</h3><div id="map" class="map"></div>
              ${cand ? `<div class="legend"><span><i style="background:${cat.color}"></i>This report</span><span><i style="background:${cat.color};opacity:.5"></i>${esc(cand.ref)}</span><span><i style="background:var(--gold)"></i>Duplicate radius ${cat.dupRadiusM} m</span></div>` : ''}</div>
            <div class="card"><h3>Activity history</h3>${await timelineHtml(c)}</div>
          </div>
        </div></main>`;

      const m = baseMap($('#map'), { areas: true });
      onLeave(() => m.map.remove());
      L.marker([c.lat, c.lng], { icon: catIcon(c.categoryId), zIndexOffset: 500 }).bindTooltip(c.ref).addTo(m.map);
      const pts = [[c.lat, c.lng]];
      if (cand) {
        L.marker([cand.lat, cand.lng], { icon: catIcon(cand.categoryId, true) }).bindTooltip(cand.ref).addTo(m.map);
        L.circle([cand.lat, cand.lng], { radius: cat.dupRadiusM, color: '#C9940A', weight: 2, fillOpacity: 0.08 }).addTo(m.map);
        pts.push([cand.lat, cand.lng]);
      }
      if (c.resolution) { L.marker([c.resolution.lat, c.resolution.lng], { icon: UI.dotIcon() }).bindTooltip('Resolution photo').addTo(m.map); pts.push([c.resolution.lat, c.resolution.lng]); }
      if (pts.length > 1) m.map.fitBounds(pts, { padding: [60, 60], maxZoom: 18 }); else m.map.setView(pts[0], 17);

      const run = async (fn, msg) => { try { await fn(); toast(msg, 'ok'); UI.router(); } catch (e) { toast(e.message, 'err'); } };
      const on = (sel, fn) => { const b = $(sel); if (b) b.onclick = fn; };
      on('#verify', () => run(() => Store.verify(id), c.ref + ' verified.'));
      on('#dupYes', async () => { if (await confirmBox('Link as duplicate?', `${esc(c.ref)} will be closed as a duplicate and linked to <b>${esc(cand.ref)}</b>. The resident will be told to follow ${esc(cand.ref)}.`, 'Link reports', 'btn-gold')) run(() => Store.confirmDuplicate(id), 'Linked to ' + cand.ref + '.'); });
      on('#dupNo', () => run(() => Store.dismissDuplicate(id), 'Flag dismissed. You can now verify this report.'));
      on('#assign', () => { const who = $('#who').value; if (!who) return toast('Choose personnel.', 'err'); run(() => Store.assign(id, who), 'Assigned.'); });
      on('#close', () => run(() => Store.close(id), c.ref + ' closed.'));
      on('#reject', async () => {
        const r = await modal({
          title: 'Reject ' + c.ref,
          body: `<label class="field"><span>Reason (the resident will see this)</span><select id="rr">${REJECT_REASONS.map(x => `<option>${x}</option>`).join('')}<option value="__other">Other…</option></select></label>
                 <label class="field hidden" id="rrOtherWrap"><span>Specify</span><input type="text" id="rrOther" maxlength="200"></label>`,
          onOpen: b => { $('#rr', b).onchange = e => $('#rrOtherWrap', b).classList.toggle('hidden', e.target.value !== '__other'); },
          actions: [{ label: 'Cancel', cls: 'btn-ghost', value: null }, { label: 'Reject report', cls: 'btn-red', onClick: b => {
            const v = $('#rr', b).value === '__other' ? $('#rrOther', b).value.trim() : $('#rr', b).value;
            if (!v) { toast('Please give a reason.', 'err'); return false; }
            return v;
          } }]
        });
        if (r) run(() => Store.reject(id, r), c.ref + ' rejected.');
      });
      on('#return', async () => {
        const r = await modal({
          title: 'Return to field personnel',
          body: `<label class="field"><span>What still needs to be done?</span><textarea id="rn" maxlength="300"></textarea></label>`,
          actions: [{ label: 'Cancel', cls: 'btn-ghost', value: null }, { label: 'Return', cls: 'btn', onClick: b => { const v = $('#rn', b).value.trim(); if (v.length < 5) { toast('Please add a short note.', 'err'); return false; } return v; } }]
        });
        if (r) run(() => Store.returnToField(id, r), 'Returned to field personnel.');
      });
    }
  });

  /* ---------- Resident account verification ---------- */
  route('/s/accounts', {
    roles: ['staff'], title: 'Resident Accounts',
    async render(el) {
      const users = await Store.listUsers({ role: 'resident' });
      let tab = 'pending';
      el.innerHTML = `<main><div class="page-head"><div><h1>Resident accounts</h1><p>Approve residents before they can submit reports.</p></div></div>
        <div class="tabs">${[['pending', 'Pending'], ['active', 'Approved'], ['rejected', 'Rejected']].map(([k, l]) => `<button data-t="${k}">${l}<span class="count">${users.filter(u => u.status === k).length}</span></button>`).join('')}</div>
        <div id="body"></div></main>`;
      const draw = () => {
        $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.t === tab));
        const list = users.filter(u => u.status === tab).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        if (!list.length) { $('#body').innerHTML = `<div class="empty card">${Icon.idcard}<p>No accounts here.</p></div>`; return; }
        if (tab !== 'pending') {
          $('#body').innerHTML = `<div class="card flush table-wrap"><table><thead><tr><th>Name</th><th>Username</th><th>Contact</th><th>Address</th><th>Verified via</th><th>Registered</th></tr></thead><tbody>
            ${list.map(u => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td>${esc(u.contact || '')}</td><td>${esc(u.address || '')}, ${esc(areaName(u.areaId))}</td><td>${u.verifyMethod === 'qcid' ? 'QC ID' : 'Details' + (u.rbiNo ? ' + RBI' : '')}</td><td>${fmtDate(u.createdAt)}</td></tr>`).join('')}</tbody></table></div>`;
          return;
        }
        $('#body').innerHTML = `<div class="grid grid-2">${list.map(u => `<div class="card">
          <div class="row between"><h3 style="margin:0">${esc(u.name)}</h3><span class="pill ${u.verifyMethod === 'qcid' ? 'st-Verified' : 'pill-gold'}">${u.verifyMethod === 'qcid' ? 'QC ID photo' : 'Personal details'}</span></div>
          <p class="muted" style="font-size:.82rem">Registered ${ago(u.createdAt)} · @${esc(u.username)}</p>
          ${u.verifyMethod === 'qcid' && u.qcIdPhoto ? `<img class="photo" src="${photoSrc(u.qcIdPhoto)}" alt="QC ID" style="margin-bottom:.75rem">` : ''}
          <dl class="kv"><dt>Address</dt><dd>${esc(u.address)}, ${esc(areaName(u.areaId))}</dd><dt>Mobile</dt><dd><a href="tel:${esc(u.contact)}">${esc(u.contact)}</a></dd>
          ${u.verifyMethod === 'details' ? `<dt>RBI no.</dt><dd>${u.rbiNo ? esc(u.rbiNo) : '<span class="muted" style="font-weight:400">Not provided</span>'}</dd>` : ''}</dl>
          <div class="alert alert-info" style="margin:.75rem 0;font-size:.82rem">${Icon.info}<div>${u.verifyMethod === 'qcid' ? 'Check that the name and address on the QC ID match the details above.' : 'Check against the Registry of Barangay Inhabitants, or call the resident to confirm.'}</div></div>
          <div class="row"><button class="btn btn-green" data-ok="${u.id}">${Icon.check} Approve</button><button class="btn btn-outline btn-red" data-no="${u.id}">${Icon.x} Reject</button></div></div>`).join('')}</div>`;
        $$('[data-ok]').forEach(b => b.onclick = async () => { await Store.reviewResident(b.dataset.ok, true); toast('Account approved.', 'ok'); UI.router(); });
        $$('[data-no]').forEach(b => b.onclick = async () => {
          const r = await modal({ title: 'Reject registration', body: `<label class="field"><span>Reason</span><select id="rr"><option>Details could not be verified</option><option>Not a resident of Barangay Talipapa</option><option>QC ID photo is unreadable</option><option>Duplicate account</option></select></label>`,
            actions: [{ label: 'Cancel', cls: 'btn-ghost', value: null }, { label: 'Reject', cls: 'btn-red', onClick: bk => $('#rr', bk).value }] });
          if (r) { await Store.reviewResident(b.dataset.no, false, r); toast('Registration rejected.'); UI.router(); }
        });
      };
      $$('.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });
      draw();
    }
  });

  /* ---------- Staff map of open concerns ---------- */
  route('/s/map', {
    roles: ['staff'], title: 'Map',
    async render(el) {
      const s = await Store.getSettings();
      const all = (await Store.listConcerns()).filter(c => Algo.OPEN_STATUSES.includes(c.status) && !c.duplicateOf);
      el.innerHTML = `<main><div class="page-head"><div><h1>Open concerns map</h1><p>${all.length} open concerns. Click a pin for details.</p></div>
        <div class="row">${s.categories.map(c => `<label class="check" style="align-items:center"><input type="checkbox" data-c="${c.id}" checked><span style="color:${c.color};font-weight:700">${esc(c.short)}</span></label>`).join('')}
        <label class="check" style="align-items:center"><input type="checkbox" id="odOnly"><span style="color:var(--red);font-weight:700">Overdue only</span></label></div></div>
        <div id="map" class="map tall"></div></main>`;
      const m = baseMap($('#map'), { areas: true });
      onLeave(() => m.map.remove());
      const layer = L.layerGroup().addTo(m.map);
      const draw = () => {
        layer.clearLayers();
        const on = $$('[data-c]').filter(x => x.checked).map(x => x.dataset.c);
        const od = $('#odOnly').checked;
        all.filter(c => on.includes(c.categoryId) && (!od || Algo.isOverdue(c, Date.now()))).forEach(c =>
          L.marker([c.lat, c.lng], { icon: catIcon(c.categoryId) }).bindPopup(`<b>${esc(c.ref)}</b> ${statusPill(c.status)}<br>${esc(c.description)}<br>${dueText(c)}<br><a href="#/s/c/${c.id}">Open →</a>`).addTo(layer));
      };
      $$('input[type=checkbox]').forEach(x => x.onchange = draw);
      draw();
    }
  });
})();
