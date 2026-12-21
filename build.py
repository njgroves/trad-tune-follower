# build.py: glue each page and its scripts into ONE file you can download
# and double-click. Run: python3 build.py
import pathlib, re
here = pathlib.Path(__file__).parent
pages = {'index.html': 'trad-tune-follower.html', 'game.html': 'kitchen-party-game.html'}
for src, out in pages.items():
    html = (here / src).read_text(encoding='utf-8')
    for name in ['pitch.js', 'abc.js', 'tunes.js', 'fingers.js', 'miccheck.js', 'band.js', 'accordion.js', 'app.js', 'game.js']:
        # Script tags may carry "?v=..." so browsers fetch new copies after an update.
        tag = re.compile(r'<script src="' + re.escape(name) + r'(\?v=[^"]*)?"></script>')
        code = (here / name).read_text(encoding="utf-8")
        html = tag.sub(lambda m: f'<script>\n{code}\n</script>', html)
    # Links between the two pages point at the single-file names.
    for a, b in pages.items():
        html = html.replace(f'href="{a}"', f'href="{b}"')
    (here / out).write_text(html, encoding='utf-8')
    print('wrote', out, len(html), 'bytes')
