"""Offline acceptance for the two standalone builds. Run on a test computer.

    python -m pip install "playwright>=1.48"
    python -m playwright install chromium
    python loop/browser.py <outDir>

Set PAWSIDE_SOAK_SECONDS=1800 for a 30-minute run (default 60).
The script never installs software, connects to a running browser or uses OS input.
Exit 0 pass, 1 failed assertions, 2 incomplete run. See <outDir>/browser.json.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import tempfile
import time


# The shipped Renderer.draw ends each WebGL2 command list by unbinding its VAO.
# Sample synchronously here, before Chromium discards the drawing buffer. Do not
# force preserveDrawingBuffer, change scene time or infer presentation from rAF.
PROBE = r"""
(() => {
  const s = window.__pawProbe = {lists:0, lost:0, longestGapMs:0};
  if (!window.WebGL2RenderingContext) return;
  const proto = WebGL2RenderingContext.prototype;
  const unbind = proto.bindVertexArray;
  document.addEventListener('webglcontextlost', () => ++s.lost, true);
  proto.bindVertexArray = function(vao) {
    const result = unbind.call(this, vao);
    if (vao !== null || !this.canvas.closest?.('#scene')) return result;
    const t = performance.now();
    if (s.lists++) s.longestGapMs = Math.max(s.longestGapMs,t-s.last);
    s.last = t;
    if (s.lists === 1) {
      const w=this.drawingBufferWidth, h=this.drawingBufferHeight;
      const a=Math.min(192,w), b=Math.min(192,h);
      const raw = new Uint8Array(a*b*4), colors = new Set();
      this.readPixels((w-a)>>1,(h-b)>>1,a,b,this.RGBA,this.UNSIGNED_BYTE,raw);
      let visible=0;
      for(let i=0;i<raw.length;i+=4) if(raw[i+3]>0) {
        visible++;
        colors.add((raw[i]<<16)|(raw[i+1]<<8)|raw[i+2]);
      }
      s.first={tMs:t, width:w, height:h, sampled:a*b, visible,
        colors:colors.size, version:this.getParameter(this.VERSION), error:this.getError()};
    }
    return result;
  };
})();
"""


class Run:
    def __init__(self, out, seconds, report):
        self.out, self.seconds = out, seconds
        self.checks, self.metrics = report['checks'], report['metrics']
        self.evidence = report['evidence']
        self.errors = self.metrics['errors'] = []
        self.metrics['interpretation'] = (
            'WebGL2 command lists counted at Renderer.draw VAO release. '
            'No displayed FPS or hardware GPU claim. First pixels are central RGBA readback. '
            'Soak samples are Chromium page metrics, not system memory or leak proof.'
        )

    def check(self, name, ok):
        self.checks[name] = bool(ok)

    def shot(self, page, name):
        path = self.out / (name + '.png')
        page.screenshot(path=path, timeout=15000)
        self.evidence.append(path.name)

    def open(self, browser, name, recording=None):
        uri = (self.out / (name + '.html')).as_uri()
        opts = dict(viewport={'width': 1200, 'height': 760}, has_touch=True,
                    reduced_motion='no-preference', offline=True, service_workers='block',
                    accept_downloads=False, locale='zh-CN')
        if recording:
            opts.update(record_video_dir=recording, record_video_size=opts['viewport'])
        ctx = browser.new_context(**opts)

        def block(kind):
            # Never include request data, test input or console payloads in reports.
            if len(self.errors) < 30:
                self.errors.append(name + '.' + kind)

        def route(r):
            if r.request.url == uri and r.request.is_navigation_request():
                return r.continue_()
            block('unexpectedRequest')
            r.abort()

        def socket(ws):
            block('webSocket')
            ws.close()

        ctx.route('**/*', route)
        ctx.route_web_socket('**/*', socket)
        ctx.add_init_script(script=PROBE)
        page = ctx.new_page()
        page.set_default_timeout(10000)
        page.on('pageerror', lambda e: block('pageerror.' + (getattr(e, 'name', '') or 'Error')))
        page.on('console', lambda m: block('console.error') if m.type == 'error' else None)
        page.on('crash', lambda *_: block('crash'))
        page.on('requestfailed', lambda *_: block('requestfailed'))
        page.goto(uri, wait_until='load', timeout=30000)
        self.check(name + '.isolated', page.evaluate(
            "() => location.protocol==='file:' && !window.pawDesktop && !navigator.onLine"))
        return page

    def first(self, p, name):
        probe = p.evaluate('() => window.__pawProbe')
        first = self.metrics[name + 'FirstWebGL'] = probe.get('first', {})
        self.check(name + '.webgl2', first.get('version', '').startswith('WebGL 2')
                   and first.get('error') == 0 and not probe['lost'])
        self.check(name + '.firstPixels', first.get('visible', 0) > 100
                   and first.get('colors', 0) >= 8)
        self.shot(p, name + '-start')
        return self.checks[name + '.webgl2']

    def star(self, p):
        if not self.first(p, 'star'):
            return
        self.check('star.ready', p.locator('#notice').is_hidden())

        def hint(text, timeout=10000):
            p.wait_for_function("s => document.querySelector('#hint').textContent.includes(s)",
                                arg=text, timeout=timeout)

        p.click('#quiet')
        hint('安静模式')
        p.click('#sweet')
        p.click('#orange')
        p.reload(wait_until='load', timeout=30000)
        self.check('star.preferencesPersist', all(
            p.get_attribute('#' + key, 'aria-pressed') == 'true'
            for key in ['quiet', 'sweet', 'orange']))
        p.keyboard.press('Enter')
        hint('接住这颗星星')
        self.shot(p, 'star-enter')
        p.keyboard.press('a')
        hint('安静模式', timeout=1700)
        self.check('star.keyboardInterruptQuiet', True)

        p.mouse.move(100, 370)
        p.mouse.down()
        try:
            p.mouse.move(320, 410, steps=8)
            hint('松手保留视角')
            self.check('star.orbit', p.locator('#scene').evaluate(
                "el => el.style.cursor==='grabbing'"))
            self.shot(p, 'star-drag')
        finally:
            p.mouse.up()
        hint('安静模式')
        self.check('star.release', p.locator('#scene').evaluate("el => el.style.cursor==='grab'"))
        p.keyboard.press('Escape')
        p.click('#quiet')
        p.click('.ps-focus-trigger')
        p.click('.ps-focus-start')
        hint('专注中')
        self.check('star.focus', p.get_attribute('.ps-focus', 'data-phase') == 'running')
        p.click('.ps-focus-trigger')
        p.click('.ps-focus-stop')
        p.click('.ps-focus-close')
        self.check('star.focusEnded', p.get_attribute('.ps-focus', 'data-phase') == 'idle')

        for w, h in [(844, 390), (390, 844)]:
            p.set_viewport_size({'width': w, 'height': h})
            p.wait_for_function("""([w,h]) => {
              const c=document.querySelector('#scene');
              return c.width===w && c.height===h && c.clientWidth===w && c.clientHeight===h;
            }""", arg=[w, h])
            self.check(f'star.layout.{w}x{h}', p.evaluate("""() =>
              ['#play','#quiet','#orange','#pat','.ps-focus-trigger'].every(q=>{
                const b=document.querySelector(q), r=b.getBoundingClientRect();
                return r.width && r.height && r.left>=0 && r.right<=innerWidth &&
                  r.top>=0 && r.bottom<=innerHeight &&
                  b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
              })"""))
            self.shot(p, f'star-{w}x{h}')
        p.locator('#pat').tap()
        hint('呼噜声')
        self.check('star.touch', p.evaluate("() => navigator.maxTouchPoints > 0"))
        p.locator('#play').tap()
        hint('轻敲一下')
        hint('打字越快')
        self.shot(p, 'star-demo')
        self.check('star.demoCaptions', p.get_attribute('#play', 'aria-pressed') == 'true')
        self.check('star.noContextLoss', p.evaluate('() => !__pawProbe.lost'))

    def studio(self, p):
        p.click('#star-switch')
        if not self.first(p, 'studio'):
            return
        self.check('studio.ready', p.locator('#fail').is_hidden())
        p.wait_for_function("""() => {
          const pet=pawReview.view.pet;
          return pet?.idleAct && pet.idleLabel &&
            pet.idleLabel===document.querySelector('#state').textContent;
        }""", timeout=25000)
        self.metrics['automaticCaption'] = p.inner_text('#state')
        self.shot(p, 'studio-idle')
        self.check('studio.automaticCaption', p.locator('#state').is_visible())
        p.keyboard.down('a')
        try:
            p.wait_for_function("""() => {
              const s=pawReview.state();
              return !s.idleAct && s.held.includes('KeyA') && s.kps>0;
            }""")
        finally:
            p.keyboard.up('a')
        self.check('studio.keyRelease', p.evaluate('() => !pawReview.state().held.length'))
        # Project the current animated head rather than tapping a fixed page coordinate.
        p.locator('#scene').scroll_into_view_if_needed()
        x, y, previous = p.evaluate("""() => {
          const v=pawReview.view, pet=v.pet, rect=v.surface.getBoundingClientRect();
          const head=pet.headAt.clone().project(pet.cam);
          return [rect.left+(1+head.x)*rect.width/2,
                  rect.top+(1-head.y)*rect.height/2, pet.patAt];
        }""")
        p.touchscreen.tap(x, y)
        self.check('studio.touchHead', p.evaluate(
            'last => pawReview.view.pet.patAt > last', previous))
        p.locator('#scene').hover()
        p.mouse.wheel(0, 120)
        p.wait_for_function('() => pawReview.state().wheel > 0')
        self.check('studio.wheel', p.evaluate('() => pawReview.state().scroll===1'))
        p.click('[data-star-coat="2"]')
        p.click('[data-star-mood="sweet"]')
        p.click('#star-quiet')
        self.check('studio.settings', p.evaluate("""() => {
          const s=pawReview.state();
          return s.starCoat===2 && s.starPersonality==='sweet' && s.starQuiet &&
            !s.autonomous && document.querySelector('#pet-breed').textContent.includes('蓝莓');
        }"""))
        p.click('#star-quiet')
        p.click('.interaction details summary')
        p.click('#try-private')
        p.keyboard.down('j')
        try:
            self.check('studio.private', p.evaluate("""() => {
              const s=pawReview.state();
              return document.querySelector('#try-private').value.length===1 &&
                s.protected && !s.autonomous && !s.held.length && !s.kps &&
                !s.buttons && !s.idleAct && document.querySelector('#speed').textContent==='—';
            }"""))
        finally:
            p.keyboard.up('j')
        p.focus('#scene')
        p.wait_for_function('() => !pawReview.state().protected')
        self.check('studio.privateClear', p.input_value('#try-private') == '')
        p.click('.interaction details summary')
        p.locator('#scene').scroll_into_view_if_needed()
        self.soak(p)

    def soak(self, p):
        session = p.context.new_cdp_session(p)
        session.send('Performance.enable')
        samples = self.metrics['soakSamples'] = []
        self.metrics['soakRequestedSeconds'] = self.seconds
        start = time.monotonic()
        p.evaluate('() => {__pawProbe.longestGapMs=0}')
        while True:
            perf = session.send('Performance.getMetrics')['metrics']
            sample = {m['name']: m['value'] for m in perf
                      if m['name'] in {'JSHeapUsedSize', 'Nodes', 'TaskDuration'}}
            sample.update(p.evaluate("""() => {
              const s=pawReview.state(), g=pawReview.view.renderer?.gl;
              return {lists:__pawProbe.lists, lost:__pawProbe.lost,
                longestGapMs:__pawProbe.longestGapMs, idle:s.idleAct,
                serial:pawReview.view.pet?.idleSerial, active:s.starActive && s.autonomous,
                healthy:!!g && !g.isContextLost() && g.getError()===0 && !document.hidden};
            }"""))
            elapsed = time.monotonic() - start
            samples.append(dict(sample, seconds=round(elapsed, 3)))
            if elapsed >= self.seconds:
                break
            p.wait_for_timeout(1000 * min(5, self.seconds - elapsed))
        self.check('soak.healthy', all(s['healthy'] and s['active'] and not s['lost']
                                      for s in samples))
        intervals = [(a,b) for a,b in zip(samples,samples[1:]) if b['seconds']-a['seconds']>=.9]
        self.check('soak.progress', bool(intervals) and all(
            b['lists'] > a['lists'] for a, b in intervals))
        self.metrics['soakSeconds'] = samples[-1]['seconds']
        self.shot(p, 'studio-end')

    def run(self, pw):
        browser = pw.chromium.launch(headless=True, args=[
            '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'])
        self.metrics['chromium'] = browser.version
        try:
            with tempfile.TemporaryDirectory() as tmp:
                p = self.open(browser, 'star', tmp)
                video = p.video
                try:
                    self.star(p)
                finally:
                    p.context.close()
                    path = self.out / 'star.webm'
                    video.save_as(path)
                    self.check('star.video', path.stat().st_size > 1024)
                    self.evidence.append(path.name)
            p = self.open(browser, 'studio')
            try:
                self.studio(p)
            finally:
                p.context.close()
            self.check('noErrorsOrExternalRequests', not self.errors)
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('outDir', type=Path)
    out = parser.parse_args().outDir.resolve()
    out.mkdir(parents=True, exist_ok=True)
    report = dict(status='blocked', checks={}, metrics={}, evidence=[], reason='incomplete run')
    path = out / 'browser.json'

    def save():
        path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    save()
    try:
        for name in ['star.html', 'studio.html']:
            target = out / name
            if not target.is_file() or target.is_symlink():
                raise ValueError('Expected standalone local file ' + name)
            report['metrics'][name + 'SHA256'] = hashlib.sha256(target.read_bytes()).hexdigest()
        seconds = int(os.environ.get('PAWSIDE_SOAK_SECONDS', '60'))
        if seconds < 1:
            raise ValueError('PAWSIDE_SOAK_SECONDS must be a positive integer')
        from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeout
        try:
            with sync_playwright() as pw:
                Run(out, seconds, report).run(pw)
        except PlaywrightTimeout as e:
            if 'chromium' not in report['metrics']:
                raise
            report['checks']['completedBeforeTimeout'] = False
            report['reason'] = str(e).splitlines()[0].replace(str(out), '<outDir>')
        else:
            report.pop('reason')
        report['status'] = 'pass' if report['checks'] and all(report['checks'].values()) else 'fail'
    except ImportError:
        report['reason'] = 'Install playwright>=1.48, then run python -m playwright install chromium'
    except Exception as e:
        detail = str(e).splitlines()[0] if str(e) else 'unknown error'
        if 'Executable doesn' in detail or 'ffmpeg' in detail.lower():
            detail = 'Missing Chromium or recorder. Run python -m playwright install chromium'
        report['reason'] = type(e).__name__ + ' ' + detail.replace(str(out), '<outDir>')
    finally:
        save()
    print('browser.json', report['status'], report.get('reason', ''))
    return {'pass': 0, 'fail': 1, 'blocked': 2}[report['status']]


if __name__ == '__main__':
    raise SystemExit(main())
