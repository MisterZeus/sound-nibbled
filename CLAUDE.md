# Notes for Claude

- Plain English for the main text, with technical detail in the fold-outs. British spelling.
- The page's Content Security Policy forbids inline scripts, `<style>` blocks and `style` attributes. In templates, use `data-css` and call `dress()`.
- `js/tune.js` must keep making the same sound: `js/clips.js` was encoded from it.
- Slow work goes in `js/worker.js`. `JOBS` also runs on the page itself where workers are refused.
- Keep "Your sounds stay on this device." followed by "They're never uploaded or kept."
- Before pushing, run `node --test` and `python3 tests/check.py`. Push to `main`.
