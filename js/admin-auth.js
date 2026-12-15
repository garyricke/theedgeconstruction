/* Shared by the admin panel and every internal page. The server decides who is signed in
   (netlify/lib/admin-auth.mjs); the flag here only tells a page whether it is worth asking,
   and opens the pages that have no private data. */
window.edgeAdmin = (function () {
  var KEY = 'edge_admin_until', DAYS = 30;

  function post(body) {
    return fetch('/api/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }
  function remember() { try { localStorage.setItem(KEY, Date.now() + DAYS * 86400000); } catch (e) {} }
  function forget() { try { localStorage.removeItem(KEY); sessionStorage.clear(); } catch (e) {} }

  return {
    signedIn: function () { try { return Number(localStorage.getItem(KEY)) > Date.now(); } catch (e) { return false; } },
    remember: remember,
    forget: forget,
    // Resolves to '' when the password is right, otherwise to the message to show
    signIn: function (password) {
      return post({ password: password }).then(function (res) {
        if (res.ok) { remember(); return ''; }
        if (res.status === 401) return 'Incorrect password. Try again.';
        if (res.status === 429) return 'Too many tries. Wait a minute, then try again.';
        return 'Sign-in is not working right now. Please let Gary know.';
      }, function () { return 'No connection. Check your internet and try again.'; });
    },
    signOut: function () { forget(); return post({ signOut: true }).catch(function () {}); }
  };
})();
