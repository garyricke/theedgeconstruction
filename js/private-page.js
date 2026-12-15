/* /seo-report and /hours: the text comes from the server once you're signed in.
   The form's data-page says which page to ask for. */
(function () {
  var main = document.getElementById('main'), gate = document.getElementById('gate'), pw = document.getElementById('pw'),
      msg = document.getElementById('msg'), btn = gate.querySelector('button'), label = btn.textContent;

  function load(password) {
    return fetch('/api/seo-report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: password, page: gate.dataset.page }) });
  }
  async function show(res) { var html = await res.text(); edgeAdmin.remember(); main.innerHTML = html; scrollTo(0, 0); }
  function fail(text) { msg.textContent = text; btn.disabled = false; btn.textContent = label; pw.select(); }

  gate.addEventListener('submit', async function (e) {
    e.preventDefault();
    msg.textContent = ''; btn.disabled = true; btn.textContent = 'Opening…';
    try {
      var res = await load(pw.value);
      if (res.ok) return await show(res);
      if (res.status === 401) fail('That password did not work. Please try again.');
      else if (res.status === 429) fail('Too many tries. Please wait a minute, then try again.');
      else fail('This page could not be opened right now. Please let Gary know.');
    } catch (err) {
      fail('No connection. Please check your internet and try again.');
    }
  });

  // Already signed in: go straight to the page
  if (edgeAdmin.signedIn()) (async function () {
    gate.style.visibility = 'hidden';
    try {
      var res = await load();
      if (res.ok) return await show(res);
      if (res.status === 401) edgeAdmin.forget();
    } catch (err) {}
    gate.style.visibility = ''; pw.focus();
  })();
})();
