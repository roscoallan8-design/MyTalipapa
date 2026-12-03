/* Field Personnel module: assigned tasks (list + map), start work, resolve with geotagged photo */
(function () {
  'use strict';
  const { esc, $, $$, route, toast, photoSrc, readPhoto, locate, baseMap, catIcon, concernItem, statusPill, catBadge,
    areaName, fmtDate, fmtDateTime, timelineHtml, onLeave, dueText, bigPin, dotIcon } = UI;

  route('/f', {
    roles: ['field'], title: 'My Tasks',
    async render(el, p, user) {
      const all = (await Store.listConcerns()).filter(c => c.assignedTo === user.id);
      const open = all.filter(c => ['Assigned', 'In Progress'].includes(c.status)).sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
      const done = all.filter(c => ['Resolved', 'Closed'].includes(c.status)).sort((a, b) => new Date(b.resolvedAt) - new Date(a.resolvedAt)).slice(0, 10);
      const od = open.filter(c => Algo.isOverdue(c, Date.now())).length;
      let view = sessionStorage.getItem('fieldView') || 'list';
      el.innerHTML = `<main class="narrow">
        <div class="page-head"><div><h1>My tasks</h1><p>${open.length} open${od ? ` · <b style="color:var(--red)">${od} overdue</b>` : ''} · Team: ${(user.teams || []).map(t => esc(UI.catOf(t).short)).join(', ') || '—'}</p></div>
        <div class="chip-toggle"><button data-v="list">${Icon.list.replace('<svg ', '<svg width="14" height="14" style="vertical-align:-2px" ')} List</button><button data-v="map">${Icon.map.replace('<svg ', '<svg width="14" height="14" style="vertical-align:-2px" ')} Map</button></div></div>
        <div id="vList"><div class="list">${open.length ? open.map(c => concernItem(c, '#/f/c/' + c.id)).join('') : `<div class="empty card">${Icon.checkCircle}<p>No open tasks.</p></div>`}</div>
          ${done.length ? `<h2 style="margin-top:1.5rem">Recently completed</h2><div class="list">${done.map(c => concernItem(c, '#/f/c/' + c.id)).join('')}</div>` : ''}</div>
        <div id="vMap" class="hidden"><div id="map" class="map tall"></div></div></main>`;
      let m = null;
      onLeave(() => m && m.map.remove());
      const show = v => {
        view = v; sessionStorage.setItem('fieldView', v);
        $$('.chip-toggle button').forEach(b => b.classList.toggle('active', b.dataset.v === v));
        $('#vList').classList.toggle('hidden', v !== 'list');
        $('#vMap').classList.toggle('hidden', v !== 'map');
        if (v === 'map' && !m) {
          m = baseMap($('#map'), { areas: true });
          open.forEach(c => L.marker([c.lat, c.lng], { icon: catIcon(c.categoryId) })
            .bindPopup(`<b>${esc(c.ref)}</b> ${statusPill(c.status)}<br>${esc(c.description)}<br>${dueText(c)}<br><a href="#/f/c/${c.id}">Open task →</a>`).addTo(m.map));
          if (open.length) m.map.fitBounds(open.map(c => [c.lat, c.lng]), { padding: [40, 40], maxZoom: 17 });
        }
        if (m) setTimeout(() => m.map.invalidateSize(), 50);
      };
      $$('.chip-toggle button').forEach(b => b.onclick = () => show(b.dataset.v));
      show(view);
    }
  });

  route('/f/c/:id', {
    roles: ['field'], title: 'Task',
    async render(el, { id }, user) {
      const s = await Store.getSettings();
      const c = await Store.getConcern(id);
      if (c.assignedTo !== user.id) throw new Error('This task is not assigned to you.');
      const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`;
      el.innerHTML = `<main class="narrow">
        <a href="#/f" class="btn btn-ghost btn-sm" style="margin-bottom:.5rem">${Icon.back} My tasks</a>
        <div class="card">
          <div class="row" style="margin-bottom:.4rem">${catBadge(c.categoryId)}${statusPill(c.status)}${dueText(c)}</div>
          <h2 style="margin-bottom:.2rem">${esc(c.ref)}</h2>
          <p class="muted" style="font-size:.85rem">${esc(areaName(c.areaId))} · Due ${fmtDate(c.dueAt)}${c.landmark ? ' · ' + esc(c.landmark) : ''}</p>
          ${c.returnNote && c.status === 'In Progress' ? `<div class="alert alert-warn">${Icon.undo}<div><b>Returned by staff:</b> ${esc(c.returnNote)}</div></div>` : ''}
          <div id="map" class="map short"></div>
          <div class="row" style="margin-top:.6rem"><a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="${gmaps}">${Icon.navigate} Directions</a></div>
        </div>
        <div class="card" style="margin-top:1rem"><h3>Reported problem</h3><img class="photo" src="${photoSrc(c.photo)}" alt=""><p style="margin-top:.6rem">${esc(c.description)}</p></div>
        <div id="act" style="margin-top:1rem"></div>
        <div class="card" style="margin-top:1rem"><h3>History</h3>${await timelineHtml(c)}</div></main>`;
      const m = baseMap($('#map'), { scroll: false });
      L.marker([c.lat, c.lng], { icon: catIcon(c.categoryId) }).addTo(m.map);
      m.map.setView([c.lat, c.lng], 17);
      let rm = null;
      onLeave(() => { m.map.remove(); rm && rm.map.remove(); });

      const act = $('#act');
      if (c.status === 'Assigned') {
        act.innerHTML = `<button class="btn btn-gold btn-lg btn-block" id="start">${Icon.play} Start work</button>`;
        $('#start').onclick = async () => { try { await Store.startWork(id); toast('Marked as In Progress.', 'ok'); UI.router(); } catch (e) { toast(e.message, 'err'); } };
      } else if (c.status === 'In Progress') {
        const r = { photo: null, lat: null, lng: null, source: null };
        act.innerHTML = `<div class="card" style="border:2px solid var(--green)"><h3>Mark as resolved</h3>
          <p class="muted">Take a photo of the finished work <b>at the site</b>. Your location is saved with the photo.</p>
          <label class="photo-drop" id="drop"><input type="file" accept="image/*" capture="environment" id="file">${Icon.camera}<div><b>Take resolution photo</b></div></label>
          <div id="prev" class="hidden"></div>
          <div id="locBox" class="geo-status geo-wait">${Icon.pin} Location will be captured with the photo.</div>
          <div id="manual" class="hidden"><p class="muted" style="font-size:.85rem;margin:.6rem 0 .4rem">Couldn't read GPS. Tap the map where the photo was taken:</p><div id="rmap" class="map short"></div></div>
          <label class="field" style="margin-top:1rem"><span>Notes <small class="muted">(optional)</small></span><textarea id="note" maxlength="300" placeholder="e.g. Collected 6 sacks; area swept."></textarea></label>
          <button class="btn btn-green btn-lg btn-block" id="resolve" disabled>${Icon.check} Submit resolution</button></div>`;
        const refresh = () => {
          $('#resolve').disabled = !(r.photo && r.lat != null);
          if (r.lat != null) {
            const d = Math.round(Algo.haversine(c.lat, c.lng, r.lat, r.lng));
            const ok = d <= s.resolutionMaxDistanceM;
            $('#locBox').className = 'geo-status ' + (ok ? 'geo-ok' : 'geo-bad');
            $('#locBox').innerHTML = (ok ? Icon.checkCircle : Icon.alert) + ` Photo location is ${d} m from the reported pin${r.source === 'manual' ? ' (set manually)' : ''}${ok ? '.' : '. Staff will double-check.'}`;
          }
        };
        const manualPick = () => {
          $('#manual').classList.remove('hidden');
          if (rm) return;
          rm = baseMap($('#rmap'));
          L.marker([c.lat, c.lng], { icon: catIcon(c.categoryId, true) }).addTo(rm.map);
          rm.map.setView([c.lat, c.lng], 18);
          let mk = null;
          rm.map.on('click', e => {
            r.lat = e.latlng.lat; r.lng = e.latlng.lng; r.source = 'manual';
            mk ? mk.setLatLng(e.latlng) : (mk = L.marker(e.latlng, { icon: dotIcon() }).addTo(rm.map));
            refresh();
          });
        };
        $('#file').onchange = async e => {
          try {
            r.photo = await readPhoto(e.target.files[0]);
            $('#drop').classList.add('hidden');
            $('#prev').classList.remove('hidden');
            $('#prev').innerHTML = `<img class="photo" src="${r.photo}" alt="Resolution photo">`;
            $('#locBox').innerHTML = `${Icon.locate} Reading your location…`;
            try {
              const pos = await locate();
              Object.assign(r, { lat: pos.lat, lng: pos.lng, source: 'gps' });
            } catch (err) { toast(err.message, 'err'); manualPick(); $('#locBox').className = 'geo-status geo-bad'; $('#locBox').innerHTML = `${Icon.alert} GPS unavailable. Set the location on the map below.`; }
            refresh();
          } catch (err) { toast(err.message, 'err'); }
        };
        $('#resolve').onclick = async () => {
          $('#resolve').disabled = true;
          try { await Store.resolve(id, { photo: r.photo, lat: r.lat, lng: r.lng, note: $('#note').value.trim() + (r.source === 'manual' ? ' [location set manually]' : '') }); toast('Resolution submitted. Staff will review it.', 'ok'); UI.router(); }
          catch (e) { toast(e.message, 'err'); $('#resolve').disabled = false; }
        };
      } else if (c.resolution) {
        act.innerHTML = `<div class="card"><h3 style="color:var(--green)">Resolution submitted</h3><img class="photo" src="${photoSrc(c.resolution.photo)}" alt=""><p class="muted" style="margin-top:.5rem">${fmtDateTime(c.resolvedAt)} · ${c.resolution.distanceM} m from pin</p></div>`;
      }
    }
  });
})();
