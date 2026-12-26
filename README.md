# Sound, Nibbled

An interactive web page about ULC, the Ultra-Low-Complexity audio codec. ULC stores music as a stream of 4-bit codes, simple enough for a Game Boy Advance to play and simple enough to read by hand.

**Try it:** <https://greeky.org/sound-nibbled/>

## What's on the page

1. **Hear it first:** the original against ULC, with a data slider.
2. **Any sound is a pile of waves:** rebuild a slice of sound from its strongest waves.
3. **Now read it yourself:** step through the real codes, change one and hear the result.
4. **Six loudnesses, spread wisely:** squared steps against even ones.
5. **When in doubt, hiss:** noise fill, on, off and by itself.
6. **Catching a sharp sound:** all 15 window layouts.
7. **Two ears for less than the price of two:** middle and side stereo.
8. **What being simple costs:** ULC against Opus and MP3 at matching file sizes, with a blind test and a way to damage a file.
9. **Open a ULC file:** play any `.ulc` file and look inside.

Your sounds stay on your device. They're never uploaded or kept.

## Running it

Open `index.html` in a browser. There is nothing to build or install.

## How it works

Plain HTML, CSS and JavaScript, with no libraries.

- `js/engine.js`: ULC's decoder, file reader and a simple encoder. The decoder was written from ULC's [format specification](https://github.com/Aikku93/ulc-codec/blob/master/FormatSpecs.md) and its decoder's source. On the test files, its output matched the official decoder's to within about 0.001%.
- `js/tune.js`: makes the tune and the drums.
- `js/worker.js`: does the slow sums in the background, so the page stays smooth.
- `js/page.js`: everything you see and hear.
- `js/clips.js`: short pieces of the page's own music, encoded with ULC's `ulcencodetool`, libopus and LAME. It loads when you get near section 8.

The encoder is a simple one made for this page, used in sections 1 to 7. ULC's own makes different choices, so don't judge the format by it.

## Tests

- `node --test`: the codec.
- `python3 tests/check.py`: the page, in Chromium through Playwright. Set `AXE` to a copy of `axe.min.js` to include the accessibility checks.

`tools/pictures.py` redraws the share image and the greeky.org preview.

## Credits

ULC was created by Ruben Nunez ([Aikku93](https://github.com/Aikku93/ulc-codec)) and is released under the Unlicense. This page is not affiliated with that project.

## Licence

[Mozilla Public License 2.0](LICENSE)
