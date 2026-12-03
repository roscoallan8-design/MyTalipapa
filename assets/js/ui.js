/* =========================================================
   MyTalipapa — UI core: router, layout, ribbon, helpers, maps
   ========================================================= */
(function (global) {
  'use strict';

  /* ---------- tiny helpers ---------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const fmtDate = d => d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
  const fmtDateTime = d => d ? new Date(d).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
  function ago(d) {
    const s = (Date.now() - new Date(d)) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' hr ago';
    const days = Math.floor(s / 86400);
    return days === 1 ? 'yesterday' : days + ' days ago';
  }
  function dueText(c) {
    if (!c.dueAt) return '';
    const days = Math.ceil((new Date(c.dueAt) - Date.now()) / 86400000);
    if (Algo.isOverdue(c, Date.now())) return `<span class="pill pill-red">${Icon.clock} Overdue ${Math.abs(days) || ''}${Math.abs(days) ? 'd' : ''}</span>`;
    if (!Algo.OPEN_STATUSES.includes(c.status)) return '';
    return `<span class="pill pill-outline">${Icon.clock} Due ${days <= 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + days + 'd'}</span>`;
  }
  const statusPill = s => `<span class="pill st-${s.replace(/\s/g, '')}">${esc(s)}</span>`;
  function prioPill(score) {
    const cls = score >= 40 ? 'prio-high' : score >= 25 ? 'prio-med' : 'prio-low';
    return `<span class="pill prio ${cls}" title="Priority score">P ${score}</span>`;
  }
  const areaName = id => { const a = Store.settingsSync().areas.find(x => x.id === id); return a ? a.name : 'No area'; };
  const catOf = id => Store.settingsSync().categories.find(c => c.id === id) || { name: id, short: id, color: '#64748B', icon: 'info' };
  function catBadge(id) {
    const c = catOf(id);
    return `<span class="pill" style="background:${c.color}1A;color:${c.color}">${Icon[c.icon] || ''}${esc(c.short)}</span>`;
  }
  function priority(c) {
    const s = Store.settingsSync();
    return Algo.priorityScore(c, catOf(c.categoryId), s.weights, Date.now());
  }

  /* ---------- placeholder photos (sample data has no real pictures) ---------- */
  const phCache = {};
  function photoSrc(src) {
    if (!src) return '';
    if (!String(src).startsWith('placeholder:')) return src;
    const key = src.slice(12);
    if (phCache[key]) return phCache[key];
    let color = '#1B3FA0', icon = Icon.camera, label = 'Sample photo';
    if (key === 'done') { color = '#2E7D32'; icon = Icon.checkCircle; label = 'Sample resolution photo'; }
    else if (key === 'qcid') { color = '#1B3FA0'; icon = Icon.idcard; label = 'Sample QC ID photo'; }
    else { const c = catOf(key); color = c.color; icon = Icon[c.icon] || icon; }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#0C2161"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><g transform="translate(160 90) scale(3.3)" color="#fff" opacity=".9">${icon.replace('<svg ', '<svg width="24" height="24" ')}</g><text x="200" y="250" text-anchor="middle" font-family="Arial" font-size="18" fill="#fff" opacity=".85">${label}</text></svg>`;
    return (phCache[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }

  /** Resize an uploaded image to keep storage small (max 900px, JPEG 0.72). */
  function readPhoto(file, max = 900) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('No file selected.'));
      if (!/^image\//.test(file.type)) return reject(new Error('Please choose an image file (JPG or PNG).'));
      if (file.size > 10 * 1024 * 1024) return reject(new Error('Photo is larger than 10 MB.'));
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('Could not read the photo.'));
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          const k = Math.min(1, max / Math.max(img.width, img.height));
          const cv = document.createElement('canvas');
          cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL('image/jpeg', 0.72));
        };
        img.onerror = () => reject(new Error('That image could not be opened.'));
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  /** Browser Geolocation API wrapper. */
  function locate(opts = {}) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('This browser cannot read your location.'));
      navigator.geolocation.getCurrentPosition(
        p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
        e => reject(new Error(e.code === 1 ? 'Location permission was denied. You can still drag the pin.' : 'Could not get your location. You can still drag the pin.')),
        Object.assign({ enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }, opts)
      );
    });
  }

  /* ---------- toast / modal ---------- */
  function toast(msg, type = '') {
    let box = $('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast ' + type; t.textContent = msg; t.setAttribute('role', 'status');
    box.appendChild(t);
    setTimeout(() => t.remove(), 4200);
  }
  function modal({ title, body, actions = [], onOpen }) {
    return new Promise(resolve => {
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="card-head"><h3>${esc(title)}</h3><button class="icon-btn" data-x aria-label="Close" style="color:var(--muted)">${Icon.x}</button></div>
        <div class="card-body">${body}</div>
        <div class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.cls || 'btn-outline'}" data-i="${i}">${a.label}</button>`).join('')}</div></div>`;
      document.body.appendChild(back);
      const close = v => { back.remove(); resolve(v); };
      back.addEventListener('click', async e => {
        if (e.target === back || e.target.closest('[data-x]')) return close(null);
        const b = e.target.closest('[data-i]');
        if (!b) return;
        const a = actions[+b.dataset.i];
        if (a.onClick) { const r = await a.onClick(back); if (r === false) return; close(r === undefined ? a.value : r); }
        else close(a.value);
      });
      if (onOpen) onOpen(back);
    });
  }
  const confirmBox = (title, text, label = 'Confirm', cls = 'btn') =>
    modal({ title, body: `<p>${text}</p>`, actions: [{ label: 'Cancel', cls: 'btn-ghost', value: false }, { label, cls, value: true }] });

  /* ---------- Maps (Leaflet + OpenStreetMap) ---------- */
  function baseMap(el, opts = {}) {
    const s = Store.settingsSync();
    const map = L.map(el, { zoomControl: true, scrollWheelZoom: opts.scroll !== false, attributionControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    const boundary = L.polygon(s.boundary, { color: '#1B3FA0', weight: 3, fillColor: '#1B3FA0', fillOpacity: opts.fill === false ? 0 : 0.05, dashArray: s.boundaryIsTemporary ? '8 6' : null, interactive: false }).addTo(map);
    let areaLayer = null;
    if (opts.areas) {
      areaLayer = L.layerGroup(s.areas.map(a => L.polygon(a.polygon, { color: '#C9940A', weight: 1.5, fill: false, dashArray: '3 5', interactive: false })
        .bindTooltip(a.name, { permanent: true, direction: 'center', className: 'area-label' }))).addTo(map);
    }
    map.fitBounds(boundary.getBounds(), { padding: [12, 12] });
    setTimeout(() => map.invalidateSize(), 60);
    return { map, boundary, areaLayer };
  }
  function catIcon(catId, faded) {
    const c = catOf(catId);
    return L.divIcon({ className: '', html: `<div class="cat-marker ${faded ? 'faded' : ''}" style="background:${c.color}">${Icon[c.icon]}</div>`, iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28] });
  }
  const bigPin = () => L.divIcon({ className: '', html: '<div class="pin-big"></div>', iconSize: [42, 42], iconAnchor: [21, 42] });
  const dotIcon = (color = '#16A34A') => L.divIcon({ className: '', html: `<div style="width:16px;height:16px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });

  /* ---------- Emergency ribbon ---------- */
  function ribbonHtml() {
    const hl = Store.settingsSync().hotlines;
    const quick = hl.filter(h => !h.placeholder).slice(0, 7);
    return `<div class="ribbon" id="ribbon">
      <div class="ribbon-panel" id="ribbonPanel"><div class="inner">
        <div class="row between" style="margin-bottom:.75rem"><h3 style="margin:0;color:var(--red)">Emergency hotlines</h3>
        <span class="muted" style="font-size:.85rem">MyTalipapa does <b>not</b> handle emergencies. Tap a number to call.</span></div>
        ${hotlineGrid()}
      </div></div>
      <div class="ribbon-bar">
        <span class="lbl">${Icon.siren}<span>Emergency?</span></span>
        <div class="ribbon-nums">${quick.map(h => `<a href="tel:${tel(h.number)}">${esc(shortName(h))}<b>${esc(h.number)}</b></a>`).join('')}</div>
        <button class="ribbon-toggle" id="ribbonToggle" aria-expanded="false" aria-controls="ribbonPanel">All hotlines ▲</button>
      </div></div>`;
  }
  const shortName = h => ({ h911: 'Emergency', hqc: 'QC Helpline', hdrrmo: 'QC DRRMO', hmmda: 'MMDA', hpnp: 'PNP', hbfp: 'BFP', hprc: 'Red Cross' }[h.id] || h.name);
  const tel = n => String(n).replace(/[^\d+]/g, '');
  function hotlineGrid() {
    return `<div class="hotline-grid">${Store.settingsSync().hotlines.map(h => {
      const callable = !h.placeholder && tel(h.number);
      const tag = callable ? `a href="tel:${tel(h.number)}"` : 'div';
      return `<${tag} class="hotline ${h.primary ? 'primary' : ''}">
        <span class="ico">${h.id === 'hbfp' ? Icon.flame : h.id === 'hbrgy' ? Icon.home : Icon.phone}</span>
        <span><span class="name">${esc(h.name)}</span><br><span class="num ${String(h.number).length > 9 ? 'small' : ''}">${esc(h.number)}</span>
        ${h.alt ? `<br><span class="desc">Alt: ${esc(h.alt)}</span>` : ''}<br><span class="desc">${esc(h.desc || '')}</span></span>
      </${callable ? 'a' : 'div'}>`;
    }).join('')}</div>`;
  }
  function bindRibbon() {
    const r = $('#ribbon'); if (!r) return;
    $('#ribbonToggle').onclick = () => {
      const open = r.classList.toggle('open');
      $('#ribbonToggle').textContent = open ? 'Close ▼' : 'All hotlines ▲';
      $('#ribbonToggle').setAttribute('aria-expanded', open);
    };
  }

  /* ---------- Navigation per role (RBAC) ---------- */
  const NAV = {
    resident: [['#/r', 'home', 'My Reports'], ['#/r/new', 'plus', 'Report a Concern'], ['#/hotlines', 'phone', 'Hotlines']],
    staff: [['#/s', 'inbox', 'Concerns'], ['#/s/accounts', 'idcard', 'Resident Accounts'], ['#/s/map', 'map', 'Map'], ['#/activity', 'history', 'Activity']],
    field: [['#/f', 'list', 'My Tasks'], ['#/hotlines', 'phone', 'Hotlines']],
    official: [['#/o', 'chart', 'Dashboard'], ['#/o/hotspots', 'flame', 'Hotspot Map'], ['#/o/reports', 'printer', 'Reports'], ['#/activity', 'history', 'Activity']],
    admin: [['#/a/users', 'users', 'Users & Roles'], ['#/a/settings', 'settings', 'Settings'], ['#/a/map', 'map', 'Boundary & Areas'], ['#/o/hotspots', 'flame', 'Hotspot Map'], ['#/activity', 'history', 'Activity']]
  };
  const HOME = { resident: '#/r', staff: '#/s', field: '#/f', official: '#/o', admin: '#/a/users' };
  const ROLE_LABEL = { resident: 'Resident', staff: 'Staff', field: 'Field', official: 'Official', admin: 'Admin' };

  async function header(user, counts = {}) {
    let right;
    if (user) {
      const notes = await Store.myNotifications();
      const unread = notes.filter(n => !n.read).length;
      right = `<button class="icon-btn" id="bellBtn" aria-label="Notifications" style="position:relative">${Icon.inbox}${unread ? `<span style="position:absolute;top:2px;right:2px;background:var(--gold);color:var(--blue-900);font-size:.65rem;font-weight:800;border-radius:999px;min-width:16px;height:16px;display:grid;place-items:center">${unread}</span>` : ''}</button>
        <div class="user-chip"><span class="uname">${esc(user.name)}</span><span class="role">${ROLE_LABEL[user.role]}</span>
        <button class="icon-btn" id="logoutBtn" aria-label="Log out" title="Log out">${Icon.logout}</button></div>`;
    } else {
      right = `<a class="btn btn-sm btn-ghost" style="color:#fff" href="#/login">Log in</a><a class="btn btn-sm btn-gold" href="#/register">Register</a>`;
    }
    const nav = user ? `<nav class="subnav" aria-label="Main"><div class="subnav-inner">${NAV[user.role].map(([href, ic, label]) =>
      `<a href="${href}" data-nav="${href}">${Icon[ic]}${label}${counts[href] ? `<span class="count">${counts[href]}</span>` : ''}</a>`).join('')}</div></nav>` : '';
    return `<header class="topbar"><div class="topbar-inner">
      <a class="brand" href="${user ? HOME[user.role] : '#/'}"><img src="assets/img/seal.svg" alt="Barangay Talipapa seal">
      <span><span class="brand-name">My<span>Talipapa</span></span><span class="brand-sub">Barangay Talipapa, Quezon City · Community Concern Reporting</span></span></a>
      <span class="spacer"></span>${right}</div></header>${nav}`;
  }

  async function showNotifications() {
    const notes = await Store.myNotifications();
    await Store.markNotificationsRead();
    const user = Store.currentUser();
    const link = n => user.role === 'resident' ? `#/r/c/${n.concernId}` : user.role === 'field' ? `#/f/c/${n.concernId}` : `#/s/c/${n.concernId}`;
    await modal({
      title: 'Notifications',
      body: notes.length ? `<div class="list">${notes.slice(0, 20).map(n => `<a class="item" href="${link(n)}" onclick="document.querySelector('.modal-back').remove()"><div class="body"><div style="font-weight:${n.read ? 400 : 700}">${esc(n.text)}</div><div class="meta">${ago(n.at)}</div></div></a>`).join('')}</div>`
        : `<div class="empty">${Icon.inbox}<p>No notifications yet.</p></div>`,
      actions: [{ label: 'Close', cls: 'btn' }]
    });
    router();
  }

  /* ---------- Router ---------- */
  const routes = [];
  function route(pattern, opts) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    routes.push({ pattern, re, keys, ...opts });
  }
  let cleanup = [];
  function onLeave(fn) { cleanup.push(fn); }

  async function router() {
    cleanup.forEach(fn => { try { fn(); } catch (e) {} });
    cleanup = [];
    const hash = location.hash.replace(/^#/, '') || '/';
    const user = Store.currentUser();
    let match = null, params = {};
    for (const r of routes) {
      const m = hash.match(r.re);
      if (m) { match = r; r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1]))); break; }
    }
    if (!match) { location.hash = user ? HOME[user.role] : '#/'; return; }
    if (match.roles && (!user || !match.roles.includes(user.role))) {
      if (!user) { sessionStorage.setItem('afterLogin', location.hash); location.hash = '#/login'; }
      else { toast('That page is not available for your role.', 'err'); location.hash = HOME[user.role]; }
      return;
    }
    if (match.guestOnly && user) { location.hash = HOME[user.role]; return; }

    const app = $('#app');
    const counts = user && match.counts !== false ? await navCounts(user) : {};
    const ribbon = match.ribbon !== false;
    document.body.classList.toggle('has-ribbon', ribbon);
    app.innerHTML = (await header(user, counts)) + `<div id="view"></div>` + (ribbon ? ribbonHtml() : '');
    // highlight the nav item with the longest matching prefix
    const cur = '#' + hash;
    let best = null;
    $$('.subnav a').forEach(a => {
      const href = a.dataset.nav;
      if ((cur === href || cur.startsWith(href + '/')) && (!best || href.length > best.dataset.nav.length)) best = a;
    });
    if (best) best.classList.add('active');
    if (user) {
      $('#logoutBtn').onclick = async () => { await Store.logout(); toast('You have been logged out.'); location.hash = '#/'; };
      $('#bellBtn').onclick = showNotifications;
    }
    bindRibbon();
    document.title = (match.title ? match.title + ' · ' : '') + 'MyTalipapa';
    try {
      await match.render($('#view'), params, user);
    } catch (e) {
      console.error(e);
      $('#view').innerHTML = `<main class="narrow"><div class="alert alert-danger">${Icon.alert}<div>${esc(e.message)}</div></div></main>`;
    }
    window.scrollTo(0, 0);
  }

  async function navCounts(user) {
    if (user.role === 'staff') {
      const cs = await Store.listConcerns();
      const pend = (await Store.listUsers({ role: 'resident', status: 'pending' })).length;
      const n = cs.filter(c => c.status === 'Submitted' || c.status === 'Verified' || c.status === 'Resolved').length;
      return { '#/s': n, '#/s/accounts': pend };
    }
    if (user.role === 'field') {
      const cs = await Store.listConcerns();
      return { '#/f': cs.filter(c => c.assignedTo === user.id && ['Assigned', 'In Progress'].includes(c.status)).length };
    }
    return {};
  }

  /* ---------- Shared concern widgets ---------- */
  const FLOW = ['Submitted', 'Verified', 'Assigned', 'In Progress', 'Resolved', 'Closed'];
  function progressBar(status) {
    if (status === 'Rejected') return '';
    const idx = FLOW.indexOf(status);
    let html = '<div class="progress">';
    FLOW.forEach((s, i) => {
      if (i) html += `<span class="ln ${i <= idx ? 'on' : ''}"></span>`;
      html += `<span class="dot ${i < idx ? 'on' : ''} ${i === idx ? 'cur' : ''}" title="${s}"></span>`;
    });
    return html + '</div>';
  }
  function concernItem(c, href, extra = '') {
    const overdue = Algo.isOverdue(c, Date.now());
    return `<a class="item ${overdue ? 'overdue' : ''}" href="${href}">
      <img class="thumb" src="${photoSrc(c.photo)}" alt="">
      <div class="body">
        <div class="row" style="gap:.4rem;margin-bottom:.15rem">${catBadge(c.categoryId)}${statusPill(c.status)}${extra}</div>
        <div class="title">${esc(c.description)}</div>
        <div class="meta"><span>${esc(c.ref)}</span><span>· ${esc(areaName(c.areaId))}</span><span>· ${ago(c.createdAt)}</span>${dueText(c)}</div>
      </div><span style="color:var(--muted);width:20px">${Icon.next}</span></a>`;
  }
  async function timelineHtml(c) {
    const acts = (await Store.listActivity()).filter(a => a.entityId === c.id).reverse();
    const color = a => ({ Resolved: 'green', Closed: 'green', Rejected: 'red', 'Duplicate confirmed': 'red', Assigned: 'gold', 'In Progress': 'gold' }[a] || '');
    return `<ul class="timeline">${acts.map(a => `<li class="${color(a.action)}"><b>${esc(a.action)}</b> — ${esc(a.details || '')}<div class="when">${fmtDateTime(a.at)} · ${esc(Store.userName(a.userId))}</div></li>`).join('')}</ul>`;
  }

  global.UI = {
    esc, $, $$, fmtDate, fmtDateTime, ago, dueText, statusPill, prioPill, catBadge, catOf, areaName, priority,
    photoSrc, readPhoto, locate, toast, modal, confirmBox, baseMap, catIcon, bigPin, dotIcon, hotlineGrid,
    route, router, onLeave, HOME, FLOW, progressBar, concernItem, timelineHtml, tel
  };
})(window);
