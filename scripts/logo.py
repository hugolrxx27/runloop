"""Builds the RUNLOOP logo as clean outlines (no strokes, no masks, no font).
Run: pip install skia-pathops fonttools && python3 scripts/logo.py  ->  src/design/logo.json"""
import json, pathlib
from fontTools.misc.transform import Transform
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path
from pathops import LineCap, LineJoin, Path, PathOp, op

W = 21  # stroke weight on a 100-unit height
SLANT = Transform(1, 0, -0.21256, 1, 21.256, 0)  # 12 degrees, feet on the baseline

def line(d, w=W):
    p = Path(); parse_path(d, p.getPen(glyphSet=None)); p.stroke(w, LineCap.BUTT_CAP, LineJoin.ROUND_JOIN, 4); p.convertConicsToQuads(0.02); p.simplify(); return p
def box(x0, y0, x1, y1):
    p = Path(); q = p.getPen(glyphSet=None); q.moveTo((x0, y0)); q.lineTo((x1, y0)); q.lineTo((x1, y1)); q.lineTo((x0, y1)); q.closePath(); return p
def move(p, x):
    out = Path(); p.draw(TransformPen(out.getPen(glyphSet=None), (1, 0, 0, 1, x, 0))); return out
add = lambda a, b: op(a, b, PathOp.UNION)
sub = lambda a, b: op(a, b, PathOp.DIFFERENCE)
def glyph(*ds):
    p = Path()
    for d in ds: p = add(p, line(d))
    return p
def done(p):
    p = op(p, box(-50, 0, 2000, 100), PathOp.INTERSECTION); out = Path(); p.draw(TransformPen(out.getPen(glyphSet=None), SLANT))
    x0, _, x1, _ = out.bounds; out = move(out, -x0); pen = SVGPathPen(None, lambda v: f'{v:.2f}'.rstrip('0').rstrip('.')); out.draw(pen)
    return {'w': round(x1 - x0, 1), 'd': pen.getCommands()}

symbol = glyph('M10.5 104 V38 A27.5 27.5 0 0 1 38 10.5 H45 A25 25 0 0 1 45 60.5 H35 L62 108')
O = 'M29 10.5 A18.5 18.5 0 0 1 47.5 29 V71 A18.5 18.5 0 0 1 10.5 71 V29 A18.5 18.5 0 0 1 29 10.5 Z'
# Two linked loops: the second passes over at the top, the first over at the bottom.
low = 'M47.5 {} V71 A18.5 18.5 0 0 1 29 89.5'
first, second = line(O), move(line(O), 45)
halo = move(line(O, 31), 45)
first = add(sub(first, halo), line('M47.5 49 V71 A18.5 18.5 0 0 1 10.5 71 V60'))
second = sub(second, line(low.format(54), 31))
word, x = Path(), 0
for p, w in [
    (glyph('M10.5 100 V10.5 H34 A14 14 0 0 1 48.5 25 V44 A14 14 0 0 1 34 58.5 H10.5', 'M31 56 L53 108'), 69),
    (glyph('M10.5 0 V71 A18.5 18.5 0 0 0 47.5 71 V0'), 70),
    (glyph('M10.5 100 V0', 'M48.5 0 V100', 'M10 -4 L49 104'), 70),
    (glyph('M10.5 0 V89.5 H42'), 50),
    (add(first, second), 115),
    (glyph('M10.5 100 V10.5 H34 A14 14 0 0 1 48.5 25 V46 A14 14 0 0 1 34 60.5 H10.5'), 59)]:
    word = add(word, move(p, x)); x += w
out = pathlib.Path(__file__).parent.parent / 'src/design/logo.json'
out.parent.mkdir(exist_ok=True); out.write_text(json.dumps({'symbol': done(symbol), 'word': done(word)}))
print(out.stat().st_size, 'octets')
