// miccheck.js: a "can you hear my guitar?" check you can run before playing.
//
// It opens its own pop-up window and its own connection to the microphone,
// and uses the same pick detector as the follower and the game
// (NoteListener in pitch.js). So if it hears your picks here, it will hear
// them when you play.
//
// What you see:
//   - a live level bar: how loud the mic thinks you are;
//   - the six open strings, low E to high e: each lights up green once it's
//     heard, so pluck each one in turn;
//   - every pick it hears, named, with where it probably is on the neck;
//   - a hint if it hears nothing (mic blocked or muted) or hears sound but no
//     clear picks (sensitivity too strict, or picking very softly);
//   - the Pick sensitivity slider, so you can fix that right there.
(function (root) {
  const P = root.TradPitch, T = root.TradTunes;
  const OPEN = [40, 45, 50, 55, 59, 64];              // E2 A2 D3 G3 B3 E4
  const OPEN_LABEL = ['E', 'A', 'D', 'G', 'B', 'e'];
  const STRING_NAME = ['low E string', 'A string', 'D string', 'G string', 'B string', 'high e string'];

  // Where a note most likely is: the open string if it is one, otherwise the
  // lowest fret on any string.
  function where(midi) {
    let best = null;
    OPEN.forEach((o, i) => {
      const f = midi - o;
      if (f >= 0 && f <= 15 && (!best || f < best.fret)) best = { si: i, fret: f };
    });
    if (!best) return 'outside the guitar\'s range: probably not your guitar';
    return best.fret === 0 ? `${STRING_NAME[best.si]}, open` : `${STRING_NAME[best.si]}, fret ${best.fret}`;
  }

  const CSS = `
.mc-back{position:fixed;inset:0;z-index:100;background:rgba(10,6,3,.55);display:flex;align-items:center;justify-content:center;padding:16px}
.mc{background:var(--card,#fff);color:var(--ink,#22160f);border-radius:16px;max-width:520px;width:100%;padding:20px 22px;box-shadow:0 12px 40px rgba(0,0,0,.35);font:16px/1.4 "Source Sans 3",system-ui,sans-serif;max-height:92vh;overflow:auto}
.mc h2{margin:0 0 4px;font-size:22px}
.mc .mc-sub{margin:0 0 14px;color:var(--soft,#6b5647);font-size:14px}
.mc .mc-meter{position:relative;height:16px;border-radius:8px;background:color-mix(in srgb,var(--soft,#6b5647) 22%,transparent);overflow:hidden}
.mc .mc-meter i{position:absolute;left:0;top:0;bottom:0;width:0;background:linear-gradient(90deg,#4caf50,#e8b83a 70%,#e0533a);transition:width .06s}
.mc .mc-scale{display:flex;justify-content:space-between;font-size:12px;color:var(--soft,#6b5647);margin:3px 0 14px}
.mc .mc-str{display:flex;gap:8px;margin:6px 0 4px}
.mc .mc-str span{flex:1;text-align:center;padding:10px 0;border-radius:10px;font-weight:800;font-size:18px;border:2px solid color-mix(in srgb,var(--soft,#6b5647) 40%,transparent)}
.mc .mc-str span.ok{background:#3f9a4f;border-color:#3f9a4f;color:#fff}
.mc .mc-log{min-height:66px;margin:12px 0;font-size:15px}
.mc .mc-log div:first-child{font-size:19px;font-weight:800}
.mc .mc-hint{padding:10px 12px;border-radius:10px;background:color-mix(in srgb,#e8781a 16%,transparent);font-size:14px;display:none;margin-bottom:12px}
.mc .mc-hint.show{display:block}
.mc .mc-good{color:#3f9a4f;font-weight:800}
.mc label{display:block;font-weight:700;font-size:14px;margin-top:6px}
.mc input[type=range]{width:100%}
.mc .mc-row{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}
.mc button{min-height:44px;padding:0 18px;border-radius:10px;border:0;font-weight:800;cursor:pointer;background:var(--acc,#e8781a);color:#1a0f08}`;

  let open = null;

  async function show(opts = {}) {
    if (open) return;
    if (!document.getElementById('mc-css')) {
      const st = document.createElement('style'); st.id = 'mc-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    const back = document.createElement('div');
    back.className = 'mc-back';
    back.innerHTML = `<div class="mc" role="dialog" aria-modal="true" aria-labelledby="mc-t">
      <h2 id="mc-t">Mic check</h2>
      <p class="mc-sub">Hold the guitar where you'll play it, then pluck each open string, low E to high e, one at a time.</p>
      <div class="mc-meter"><i id="mc-level"></i></div>
      <div class="mc-scale"><span>silent</span><span>good</span><span>very loud</span></div>
      <div class="mc-str">${OPEN_LABEL.map((l, i) => `<span id="mc-s${i}">${l}</span>`).join('')}</div>
      <div class="mc-log" id="mc-log"><div>Waiting for you to pluck…</div></div>
      <div class="mc-hint" id="mc-hint"></div>
      <label for="mc-sens">Pick sensitivity</label>
      <input type="range" id="mc-sens" min="1.2" max="3" step="0.1">
      <div class="mc-sub" style="margin:2px 0 0">Left catches softer picks; right ignores more background noise.</div>
      <div class="mc-row"><button type="button" id="mc-done">Done</button></div>
    </div>`;
    document.body.appendChild(back);
    const $ = id => back.querySelector('#' + id);
    const state = { back, stream: null, ctx: null, timer: null };
    open = state;

    const close = () => {
      if (state.timer) clearInterval(state.timer);
      if (state.stream) state.stream.getTracks().forEach(t => t.stop());
      if (state.ctx) try { state.ctx.close(); } catch (e) {}
      back.remove(); open = null;
      if (opts.onClose) opts.onClose();
    };
    $('mc-done').onclick = close;
    back.addEventListener('click', e => { if (e.target === back) close(); });
    back.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    $('mc-done').focus();

    const shared = T && T.loadShared ? T.loadShared() : { sens: 1.6 };
    const listener = new P.NoteListener({ onsetRatio: shared.sens || 1.6 });
    const sens = $('mc-sens');
    sens.value = listener.onsetRatio;
    sens.oninput = () => {
      listener.onsetRatio = +sens.value;
      if (T && T.saveShared) T.saveShared({ sens: +sens.value });
      if (opts.onSens) opts.onSens(+sens.value);
    };

    const hint = t => { $('mc-hint').innerHTML = t; $('mc-hint').classList.toggle('show', !!t); };
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomic');
      state.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      hint(e.message === 'nomic' || !window.isSecureContext
        ? 'This browser won\'t give the page the microphone here. Use the https:// web address, or open the file in Chrome or Edge.'
        : '<b>The microphone is blocked.</b> Click the icon at the left of the address bar, allow the microphone for this page, then open Mic check again.');
      return;
    }
    if (!open) { state.stream.getTracks().forEach(t => t.stop()); return; }
    const ctx = state.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const an = ctx.createAnalyser(); an.fftSize = 16384;
    ctx.createMediaStreamSource(state.stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    const t0 = performance.now();
    let loudest = 0, loudSince = 0, picks = 0, lastPick = 0;
    const heard = new Set(), log = [];

    state.timer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      const r = listener.process(buf, ctx.sampleRate, ctx.currentTime);
      // The bar is scaled so a normal pick near a laptop mic sits around the middle.
      $('mc-level').style.width = Math.min(100, Math.sqrt(r.level) * 330) + '%';
      loudest = Math.max(loudest, r.level);
      if (r.level > 0.01 && !loudSince) loudSince = performance.now();
      for (const ev of r.events) {
        picks++; lastPick = performance.now();
        // Light up an open string if it's that note (or the same note an octave up,
        // which some laptop mics favour).
        OPEN.forEach((o, i) => { if (ev.midi === o || ev.midi === o + 12) { heard.add(i); $('mc-s' + i).classList.add('ok'); } });
        log.unshift(`${ev.name} · ${where(ev.midi)}`);
        log.length = Math.min(log.length, 4);
        $('mc-log').innerHTML = log.map(l => `<div>Heard ${l}</div>`).join('');
      }
      // Hints, from most to least serious.
      const secs = (performance.now() - t0) / 1000;
      if (heard.size === 6) hint('');
      else if (secs > 4 && loudest < 0.003) hint('<b>I\'m not hearing anything.</b> Check the laptop mic isn\'t muted, and that the right microphone is picked (the mic icon in the address bar, or your computer\'s sound settings). Then pluck a bit harder, near the laptop.');
      else if (loudSince && !picks && performance.now() - loudSince > 5000) hint('<b>I can hear sound but no clear picks.</b> Slide Pick sensitivity to the left, pick a little harder, or move closer to the mic.');
      else if (picks && performance.now() - lastPick < 200 && log.length) hint('');
      if (heard.size === 6) $('mc-log').insertAdjacentHTML('afterbegin', log.length && !$('mc-log').querySelector('.mc-good') ? '<div class="mc-good">All six strings heard. You\'re ready to play.</div>' : '');
    }, 16);
  }

  root.TradMicCheck = { show, where };
})(typeof window !== 'undefined' ? window : globalThis);
