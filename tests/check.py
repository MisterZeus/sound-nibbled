"""Browser checks. Run: python3 tests/check.py   (needs Playwright for Python)
Set AXE=/path/to/axe.min.js to include the accessibility checks."""
import mimetypes, os, pathlib, sys
from playwright.sync_api import sync_playwright

ROOT, BASE = pathlib.Path(__file__).resolve().parent.parent, 'https://greeky.org/sound-nibbled/'
AXE = os.environ.get('AXE'); failed = 0

def check(name, ok, detail=''):
    global failed
    if not ok: failed += 1
    print('ok  ' if ok else 'FAIL', name, '' if ok else detail)

def serve(route):
    url = route.request.url.split('?')[0]
    if not url.startswith(BASE): return route.abort()
    f = ROOT / (url[len(BASE):] or 'index.html')
    if not f.is_file(): return route.fulfill(status=404)
    route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'application/octet-stream')

WATCH = """window.CLS=[];window.LONG=[];window.CSP=[];
new PerformanceObserver(l=>l.getEntries().forEach(e=>e.hadRecentInput||CLS.push([+e.value.toFixed(4),e.sources.map(s=>s.node?.id||s.node?.className||s.node?.nodeName).join()]))).observe({type:'layout-shift',buffered:true});
new PerformanceObserver(l=>l.getEntries().forEach(e=>LONG.push(Math.round(e.duration)))).observe({type:'longtask',buffered:true});
document.addEventListener('securitypolicyviolation',e=>CSP.push(e.violatedDirective+' '+e.blockedURI))"""

def scroll(p):
    for y in range(0, p.evaluate('document.documentElement.scrollHeight'), 500):
        p.evaluate(f'scrollTo(0,{y})'); p.wait_for_timeout(120)
    p.wait_for_timeout(1500)

with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    for w, h, scheme, slow in ((390, 844, 'dark', 4), (1280, 900, 'light', 1), (320, 700, 'light', 1), (1280, 900, 'dark', 1)):
        tag = f'{w} {scheme}:'; c = b.new_context(viewport={'width': w, 'height': h}, color_scheme=scheme); p = c.new_page(); errs = []
        p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: m.type == 'error' and 'ERR_FAILED' not in m.text and errs.append(m.text))
        p.route('**/*', serve); p.add_init_script(WATCH)
        if slow > 1: c.new_cdp_session(p).send('Emulation.setCPUThrottlingRate', {'rate': slow})
        p.goto(BASE); p.wait_for_selector('main:not([inert])', state='attached'); p.wait_for_timeout(500)
        print('    long tasks at load, slowed', slow, 'times:', p.evaluate('LONG.splice(0)')); scroll(p)
        print('    long tasks while scrolling:', p.evaluate('LONG'))
        cls = p.evaluate('CLS'); check(tag + ' nothing jumps', sum(x[0] for x in cls) < .02, cls)
        check(tag + ' no sideways scroll', p.evaluate('document.documentElement.scrollWidth') <= w)
        csp = [x for x in p.evaluate('CSP') if 'goatcounter' not in x and 'report-uri' not in x]
        check(tag + ' security policy', not csp, csp); check(tag + ' no script errors', not errs, errs)
        check(tag + ' clips loaded', 'Each file' in p.text_content('#n8') and "can’t" not in p.text_content('#n8'), p.text_content('#n8'))
        check(tag + ' sample opened', p.is_visible('#facts') and '85' in p.text_content('#facts'))
        small = p.evaluate("[...document.querySelectorAll('button,input[type=range],.file')].filter(e=>e.offsetParent&&(e.offsetHeight<24||e.offsetWidth<24)).length"); check(tag + ' targets big enough', small == 0, small)
        if AXE:
            p.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
            p.evaluate("s=>{(0,eval)(s)}", pathlib.Path(AXE).read_text()) if False else c.new_cdp_session(p).send('Runtime.evaluate', {'expression': pathlib.Path(AXE).read_text()})
            v = p.evaluate("axe.run().then(r=>r.violations.map(v=>v.id+' x'+v.nodes.length+' '+v.nodes[0].target+' '+(v.nodes[0].any[0]?.message||'').slice(0,160)))"); check(tag + ' accessibility', not v, v)
        if w == 390:
            p.focus('#map'); p.keyboard.press('ArrowRight'); check('map moves by keyboard', p.get_attribute('#map', 'aria-valuenow') == '1')
            p.evaluate("rst.click()"); p.focus('#tape button[tabindex="0"]'); p.keyboard.press('ArrowRight'); check('tape moves by keyboard', 'Code 2 of' in p.text_content('#n3'), p.text_content('#n3'))
            check('tape is one tab stop', p.evaluate("document.querySelectorAll('#tape [tabindex=\"0\"],#tape9 [tabindex=\"0\"]').length") == 2)
            before = p.text_content('#tape'); p.evaluate("stp.click(),stp.click(),stp.click()"); p.locator('#pad button').nth(1).click(); check('a nybble changes', p.text_content('#tape') != before); p.click('#clr'); check('and changes back', p.text_content('#tape') == before)
            moved = p.evaluate('''() => { const at = () => [...document.querySelectorAll('button,select,.file')].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return Math.round(r.x) + ',' + Math.round(r.y + scrollY); }).join(' '), bad = [];
                for (const b of [...document.querySelectorAll('.sw .go'), play, run, hold2, play2, hold3, play3]) { const a = at(); b.click(); if (at() !== a) bad.push(b.id || b.parentNode.id); b.click(); } return bad; }'''); check('buttons stay put when their labels change', not moved, moved)
            for s in ('sw4', 'sw5', 'sw6', 'sw6b', 'swD', 'sw8', 'sw9', 'sw7'):
                p.locator(f'#{s} .go').click(); p.wait_for_timeout(250)
                on = p.evaluate("[...document.querySelectorAll('.sw .go')].filter(b=>b.textContent==='Pause').map(b=>b.parentNode.id)"); check(f'{s} plays alone', on == [s], on)
            # listen to what the side-only buttons really send to each ear
            for s in ('sw7', 'sw9'):
                ears = p.evaluate('''async s => { const make = AudioContext.prototype.createBufferSource, got = []; AudioContext.prototype.createBufferSource = function () { const n = make.call(this); got.push(n); return n; };
                    document.querySelector(`#${s} .go`).click(); document.querySelector(`#${s} .go`).textContent === 'Play' && document.querySelector(`#${s} .go`).click(); await new Promise(r => setTimeout(r, 300)); AudioContext.prototype.createBufferSource = make;
                    const b = got[2].buffer, l = b.getChannelData(0), r = b.getChannelData(b.numberOfChannels - 1); let sum = 0, all = 0; for (let i = 0; i < l.length; i++) { sum += Math.abs(l[i] + r[i]); all += Math.abs(l[i]); } return [b.numberOfChannels, all > 1, sum / all < 1e-6]; }''', s)
                check(f'{s} side keeps its two ears', ears == [2, True, True], ears)
            p.click('#play'); check('main player takes over', p.evaluate("[...document.querySelectorAll('.sw .go')].every(b=>b.textContent==='Play')"))
            p.set_input_files('#ulcIn', {'name': 'x.ulc', 'mimeType': '', 'buffer': b'not a ulc file, just some words'}); p.wait_for_timeout(300); check('refuses other files', 'isn’t a ULC file' in p.text_content('#m9'))
        p.screenshot(path=f'/tmp/full_{w}_{scheme}.png', full_page=True) if os.environ.get('SHOTS') else None
        c.close()
    b.close()
print('failed:', failed); sys.exit(bool(failed))
