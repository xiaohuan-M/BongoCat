// Local-only companion timer. Its clock is independent of the animation timeline.
(function (P) {
  'use strict';
  const KEY = 'pawside.focus.v1';
  const choices = [5, 15, 25, 50];
  const pad = n => String(n).padStart(2, '0');
  const duration = minutes => minutes * 60000;
  const phases = ['idle', 'running', 'paused', 'done'];
  function dayKey(ms) {
    const d = new Date(ms);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');
  }
  function fresh() {
    return { phase: 'idle', minutes: 25, until: 0, remaining: 0,
      day: dayKey(Date.now()), todayMinutes: 0, todayCount: 0 };
  }
  function read() {
    try {
      const s = JSON.parse(window.localStorage.getItem(KEY));
      if (s && choices.includes(s.minutes) && phases.includes(s.phase) && typeof s.day === 'string'
        && [s.until, s.remaining, s.todayMinutes, s.todayCount].every(n => Number.isSafeInteger(n) && n >= 0)
        && s.remaining <= duration(s.minutes) && (s.phase !== 'paused' || s.remaining > 0)
        && (s.phase !== 'running' || s.until > 0)) return s;
    } catch (_) { /* Private windows can disable local storage. */ }
    return fresh();
  }

  let serial = 0;
  P.mountFocus = function ({ host, onFinish, onChange }) {
    if (!host || typeof host.appendChild !== 'function') return null;
    const en = /^en/i.test(document.documentElement.lang);
    const msg = (zh, english) => en ? english : zh;
    const unit = msg('分钟', 'min');
    const name = msg('陪伴专注', 'Focus timer');
    const closeLabel = msg('收起', 'Close');
    const panelId = 'paw-focus-' + (++serial);
    const root = document.createElement('div');
    root.className = 'ps-focus';
    root.innerHTML = `
      <button type="button" class="ps-focus-trigger" aria-expanded="false" aria-controls="${panelId}">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.7" class="ps-focus-base"/>
          <circle cx="12" cy="12" r="9.7" pathLength="100" stroke-dasharray="100" transform="rotate(-90 12 12)" class="ps-focus-ring"/>
          <path d="M12 6.6v5.7l3.4 2" class="ps-focus-hand"/>
          <path d="M10 9v6m4-6v6" class="ps-focus-bars"/>
          <path d="M7.6 12.4l3 3 5.7-6.2" class="ps-focus-tick"/>
        </svg>
        <span></span>
      </button>
      <section hidden class="ps-focus-panel" aria-label="${name}" id="${panelId}">
        <div class="ps-focus-row">
          <strong>${name}</strong>
          <button type="button" class="ps-focus-close" aria-label="${closeLabel}">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>
          </button>
        </div>
        <div class="ps-focus-today">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m10 1 2.75 5.75 6.15.93-4.5 4.36 1.1 6.1-5.5-2.9-5.5 2.9 1.1-6.1L1.1 7.68l6.15-.93Z"/></svg>
          <span></span>
        </div>
        <div class="ps-focus-time" role="timer" aria-live="off"></div>
        <div class="ps-focus-track" aria-hidden="true"><div></div></div>
        <div class="ps-focus-choices" role="group" aria-label="${msg('选择时长', 'Duration')}">
          ${choices.map(n => `<button type="button" aria-label="${n} ${unit}">${n}</button>`).join('')}
        </div>
        <div class="ps-focus-note"></div>
        <div class="ps-focus-actions">
          <button type="button" class="ps-focus-stop"></button>
          <button type="button" class="ps-focus-start"></button>
        </div>
      </section>
      <div class="ps-focus-toast" role="status" aria-live="polite"></div>`;
    host.appendChild(root);
    const el = s => root.querySelector('.ps-focus-' + s);
    const trigger = el('trigger'), panel = el('panel'), toast = el('toast');
    const options = Array.from(el('choices').children);
    const primary = el('start'), stop = el('stop');
    let s = read(), alarm, toastAlarm, dead = false;
    function snapshot(now = Date.now()) {
      const total = duration(s.minutes);
      const leftMs = s.phase === 'running' ? Math.min(total, Math.max(0, s.until - now))
        : s.phase === 'paused' ? s.remaining : s.phase === 'idle' ? total : 0;
      return { phase: s.phase, minutes: s.minutes, leftMs, progress: 1 - leftMs / total,
        todayCount: s.todayCount, todayMinutes: s.todayMinutes };
    }
    function draw(state) {
      const { phase, minutes, leftMs, progress, todayCount, todayMinutes } = state;
      const secs = Math.ceil(leftMs / 1000);
      const clock = pad(Math.floor(secs / 60)) + ':' + pad(secs % 60);
      const idle = phase === 'idle', done = phase === 'done', paused = phase === 'paused';
      const text = idle ? msg('专注', 'Focus') : done ? msg('完成', 'Done') : clock;
      const label = idle ? name : name + ' · ' + (paused ? msg('已暂停 ', 'Paused ') : '') + text;
      root.dataset.phase = phase;
      trigger.title = label;
      trigger.setAttribute('aria-label', label);
      el('trigger span').textContent = text;
      el('ring').setAttribute('stroke-dashoffset', idle ? '0' : String(100 * progress));
      if (panel.hidden) return;
      el('today span').textContent = msg('今日 ' + todayCount + ' 颗星 · ' + todayMinutes + ' 分钟',
        'Today · ' + todayCount + (todayCount === 1 ? ' star' : ' stars') + ' · ' + todayMinutes + ' min');
      el('time').textContent = done ? msg('收获一颗星', 'Star earned') : clock;
      el('track div').style.transform = 'scaleX(' + progress + ')';
      options.forEach((b, i) => b.setAttribute('aria-pressed', String(choices[i] === minutes)));
      el('note').textContent = idle ? msg('选择专注时长（分钟）', 'Choose minutes')
        : done ? msg('喝口水，伸个懒腰吧。', 'Have a sip and stretch.')
        : paused ? msg('计时已暂停', 'Timer paused') : msg('小猫会陪你到点', 'Your cat is keeping time');
      stop.textContent = done ? msg('休息', 'Rest') : msg('结束', 'End');
      primary.textContent = idle ? msg('开始专注', 'Start')
        : done ? msg('再来一轮', 'Again') : paused ? msg('继续', 'Resume') : msg('暂停', 'Pause');
    }
    function hideToast() {
      clearTimeout(toastAlarm);
      toast.textContent = '';
    }

    // Only persist state transitions. Recalculate from the deadline on every wake
    // to avoid drifting when the tab is throttled or the computer sleeps.
    function update(action = '') {
      if (dead) return;
      clearTimeout(alarm);
      const now = Date.now();
      const today = dayKey(now);
      let write = false, finish = false;
      if (today !== s.day) {
        s.day = today;
        s.todayMinutes = s.todayCount = 0;
        if (s.phase === 'done') s.phase = 'idle';
        write = true;
      }
      if (s.phase === 'running' && now >= s.until && !document.hidden) {
        finish = dayKey(s.until) === today;
        s.phase = finish ? 'done' : 'idle';
        if (finish) {
          s.todayMinutes += s.minutes;
          s.todayCount++;
        }
        s.until = s.remaining = 0;
        write = true;
      } else if (action === 'toggle') {
        if (s.phase === 'running') {
          s.remaining = snapshot(now).leftMs;
          s.phase = 'paused';
          s.until = 0;
        } else {
          s.until = now + (s.phase === 'paused' ? s.remaining : duration(s.minutes));
          s.phase = 'running';
          s.remaining = 0;
        }
        write = true;
      } else if (action === 'stop') {
        s.phase = 'idle';
        s.until = s.remaining = 0;
        write = true;
      } else if (s.phase === 'idle' && choices.includes(action)) {
        s.minutes = action;
        write = true;
      }
      if (write) {
        try { window.localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) { /* Keep timing in memory. */ }
      }
      const state = snapshot(now);
      draw(state);
      if (s.phase === 'running' && !document.hidden) {
        alarm = setTimeout(() => update(), (state.leftMs - 1) % 1000 + 2);
      }
      if (finish && panel.hidden) {
        toast.textContent = msg('收获一颗星，伸个懒腰吧。', 'Star earned. Time to stretch.');
        toastAlarm = setTimeout(hideToast, 6500);
      }
      if (write || action === 'mount' || action === 'sync') onChange?.(state);
      if (finish) onFinish?.(state);
    }
    function show(open, keyboard = false) {
      hideToast();
      trigger.setAttribute('aria-expanded', String(open));
      panel.hidden = !open;
      if (open) update();
      if (keyboard) (open ? primary : trigger).focus({ preventScroll: true });
      else if (!open && root.contains(document.activeElement)) document.activeElement.blur();
    }
    trigger.addEventListener('click', e => show(panel.hidden, !e.detail));
    el('close').addEventListener('click', e => show(false, !e.detail));
    options.forEach((b, i) => b.addEventListener('click', () => update(choices[i])));
    primary.addEventListener('click', e => {
      update('toggle');
      if (s.phase === 'running') show(false, !e.detail);
    });
    stop.addEventListener('click', e => {
      const done = s.phase === 'done';
      update('stop');
      if (done) show(false, !e.detail);
      else primary.focus({ preventScroll: true });
    });
    const events = [];
    function listen(target, event, handler) {
      target.addEventListener(event, handler, true);
      events.push(() => target.removeEventListener(event, handler, true));
    }
    listen(document, 'pointerdown', e => {
      if (!panel.hidden && !root.contains(e.target)) show(false);
    });
    listen(document, 'keydown', e => {
      if (!panel.hidden && e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        show(false, true);
      }
    });
    listen(document, 'visibilitychange', () => update());
    listen(window, 'pageshow', () => update());
    listen(window, 'storage', e => {
      if (e.key !== KEY && e.key !== null) return;
      s = read();
      hideToast();
      update('sync');
    });
    update('mount');
    return {
      snapshot,
      destroy() {
        dead = true;
        clearTimeout(alarm);
        hideToast();
        events.forEach(remove => remove());
        root.remove();
      }
    };
  };
})(PAW);
