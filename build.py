# build.py: glue each page and its scripts into ONE file you can download
# and double-click. Run: python3 build.py
import pathlib
here = pathlib.Path(__file__).parent
pages = {'index.html': 'trad-tune-follower.html', 'game.html': 'kitchen-party-game.html'}
for src, out in pages.items():
    html = (here / src).read_text(encoding='utf-8')
    for name in ['pitch.js', 'abc.js', 'tunes.js', 'fingers.js', 'miccheck.js', 'band.js', 'accordion.js', 'app.js', 'game.js']:
        tag = f'<script src="{name}"></script>'
        if tag in html:
            html = html.replace(tag, f'<script>\n{(here / name).read_text(encoding="utf-8")}\n</script>')
    # Links between the two pages point at the single-file names.
    for a, b in pages.items():
        html = html.replace(f'href="{a}"', f'href="{b}"')
    (here / out).write_text(html, encoding='utf-8')
    print('wrote', out, len(html), 'bytes')
