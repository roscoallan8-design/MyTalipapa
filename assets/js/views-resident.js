/* Resident module: My Reports, Report a Concern (wizard), Report detail */
(function () {
  'use strict';
  const { esc, $, $$, route, toast, photoSrc, readPhoto, locate, baseMap, catIcon, bigPin, concernItem, statusPill, catBadge,
    areaName, fmtDate, fmtDateTime, progressBar, timelineHtml, onLeave, dueText } = UI;

  const pendingBanner = u => u.status === 'pending'
    ? `<div class="alert alert-warn" style="margin-bottom:1rem">${Icon.clock}<div><b>Your account is awaiting verification.</b><br>Barangay staff are checking your ${u.verifyMethod === 'qcid' ? 'QC ID' : 'details'}. You can submit reports once approved.</div></div>` : '';

  /* ---------- My Reports ---------- */
  route('/r', {
    roles: ['resident'], title: 'My Reports',
    async render(el, p, user) {
      const all = await Store.listConcerns();
      const mine = all.filter(c => c.residentId === user.id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const open = mine.filter(c => Algo.OPEN_STATUSES.includes(c.status));
      const done = mine.filter(c => !Algo.OPEN_STATUSES.includes(c.status));
      el.innerHTML = `<main class="narrow">
        ${pendingBanner(user)}
        <div class="card" style="background:linear-gradient(135deg,var(--blue-900),var(--blue));color:#fff;border:0">
          <h2 style="color:#fff;margin-bottom:.25rem">Magandang araw, ${esc(user.name.split(' ')[0])}!</h2>
          <p style="opacity:.9">Saw something that needs fixing? Report it with a photo and a pin.</p>
          <a class="btn btn-gold btn-lg btn-block ${user.status !== 'active' ? 'disabled' : ''}" href="${user.status === 'active' ? '#/r/new' : 'javascript:void 0'}">${Icon.camera} Report a Concern</a>
        </div>
        <h2 style="margin-top:1.5rem">Open reports <span class="muted" style="font-weight:400">(${open.length})</span></h2>
        <div class="list">${open.length ? open.map(c => concernItem(c, '#/r/c/' + c.id)).join('') : `<div class="empty card">${Icon.inbox}<p>You have no open reports.</p></div>`}</div>
        ${done.length ? `<h2 style="margin-top:1.5rem">Past reports <span class="muted" style="font-weight:400">(${done.length})</span></h2>
        <div class="list">${done.map(c => concernItem(c, '#/r/c/' + c.id)).join('')}</div>` : ''}
      </main>`;
    }
  });

  /* ---------- Report a concern (wizard) ---------- */
  route('/r/new', {
    roles: ['resident'], title: 'Report a Concern',
    async render(el, p, user) {
      if (user.status !== 'active') { el.innerHTML = `<main class="narrow">${pendingBanner(user)}<a class="btn" href="#/r">Back</a></main>`; return; }
      const s = await Store.getSettings();
      const cats = s.categories.filter(c => c.active);
      const all = await Store.listConcerns();
      const st = { step: 1, categoryId: null, lat: null, lng: null, geo: null, photo: null, description: '', landmark: '', source: 'pin' };
      let mapCtx = null, marker = null, nearbyLayer = null;
      onLeave(() => mapCtx && mapCtx.map.remove());

      const STEPS = ['Category', 'Location', 'Photo & details', 'Review'];
      const shell = inner => `<main class="narrow">
        <div class="steps">${STEPS.map((n, i) => `<div class="s ${i + 1 < st.step ? 'done' : ''} ${i + 1 === st.step ? 'now' : ''}">${i + 1}. ${n}</div>`).join('')}</div>
        ${inner}</main>`;

      function draw() {
        if (mapCtx) { mapCtx.map.remove(); mapCtx = null; }
        if (st.step === 1) step1(); else if (st.step === 2) step2(); else if (st.step === 3) step3(); else step4();
      }

      function step1() {
        el.innerHTML = shell(`<div class="card"><h2>What is the concern?</h2>
          <div class="choice-grid" style="grid-template-columns:1fr">${cats.map(c => `
            <label class="choice ${st.categoryId === c.id ? 'selected' : ''}"><input type="radio" name="cat" value="${c.id}" ${st.categoryId === c.id ? 'checked' : ''}>
            <span class="ico" style="background:${c.color}">${Icon[c.icon]}</span><span><strong>${esc(c.name)}</strong><small class="muted">${esc(c.examples)}</small></span></label>`).join('')}
          </div>
          <div class="alert alert-danger" style="margin-top:1rem">${Icon.siren}<div><b>Emergency?</b> Fires, crimes, accidents or medical emergencies are not handled here. Call <a href="tel:911"><b>911</b></a> or <a href="tel:122"><b>122</b></a>. More numbers are in the red bar below.</div></div>
          <div class="row" style="margin-top:1rem"><a class="btn btn-ghost" href="#/r">Cancel</a><button class="btn btn-lg right" id="next" ${st.categoryId ? '' : 'disabled'}>Next ${Icon.next}</button></div></div>`);
        $$('input[name=cat]').forEach(r => r.onchange = () => {
          st.categoryId = r.value;
          $$('.choice').forEach(c => c.classList.toggle('selected', c.contains(r)));
          $('#next').disabled = false;
        });
        $('#next').onclick = () => { st.step = 2; draw(); };
      }

      function step2() {
        const c = cats.find(x => x.id === st.categoryId);
        el.innerHTML = shell(`<div class="card"><h2>Where is it?</h2>
          <p class="muted">We'll try to use your phone's location. <b>Drag the red pin</b> or tap the map to place it exactly where the problem is.</p>
          <div class="row" style="margin-bottom:.6rem"><button class="btn btn-outline btn-sm" id="gps">${Icon.locate} Use my current location</button>
          <span class="muted" style="font-size:.8rem">Blue dashed line = Barangay Talipapa${s.boundaryIsTemporary ? ' (temporary boundary)' : ''}</span></div>
          <div id="map" class="map"></div>
          <div id="geoStatus" class="geo-status geo-wait">${Icon.pin} Place the pin on the map.</div>
          <div id="dupHint"></div>
          <label class="field" style="margin-top:1rem"><span>Nearest landmark <small class="muted">(optional)</small></span><input type="text" id="landmark" maxlength="120" placeholder="e.g. beside the sari-sari store, near the basketball court" value="${esc(st.landmark)}"></label>
          <div class="row"><button class="btn btn-ghost" id="back">${Icon.back} Back</button><button class="btn btn-lg right" id="next" disabled>Next ${Icon.next}</button></div></div>`);
        mapCtx = baseMap($('#map'), { areas: true });
        // show nearby open reports of the same category so residents see if it's already reported
        nearbyLayer = L.layerGroup().addTo(mapCtx.map);
        all.filter(x => x.categoryId === st.categoryId && Algo.OPEN_STATUSES.includes(x.status) && !x.duplicateOf)
          .forEach(x => L.marker([x.lat, x.lng], { icon: catIcon(x.categoryId, true), interactive: true })
            .bindPopup(`<b>${esc(x.ref)}</b> · ${esc(x.status)}<br>${esc(x.description)}<br><small>Reported ${UI.ago(x.createdAt)}</small>`).addTo(nearbyLayer));

        const place = (lat, lng, source) => {
          st.lat = lat; st.lng = lng; st.source = source || 'pin';
          if (!marker) {
            marker = L.marker([lat, lng], { draggable: true, icon: bigPin(), zIndexOffset: 1000 }).addTo(mapCtx.map);
            marker.on('dragend', () => { const ll = marker.getLatLng(); place(ll.lat, ll.lng, 'pin'); });
          } else marker.setLatLng([lat, lng]);
          check();
        };
        marker = null;
        const check = () => {
          // Algorithm 1 — live geofence feedback
          const g = Algo.geofence(st.lat, st.lng, s.boundary, s.areas);
          st.geo = g;
          const box = $('#geoStatus');
          box.className = 'geo-status ' + (g.inside ? 'geo-ok' : 'geo-bad');
          box.innerHTML = g.inside ? `${Icon.checkCircle} ${esc(g.message)}` : `${Icon.xCircle} Outside Barangay Talipapa. Move the pin inside the blue boundary.`;
          $('#next').disabled = !g.inside;
          // Algorithm 2 — preview (final check runs again on submit)
          const dup = g.inside ? Algo.findLikelyDuplicate({ id: '_new', categoryId: st.categoryId, lat: st.lat, lng: st.lng, createdAt: new Date().toISOString() }, all, c) : null;
          const o = dup && all.find(x => x.id === dup.id);
          $('#dupHint').innerHTML = o ? `<div class="alert alert-warn" style="margin-top:.6rem">${Icon.info}<div><b>This may already be reported.</b> ${esc(o.ref)} (${esc(o.status)}) is ${Math.round(dup.distance)} m away, filed ${UI.ago(o.createdAt)}. You can still submit; staff will link the reports so it's handled once.</div></div>` : '';
        };
        if (st.lat != null) place(st.lat, st.lng, st.source);
        mapCtx.map.on('click', e => place(e.latlng.lat, e.latlng.lng, 'pin'));
        const useGps = async () => {
          $('#gps').disabled = true;
          try {
            const pos = await locate();
            place(pos.lat, pos.lng, 'gps');
            mapCtx.map.setView([pos.lat, pos.lng], 18);
            if (!st.geo.inside) toast('Your current location is outside Talipapa. Drag the pin to the problem spot.', 'err');
          } catch (e) {
            toast(e.message, 'err');
            if (st.lat == null) { const ctr = mapCtx.boundary.getBounds().getCenter(); place(ctr.lat, ctr.lng, 'pin'); }
          } finally { $('#gps') && ($('#gps').disabled = false); }
        };
        $('#gps').onclick = useGps;
        if (st.lat == null) useGps();
        $('#landmark').oninput = e => (st.landmark = e.target.value);
        $('#back').onclick = () => { st.step = 1; draw(); };
        $('#next').onclick = () => { st.step = 3; draw(); };
      }

      function step3() {
        el.innerHTML = shell(`<div class="card"><h2>Add a photo and short description</h2>
          <span class="label">Photo *</span>
          <label class="photo-drop ${st.photo ? 'hidden' : ''}" id="drop"><input type="file" accept="image/*" capture="environment" id="file">${Icon.camera}<div><b>Take a photo</b> or choose from gallery<br><small class="muted">A clear photo helps staff verify faster.</small></div></label>
          <div class="photo-preview ${st.photo ? '' : 'hidden'}" id="prev">${st.photo ? `<img class="photo" src="${st.photo}" alt="Photo preview">` : ''}<button class="btn btn-sm btn-red" id="rm">${Icon.x} Retake</button></div>
          <label class="field" style="margin-top:1rem"><span>Describe the concern *</span>
            <textarea id="desc" maxlength="500" placeholder="What's the problem? How long has it been there?">${esc(st.description)}</textarea>
            <span class="hint"><span id="cnt">${st.description.length}</span>/500 · at least 10 characters</span></label>
          <div class="row"><button class="btn btn-ghost" id="back">${Icon.back} Back</button><button class="btn btn-lg right" id="next">Review ${Icon.next}</button></div></div>`);
        $('#file').onchange = async e => {
          try {
            st.photo = await readPhoto(e.target.files[0]);
            $('#drop').classList.add('hidden'); $('#prev').classList.remove('hidden');
            $('#prev').insertAdjacentHTML('afterbegin', `<img class="photo" src="${st.photo}" alt="Photo preview">`);
          } catch (err) { toast(err.message, 'err'); }
        };
        $('#rm').onclick = () => { st.photo = null; $('#file').value = ''; $('#prev img') && $('#prev img').remove(); $('#prev').classList.add('hidden'); $('#drop').classList.remove('hidden'); };
        $('#desc').oninput = e => { st.description = e.target.value; $('#cnt').textContent = st.description.length; };
        $('#back').onclick = () => { st.step = 2; draw(); };
        $('#next').onclick = () => {
          if (!st.photo) return toast('Please add a photo.', 'err');
          if (st.description.trim().length < 10) { $('#desc').classList.add('invalid'); return toast('Description must be at least 10 characters.', 'err'); }
          st.step = 4; draw();
        };
      }

      function step4() {
        const c = cats.find(x => x.id === st.categoryId);
        el.innerHTML = shell(`<div class="card"><h2>Review your report</h2>
          <div class="grid grid-2">
            <img class="photo" src="${st.photo}" alt="">
            <div id="map" class="map short" style="height:auto;min-height:220px"></div>
          </div>
          <dl class="kv" style="margin-top:1rem">
            <dt>Category</dt><dd>${esc(c.name)}</dd>
            <dt>Location</dt><dd>${esc(st.geo.message)}<br><small class="muted">${st.lat.toFixed(6)}, ${st.lng.toFixed(6)} · ${st.source === 'gps' ? 'from phone GPS' : 'placed on map'}</small></dd>
            ${st.landmark ? `<dt>Landmark</dt><dd>${esc(st.landmark)}</dd>` : ''}
            <dt>Description</dt><dd style="font-weight:400">${esc(st.description)}</dd>
            <dt>Target time</dt><dd>${c.processingDays} working days after assignment</dd>
          </dl>
          <div class="row" style="margin-top:1rem"><button class="btn btn-ghost" id="back">${Icon.back} Edit</button>
          <button class="btn btn-gold btn-lg right" id="submit">${Icon.check} Submit report</button></div></div>`);
        mapCtx = baseMap($('#map'), { scroll: false });
        L.marker([st.lat, st.lng], { icon: bigPin() }).addTo(mapCtx.map);
        mapCtx.map.setView([st.lat, st.lng], 17);
        $('#back').onclick = () => { st.step = 3; draw(); };
        $('#submit').onclick = async () => {
          $('#submit').disabled = true;
          try {
            const r = await Store.submitConcern({ categoryId: st.categoryId, lat: st.lat, lng: st.lng, photo: st.photo, description: st.description, landmark: st.landmark, locationSource: st.source });
            const o = r.duplicateFlag && (await Store.getConcern(r.duplicateFlag.candidateId));
            if (mapCtx) { mapCtx.map.remove(); mapCtx = null; }
            el.innerHTML = `<main class="narrow"><div class="card" style="text-align:center">
              <div style="color:var(--green)">${Icon.checkCircle.replace('<svg ', '<svg width="64" height="64" ')}</div>
              <h1>Report submitted!</h1>
              <p>Your reference number is</p><p style="font-size:1.6rem;font-weight:800;color:var(--blue);letter-spacing:1px">${esc(r.ref)}</p>
              ${o ? `<div class="alert alert-warn" style="text-align:left;margin-bottom:1rem">${Icon.link}<div>A similar report (<b>${esc(o.ref)}</b>, ${esc(o.status)}) exists ${r.duplicateFlag.distanceM} m away. If staff confirm it's the same problem, your report will be linked to it and you'll be notified.</div></div>` : ''}
              <p class="muted">Barangay staff will verify it. You'll see every update in My Reports.</p>
              <div class="row" style="justify-content:center"><a class="btn btn-lg" href="#/r/c/${r.id}">Track this report</a><a class="btn btn-outline btn-lg" href="#/r">My Reports</a></div>
            </div></main>`;
          } catch (e) { toast(e.message, 'err'); $('#submit').disabled = false; }
        };
      }
      draw();
    }
  });

  /* ---------- Report detail ---------- */
  route('/r/c/:id', {
    roles: ['resident'], title: 'Report',
    async render(el, { id }, user) {
      const c = await Store.getConcern(id);
      if (c.residentId !== user.id) throw new Error('You can only view your own reports.');
      const orig = c.duplicateOf ? await Store.getConcern(c.duplicateOf) : null;
      el.innerHTML = `<main class="narrow">
        <a href="#/r" class="btn btn-ghost btn-sm" style="margin-bottom:.5rem">${Icon.back} My Reports</a>
        <div class="card">
          <div class="row" style="margin-bottom:.4rem">${catBadge(c.categoryId)}${statusPill(c.status)}${dueText(c)}</div>
          <h2 style="margin-bottom:.2rem">${esc(c.ref)}</h2>
          <p class="muted" style="font-size:.85rem">Filed ${fmtDateTime(c.createdAt)} · ${esc(areaName(c.areaId))}</p>
          ${progressBar(c.status)}<div class="progress-labels"><span>Submitted</span><span>Verified</span><span>Assigned</span><span>Working</span><span>Resolved</span><span>Closed</span></div>
          ${orig ? `<div class="alert alert-info" style="margin-top:1rem">${Icon.link}<div>This report was confirmed as the same problem as <b>${esc(orig.ref)}</b>, which is currently <b>${esc(orig.status)}</b>${orig.dueAt && Algo.OPEN_STATUSES.includes(orig.status) ? ` (due ${fmtDate(orig.dueAt)})` : ''}. ${orig.duplicateCount + 1} residents reported it.</div></div>` : ''}
          ${c.status === 'Rejected' && !orig ? `<div class="alert alert-danger" style="margin-top:1rem">${Icon.xCircle}<div><b>Not accepted:</b> ${esc(c.rejectedReason)}</div></div>` : ''}
        </div>
        <div class="grid grid-2" style="margin-top:1rem">
          <div class="card"><h3>Your photo</h3><img class="photo" src="${photoSrc(c.photo)}" alt=""><p style="margin-top:.75rem">${esc(c.description)}</p>${c.landmark ? `<p class="muted">Landmark: ${esc(c.landmark)}</p>` : ''}</div>
          <div class="card"><h3>Location</h3><div id="map" class="map short"></div></div>
        </div>
        ${c.resolution ? `<div class="card" style="margin-top:1rem"><h3 style="color:var(--green)">${Icon.checkCircle.replace('<svg ', '<svg width="20" height="20" style="vertical-align:-4px" ')} Resolution</h3>
          <div class="grid grid-2"><img class="photo" src="${photoSrc(c.resolution.photo)}" alt="Resolution photo"><div><p>${esc(c.resolution.note || 'Work completed.')}</p><p class="muted">Resolved ${fmtDateTime(c.resolvedAt)}<br>Photo taken ${c.resolution.distanceM} m from your pin.</p></div></div></div>` : ''}
        <div class="card" style="margin-top:1rem"><h3>History</h3>${await timelineHtml(c)}</div>
      </main>`;
      const m = baseMap($('#map'), { scroll: false });
      onLeave(() => m.map.remove());
      L.marker([c.lat, c.lng], { icon: catIcon(c.categoryId) }).addTo(m.map);
      if (c.resolution) L.marker([c.resolution.lat, c.resolution.lng], { icon: UI.dotIcon() }).bindTooltip('Resolution photo').addTo(m.map);
      m.map.setView([c.lat, c.lng], 17);
    }
  });
})();
