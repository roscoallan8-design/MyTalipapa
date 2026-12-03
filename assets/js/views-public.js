/* Public pages: landing, hotlines, login, register */
(function () {
  'use strict';
  const { esc, $, $$, route, toast, hotlineGrid, readPhoto, HOME } = UI;

  /* ---------- Landing ---------- */
  route('/', {
    ribbon: false, title: 'Home',
    async render(el, p, user) {
      const s = await Store.getSettings();
      el.innerHTML = `
      <div class="emergency-strip"><div class="inner">${Icon.siren}
        <span>Emergency? Do not use this site. Call <a href="tel:911"><b>911</b></a> or QC Helpline <a href="tel:122"><b>122</b></a>.</span>
        <a href="#hotlines" class="right" style="font-weight:800">See all hotlines ↓</a></div></div>
      <section class="hero"><div class="hero-inner">
        <div>
          <span class="pill pill-gold" style="margin-bottom:.75rem">Barangay Talipapa · Quezon City</span>
          <h1>See a problem in your street? <em>Report it in under a minute.</em></h1>
          <p class="lead">Pin it on the map, attach a photo, and follow it until the barangay fixes it. No app to install, just your phone's browser.</p>
          <div class="cta">
            <a class="btn btn-gold btn-lg" href="${user ? (user.role === 'resident' ? '#/r/new' : HOME[user.role]) : '#/login'}">${Icon.camera} Report a Concern</a>
            ${user ? `<a class="btn btn-outline btn-lg" href="${HOME[user.role]}">Go to my dashboard</a>`
                   : `<a class="btn btn-outline btn-lg" href="#/register">${Icon.user} Create an account</a>`}
          </div>
        </div>
        <img class="seal-big" src="assets/img/seal.svg" alt="Barangay Talipapa seal">
      </div></section>

      <section class="section">
        <div class="section-title"><h2>What can I report?</h2><div class="bar"></div></div>
        <div class="grid grid-4">${s.categories.filter(c => c.active).map(c => `
          <div class="card cat-card"><div class="ico" style="background:${c.color}">${Icon[c.icon]}</div>
          <h3>${esc(c.name)}</h3><p class="muted" style="font-size:.88rem">${esc(c.examples)}</p>
          <small>Target: within <b>${c.processingDays}</b> working days</small></div>`).join('')}
        </div>
      </section>

      <section class="section" style="padding-top:0">
        <div class="section-title"><h2>How it works</h2><div class="bar"></div></div>
        <div class="grid grid-3 how">
          <div class="card"><h3>${Icon.pin.replace('<svg ', '<svg width="22" height="22" style="vertical-align:-4px;color:var(--blue)" ')} Pin &amp; snap</h3><p class="muted">Choose a category, drop the pin where the problem is, and take a photo.</p></div>
          <div class="card"><h3>${Icon.shield.replace('<svg ', '<svg width="22" height="22" style="vertical-align:-4px;color:var(--blue)" ')} Barangay verifies</h3><p class="muted">Staff check it, link duplicates, and assign the right personnel with a due date.</p></div>
          <div class="card"><h3>${Icon.checkCircle.replace('<svg ', '<svg width="22" height="22" style="vertical-align:-4px;color:var(--green)" ')} Track until fixed</h3><p class="muted">See every status change. Field personnel upload a photo when the work is done.</p></div>
        </div>
      </section>

      <section class="section" id="hotlines" style="padding-top:0">
        <div class="section-title"><h2 style="color:var(--red)">Emergency Hotlines</h2><div class="bar" style="background:var(--red)"></div>
        <p class="muted" style="margin-top:.5rem">Fires, crimes, accidents and medical emergencies are <b>not</b> handled by MyTalipapa. Call these numbers instead.</p></div>
        ${hotlineGrid()}
      </section>
      <footer class="site">
        <img src="assets/img/seal.svg" alt="" width="36" height="36" style="vertical-align:middle"> MyTalipapa · Barangay Talipapa, Quezon City<br>
        Personal data is handled under the Data Privacy Act of 2012 (RA 10173).<br>
        <span class="demo-note" style="display:inline-block;margin-top:.5rem">Prototype · sample data only · <a href="#" id="resetDemo">Reset demo data</a></span>
      </footer>`;
      $('#resetDemo').onclick = e => { e.preventDefault(); Store.reset(); toast('Demo data reset.', 'ok'); UI.router(); };
      $('a[href="#hotlines"]').onclick = e => { e.preventDefault(); $('#hotlines').scrollIntoView({ behavior: 'smooth' }); };
    }
  });

  /* ---------- Hotlines page ---------- */
  route('/hotlines', {
    title: 'Emergency Hotlines',
    async render(el) {
      el.innerHTML = `<main><div class="page-head"><div><h1 style="color:var(--red)">Emergency Hotlines</h1>
        <p>MyTalipapa is for routine barangay services only. For emergencies, call:</p></div></div>
        ${hotlineGrid()}
        <div class="alert alert-info" style="margin-top:1rem">${Icon.info}<div>Numbers are from the national e-Hotlines directory and the Quezon City government site. The barangay administrator can update them under Settings.</div></div></main>`;
    }
  });

  /* ---------- Login ---------- */
  const DEMO = [
    ['resident', 'Resident', 'Juan Dela Cruz', 'home'], ['staff', 'Barangay Staff', 'Maria Santos', 'inbox'],
    ['field1', 'Field Personnel', 'Jose Reyes · Garbage/Pothole', 'list'], ['field2', 'Field Personnel', 'Ramon Cruz · Fogging/Tree', 'list'],
    ['official', 'Barangay Official', 'Hon. Ana Villanueva', 'chart'], ['admin', 'Administrator', 'System admin', 'settings']
  ];
  route('/login', {
    guestOnly: true, title: 'Log in',
    async render(el) {
      el.innerHTML = `<main class="narrow"><div class="grid" style="max-width:460px;margin:0 auto">
        <div class="card">
          <div style="text-align:center;margin-bottom:1rem"><img src="assets/img/seal.svg" alt="" width="72" height="72"><h1 style="margin-top:.5rem">Log in to MyTalipapa</h1></div>
          <form id="loginForm" novalidate>
            <label class="field"><span>Username</span><input type="text" name="username" autocomplete="username" required></label>
            <label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" required></label>
            <div id="loginErr"></div>
            <button class="btn btn-block btn-lg" type="submit">Log in</button>
          </form>
          <p style="text-align:center;margin:1rem 0 0" class="muted">No account yet? <a href="#/register"><b>Register as a resident</b></a></p>
        </div>
        <div class="card">
          <h3>Demo accounts <span class="pill pill-gold">Prototype</span></h3>
          <p class="muted" style="font-size:.88rem">Tap one to sign in. Password for all: <code>demo123</code></p>
          <div class="list">${DEMO.map(([u, role, who, ic]) => `<button class="item" data-demo="${u}" style="cursor:pointer;text-align:left;font:inherit">
            <span style="color:var(--blue);width:24px">${Icon[ic]}</span><div class="body"><div class="title">${role}</div><div class="meta">${esc(who)} · <code>${u}</code></div></div><span style="color:var(--muted);width:20px">${Icon.next}</span></button>`).join('')}</div>
        </div></div></main>`;
      const go = async (u, pw) => {
        try {
          const user = await Store.login(u, pw);
          toast('Welcome, ' + (user.name.split(' ').find(w => !w.endsWith('.')) || user.name) + '!', 'ok');
          const after = sessionStorage.getItem('afterLogin'); sessionStorage.removeItem('afterLogin');
          location.hash = after && after !== '#/login' ? after : HOME[user.role];
        } catch (e) { $('#loginErr').innerHTML = `<div class="alert alert-danger" style="margin-bottom:.9rem">${Icon.alert}<div>${esc(e.message)}</div></div>`; }
      };
      $('#loginForm').onsubmit = e => { e.preventDefault(); const f = e.target; go(f.username.value, f.password.value); };
      $$('[data-demo]').forEach(b => (b.onclick = () => go(b.dataset.demo, 'demo123')));
    }
  });

  /* ---------- Register (resident) ---------- */
  route('/register', {
    guestOnly: true, title: 'Register',
    async render(el) {
      const s = await Store.getSettings();
      let idPhoto = null;
      el.innerHTML = `<main class="narrow"><div class="card">
        <h1>Create a resident account</h1>
        <p class="muted">Barangay staff will verify your account before you can submit reports. This usually takes 1–2 working days.</p>
        <form id="regForm" novalidate>
          <h3 style="margin-top:1rem">1. Your details</h3>
          <div class="grid grid-2">
            <label class="field"><span>Full name *</span><input type="text" name="name" autocomplete="name" placeholder="Juan Dela Cruz"></label>
            <label class="field"><span>Mobile number *</span><input type="tel" name="contact" inputmode="numeric" placeholder="09XXXXXXXXX" maxlength="11"></label>
          </div>
          <label class="field"><span>House no. &amp; street *</span><input type="text" name="address" autocomplete="street-address" placeholder="12 Sampaguita St."></label>
          <label class="field"><span>Area *</span><select name="areaId"><option value="">Select your area…</option>${s.areas.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}<option value="unknown">I'm not sure</option></select>
            <span class="hint">Areas are temporary until the barangay provides the official area map.</span></label>

          <h3 style="margin-top:.5rem">2. How should we verify you?</h3>
          <div class="choice-grid" style="margin-bottom:1rem">
            <label class="choice"><input type="radio" name="verifyMethod" value="qcid"><span class="ico" style="background:var(--blue)">${Icon.idcard}</span>
              <span><strong>Upload my QC ID</strong><small class="muted">Take a clear photo of your Quezon City ID (QCitizen ID).</small></span></label>
            <label class="choice"><input type="radio" name="verifyMethod" value="details"><span class="ico" style="background:var(--gold-600)">${Icon.user}</span>
              <span><strong>Verify with my details</strong><small class="muted">Staff will check your name, address and number. You can add your RBI number.</small></span></label>
          </div>
          <div id="vQcid" class="hidden">
            <label class="photo-drop" id="idDrop"><input type="file" accept="image/*" capture="environment" id="idFile">${Icon.camera}<div><b>Take or choose a photo of your QC ID</b><br><small class="muted">JPG or PNG, up to 10 MB</small></div></label>
            <div id="idPreview" class="photo-preview hidden" style="max-width:360px"></div>
          </div>
          <div id="vDetails" class="hidden">
            <label class="field"><span>Registered Barangay Inhabitant (RBI) number <small class="muted">(optional)</small></span><input type="text" name="rbiNo" placeholder="e.g. RBI-164-00000"></label>
          </div>

          <h3 style="margin-top:.5rem">3. Log-in details</h3>
          <div class="grid grid-2">
            <label class="field"><span>Username *</span><input type="text" name="username" autocomplete="username" placeholder="juandc"></label>
            <label class="field"><span>Password *</span><input type="password" name="password" autocomplete="new-password"><span class="hint">At least 8 characters.</span></label>
          </div>
          <label class="check field"><input type="checkbox" name="consent"><span>I agree that Barangay Talipapa may collect and use my personal information and report locations to process my concerns, under the Data Privacy Act of 2012.</span></label>
          <div id="regErr"></div>
          <button class="btn btn-gold btn-lg btn-block" type="submit">Submit registration</button>
        </form></div></main>`;

      const form = $('#regForm');
      $$('input[name=verifyMethod]').forEach(r => r.onchange = () => {
        $('#vQcid').classList.toggle('hidden', r.value !== 'qcid' || !r.checked);
        $('#vDetails').classList.toggle('hidden', r.value !== 'details' || !r.checked);
      });
      $('#idFile').onchange = async e => {
        try {
          idPhoto = await readPhoto(e.target.files[0], 1000);
          $('#idDrop').classList.add('hidden');
          $('#idPreview').classList.remove('hidden');
          $('#idPreview').innerHTML = `<img class="photo" src="${idPhoto}" alt="QC ID preview"><button type="button" class="btn btn-sm btn-red" id="idRemove">${Icon.x} Remove</button>`;
          $('#idRemove').onclick = () => { idPhoto = null; $('#idFile').value = ''; $('#idPreview').classList.add('hidden'); $('#idDrop').classList.remove('hidden'); };
        } catch (err) { toast(err.message, 'err'); }
      };
      form.onsubmit = async e => {
        e.preventDefault();
        $$('.invalid', form).forEach(x => x.classList.remove('invalid'));
        const f = form.elements; // use .elements: form.name would be the form attribute
        const errs = [];
        const bad = (name, msg) => { errs.push(msg); const x = f[name]; if (x && x.classList) x.classList.add('invalid'); };
        // completeness / format / range checks (UAT 4.1)
        if (f.name.value.trim().length < 3) bad('name', 'Enter your full name.');
        if (!/^09\d{9}$/.test(f.contact.value.trim())) bad('contact', 'Mobile number must be 11 digits and start with 09.');
        if (f.address.value.trim().length < 4) bad('address', 'Enter your house number and street.');
        if (!f.areaId.value) bad('areaId', 'Select your area.');
        const vm = (f.verifyMethod.value || '');
        if (!vm) errs.push('Choose how we should verify you.');
        if (vm === 'qcid' && !idPhoto) errs.push('Attach a photo of your QC ID.');
        if (!/^[a-zA-Z0-9_.]{4,20}$/.test(f.username.value.trim())) bad('username', 'Username: 4–20 letters, numbers, dot or underscore.');
        if (f.password.value.length < 8) bad('password', 'Password must be at least 8 characters.');
        if (!f.consent.checked) errs.push('Please agree to the data privacy statement.');
        if (errs.length) {
          $('#regErr').innerHTML = `<div class="alert alert-danger" style="margin-bottom:1rem">${Icon.alert}<div><b>Please fix the following:</b><ul style="margin:.3rem 0 0;padding-left:1.1rem">${errs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`;
          $('#regErr').scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        try {
          await Store.register({
            name: f.name.value.trim(), contact: f.contact.value.trim(), address: f.address.value.trim(),
            areaId: f.areaId.value === 'unknown' ? null : f.areaId.value, verifyMethod: vm,
            qcIdPhoto: vm === 'qcid' ? idPhoto : null, rbiNo: vm === 'details' ? f.rbiNo.value.trim() : '',
            username: f.username.value.trim(), password: f.password.value
          });
          el.innerHTML = `<main class="narrow"><div class="card" style="text-align:center">
            <div style="color:var(--green)">${Icon.checkCircle.replace('<svg ', '<svg width="64" height="64" ')}</div>
            <h1>Registration submitted</h1>
            <p>Barangay staff will review your ${vm === 'qcid' ? 'QC ID' : 'details'}. You can log in now, but you can submit reports only after verification.</p>
            <a class="btn btn-lg" href="#/login">Go to log in</a></div></main>`;
        } catch (err) { $('#regErr').innerHTML = `<div class="alert alert-danger" style="margin-bottom:1rem">${Icon.alert}<div>${esc(err.message)}</div></div>`; }
      };
    }
  });
})();
