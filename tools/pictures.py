"""Draws og-image.png here, and the greeky.org preview into the folder given.
Run: python3 tools/pictures.py /path/to/MisterZeus.github.io/images   (needs Playwright and Pillow)"""
import io, pathlib, re, sys
from PIL import Image
from playwright.sync_api import sync_playwright
CODES = 34  # how many codes the preview reads
ROOT = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1])
SVG = re.search(r'<svg viewBox="0 0 350 166".*?</svg>', (ROOT / 'index.html').read_text(), re.S)[0]
CSS = '''*{box-sizing:border-box;margin:0}body{background:#15122b;color:#f1eeff;font-family:Inter,system-ui,sans-serif;overflow:hidden}
.t{display:flex;gap:0}.t b{flex:1;display:grid;place-items:center;font-family:monospace;color:var(--c);background:color-mix(in srgb,var(--c) 20%,#15122b);border-bottom:4px solid var(--c)}
.t .a{border-radius:7px 0 0 7px;margin-left:3px}.t .e{border-radius:0 7px 7px 0;margin-right:3px}.t .a.e{border-radius:7px}
.wave{--c:#3fdcc4}.zero{--c:#8c84b8}.noise,.tail{--c:#ff86bd}.step{--c:#ffd04a}.stop{--c:#ff8a5c}.head{--c:#b9b2dc}.t .off{color:#8c84b8;background:#211c42;border-color:#443c78}.t .on{background:var(--c);color:#15122b}'''
PREVIEW = f'''<style>{CSS}body{{width:332px;height:248px;padding:12px}}canvas{{width:308px;height:142px;display:block}}.t{{height:36px;margin-top:6px}}.t b{{font-size:19px}}</style><canvas id="c" width="616" height="284"></canvas><div id="tape"></div>'''
SETUP = '''() => { const m = make('tune'), B = ULC.analyse(m.mid), I = B.map(X => ULC.importance(X)), E = ULC.encodeAll(B, I, 48), nyb = E[34]; window.S = {nyb, X: B[34], d: ULC.decode(nyb)}; const last = S.d.toks[CODES - 1]; S.top = last.k0 + last.n; return S.d.toks.length; }'''.replace('CODES', str(CODES))
FRAME = '''i => { const {nyb, X, d} = S, N = 2048, g = c.getContext('2d'), W = 616, H = 284, x = k => (k - 11) / (S.top - 11) * W, y = v => Math.max(0, Math.min(1, (20 * Math.log10(Math.abs(v) + 1e-9) + 92) / 70)) * (H - 6);
  g.fillStyle = '#211c42'; g.fillRect(0, 0, W, H); const t = d.toks[Math.min(i, d.toks.length - 1)], end = i >= d.toks.length ? N : t.k0 + t.n;
  for (let k = 11; k < S.top; k++) { const w = Math.max(1, Math.floor(x(k + 1)) - Math.floor(x(k)) - 3), px = Math.floor(x(k)); let h = Math.round(y(X[k])); g.fillStyle = '#443c78'; g.fillRect(px, H - h, w, h);
    if (k < end && d.kind[k]) { h = Math.round(y(d.X[k])); g.fillStyle = d.kind[k] === 1 ? '#3fdcc4' : '#ff86bd'; g.fillRect(px, H - h, w, h); } }
  const at = Math.min(t.at, nyb.length - 1), top = Math.max(0, Math.floor(at / 8) - 1); let o = ''; for (let r = top; r < top + 2; r++) { o += '<div class="t">'; for (let j = r * 8; j < r * 8 + 8; j++) { const u = d.toks.find(q => j >= q.at && j < q.at + q.len); if (!u) { o += '<b style="visibility:hidden">0</b>'; continue; } o += `<b class="${u.type}${j === u.at ? ' a' : ''}${j === u.at + u.len - 1 ? ' e' : ''}${u === t && i < d.toks.length ? ' on' : u.at > t.at ? ' off' : ''}">${'0123456789ABCDEF'[nyb[j]]}</b>`; } o += '</div>'; } tape.innerHTML = o; }'''
codes = '0A8001DAF86F6A'
OG = f'''<style>{CSS}body{{width:1200px;height:630px;background:#2b2360;padding:56px 70px}}svg{{height:330px;display:block}}p{{font-size:38px;font-weight:600;margin:26px 0 22px}}.t{{height:84px}}.t b{{font-size:44px}}</style>{SVG}<p>An audio format you can read by hand</p><div class="t">''' + ''.join(f'<b class="{c}">{v}</b>' for v, c in zip(codes, ['head a e', 'step a e', 'noise a', 'noise', 'noise', 'noise e', 'wave a e', 'wave a e', 'step a', 'step e', 'wave a e', 'step a', 'step e', 'wave a e'])) + '</div>'
with sync_playwright() as pw:
    b = pw.chromium.launch(); p = b.new_page(viewport={'width': 1200, 'height': 630}); p.set_content(OG)
    Image.open(io.BytesIO(p.screenshot())).convert('RGB').quantize(128, dither=0).save(ROOT / 'og-image.png', optimize=True)
    p = b.new_page(viewport={'width': 332, 'height': 248}, device_scale_factor=2); p.set_content(PREVIEW)
    for f in ('engine.js', 'tune.js'): p.add_script_tag(path=str(ROOT / 'js' / f))
    n = p.evaluate(SETUP); shot = lambda i: (p.evaluate(FRAME, i), Image.open(io.BytesIO(p.screenshot())).convert('RGB'))[1]
    # One steady speed, slow enough to read. It loops before the slice ends.
    steps = list(range(CODES)); frames = [shot(i) for i in steps]; ms = [260] * (CODES - 1) + [1500]
    frames[0].save(OUT / 'sound-nibbled.webp', save_all=True, append_images=frames[1:], duration=ms, loop=0, lossless=True, quality=100, method=6)
    frames[-1].quantize(64, dither=0).save(OUT / 'sound-nibbled-still.png', optimize=True)
    print(n, 'codes,', len(frames), 'frames,', sum(ms) / 1000, 's'); b.close()
