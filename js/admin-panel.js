/* Internal links: discreet "A" badge, password, slide-in panel. Styles: css/main.css (#adm).
   Add a page: one more <a> in .adm-links. Most used or recent go above "More". This only hides links from visitors; it is not security. */
(function(){
  var MARKUP = `
<div id="adm">
  <button id="adm-btn" type="button" aria-label="Admin access" aria-haspopup="dialog" aria-expanded="false">A</button>
</div>

<!-- Password modal -->
<div id="adm-lock" hidden>
  <div id="adm-lock-box" role="dialog" aria-modal="true" aria-labelledby="adm-lock-title">
    <img src="/brand/the-edge-logo-white.svg" alt="The Edge Construction Co." onerror="this.style.display='none'">
    <h2 id="adm-lock-title">Admin Access</h2>
    <p class="adm-lock-sub">Internal area · enter the password to continue.</p>
    <input id="adm-lock-input" type="password" placeholder="Enter password" autocomplete="current-password">
    <button id="adm-lock-btn" type="button">Enter</button>
    <p id="adm-lock-error" role="alert"></p>
  </div>
</div>

<!-- Slide-in panel -->
<div id="adm-scrim" hidden></div>
<aside id="adm-panel" role="dialog" aria-modal="true" aria-label="Admin links" aria-hidden="true">
  <div class="adm-panel-head">
    <div class="adm-panel-brand">
      <span class="adm-eyebrow">The Edge Construction Co.</span>
      <h3>Admin</h3>
    </div>
    <button id="adm-panel-close" type="button" aria-label="Close admin panel">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </button>
  </div>

  <nav class="adm-links">
    <a href="/forms"><span class="adm-ic"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></span><span class="adm-txt"><b>Form Submissions</b><small>Every message sent from the&nbsp;site</small></span></a>
    <a href="/hours"><span class="adm-ic"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><span class="adm-txt"><b>Hours</b><small>Time used and&nbsp;left</small></span></a>
    <a href="/seo-report"><span class="adm-ic"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg></span><span class="adm-txt"><b>SEO Report</b><small>What's done and what's&nbsp;next</small></span></a>
    <a href="/get-reviews"><span class="adm-ic"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg></span><span class="adm-txt"><b>Site Reviews</b><small>How to ask, with&nbsp;scripts</small></span></a>
    <p class="adm-more">More</p>
    <a href="/video-review"><span class="adm-ic"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></svg></span><span class="adm-txt"><b>D.R. Horton Video</b><small>Video, LinkedIn post and email&nbsp;signature</small></span></a>
    <a href="/linkedin-articles"><span class="adm-ic"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6c-2-1.5-5-1.5-8 0v13c3-1.5 6-1.5 8 0M12 6c2-1.5 5-1.5 8 0v13c-3-1.5-6-1.5-8 0M12 6v13"/></svg></span><span class="adm-txt"><b>LinkedIn Articles</b><small>Three articles ready to&nbsp;post</small></span></a>
    <a href="/aeo-plan"><span class="adm-ic"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2 5 4-14 2 7h6"/></svg></span><span class="adm-txt"><b>AI Search Plan</b><small>Setup steps and change&nbsp;log</small></span></a>
    <a href="/brand-guide"><span class="adm-ic"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r="2.5"/><circle cx="18" cy="12" r="2.5"/><circle cx="7" cy="6" r="2.5"/><path d="M5 21c0-5 3-8 7-8 2 0 3 1 3 2.5S15 18 13 18"/></svg></span><span class="adm-txt"><b>Brand Guide</b><small>Logos, colors and&nbsp;fonts</small></span></a>
  </nav>

  <div class="adm-panel-foot">
    <button id="adm-lock-out" type="button">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>
      Lock &amp; sign out
    </button>
  </div>
</aside>
`;

  // Same keys as js/password-gate.js and the Brand Guide / AI Search Plan gates, so one
  // unlock covers all of them. /forms, /seo-report and /hours keep server-checked passwords.
  var KEY='edge_auth', PASS='edgerules';

  document.body.insertAdjacentHTML('beforeend', MARKUP);

  var btn=document.getElementById('adm-btn');
  if(!btn) return;
  var lock=document.getElementById('adm-lock'),
      lockInput=document.getElementById('adm-lock-input'),
      lockBtn=document.getElementById('adm-lock-btn'),
      lockBox=document.getElementById('adm-lock-box'),
      lockErr=document.getElementById('adm-lock-error'),
      panel=document.getElementById('adm-panel'),
      scrim=document.getElementById('adm-scrim'),
      panelClose=document.getElementById('adm-panel-close'),
      signOut=document.getElementById('adm-lock-out');

  function authed(){ try{return sessionStorage.getItem(KEY)==='granted';}catch(e){return false;} }
  function openPanel(){ scrim.hidden=false; panel.classList.add('open'); panel.setAttribute('aria-hidden','false'); btn.setAttribute('aria-expanded','true'); document.body.style.overflow='hidden'; setTimeout(function(){panelClose.focus();},60); }
  function closePanel(){ panel.classList.remove('open'); scrim.hidden=true; panel.setAttribute('aria-hidden','true'); btn.setAttribute('aria-expanded','false'); document.body.style.overflow=''; btn.focus(); }
  function openLock(){ lock.hidden=false; lockErr.textContent=''; lockInput.value=''; setTimeout(function(){lockInput.focus();},30); }
  function closeLock(){ lock.hidden=true; btn.focus(); }
  function tryPass(){
    if(lockInput.value===PASS){ try{sessionStorage.setItem(KEY,'granted'); sessionStorage.setItem('bg-auth','1');}catch(e){} closeLock(); openPanel(); }
    else{ lockErr.textContent='Incorrect password. Try again.'; lockBox.classList.remove('adm-shake'); void lockBox.offsetWidth; lockBox.classList.add('adm-shake'); lockInput.select(); }
  }

  btn.addEventListener('click',function(e){ e.stopPropagation(); if(authed()) openPanel(); else openLock(); });
  lockBtn.addEventListener('click',tryPass);
  lockInput.addEventListener('keydown',function(e){if(e.key==='Enter')tryPass();});
  panelClose.addEventListener('click',closePanel);
  scrim.addEventListener('click',closePanel);
  signOut.addEventListener('click',function(){ try{sessionStorage.removeItem(KEY); sessionStorage.removeItem('bg-auth');}catch(e){} closePanel(); });
  lock.addEventListener('click',function(e){ if(e.target===lock) closeLock(); });
  document.addEventListener('keydown',function(e){ if(e.key!=='Escape') return; if(!lock.hidden) closeLock(); else if(panel.classList.contains('open')) closePanel(); });
})();
