"""Compose Humaaans figures (CC BY 4.0, Pablo Stanley) into TestPool scenes.

Recolours the library blues to TestPool's emerald/teal/ink, strips Sketch
metadata, prefixes ids per figure, and writes lean SVGs.
Usage: python -I compose_illustrations.py <humaaans repo dir> <output dir>
"""
import os
import re
import sys

SRC, OUT = sys.argv[1], sys.argv[2]
FIG = os.path.join(SRC, 'Flat Assets', 'Humaaans')
SCENE = os.path.join(SRC, 'Flat Assets', 'Single Pieces', 'Scene')

RECOLOR = {
    '#1F28CF': '#10B981',  # main blue -> emerald
    '#2B44FF': '#14B8A6',  # bright blue -> teal
    '#2026A2': '#047857',  # deep blue -> emerald 700
    '#2F3676': '#134E4A',  # navy -> teal 900
    '#5C63AB': '#0D9488',  # muted blue -> teal 600
    '#8991DC': '#5EEAD4',  # light blue -> teal 300
    '#191847': '#0F172A',  # ink
    '#FF4133': '#FB7185',  # red -> coral
    '#DB2721': '#E11D48',  # dark red -> rose
}

TEAL, EMERALD, AMBER, CORAL, INK, MINT, SKY, VIOLET = (
    '#14B8A6', '#10B981', '#FBBF24', '#FB7185', '#0F172A', '#D1FAE5', '#38BDF8', '#8B5CF6')

_counter = [0]


def load(path):
    text = open(path, encoding='utf-8').read()
    vb = re.search(r'viewBox="([\d.\s-]+)"', text).group(1).split()
    w, h = float(vb[2]), float(vb[3])
    inner = re.search(r'<svg[^>]*>(.*)</svg>', text, re.S).group(1)
    inner = re.sub(r'<!--.*?-->', '', inner, flags=re.S)
    inner = re.sub(r'<title>.*?</title>|<desc>.*?</desc>', '', inner, flags=re.S)
    for old, new in RECOLOR.items():
        inner = re.sub(old, new, inner, flags=re.I)
    # Unique ids per placed figure so url(#...) refs never collide.
    _counter[0] += 1
    p = f'h{_counter[0]}-'
    inner = re.sub(r'id="([^"]+)"', lambda m: f'id="{p}{re.sub(r"[^A-Za-z0-9_-]", "-", m.group(1))}"', inner)
    inner = re.sub(r'url\(#([^)]+)\)', lambda m: f'url(#{p}{re.sub(r"[^A-Za-z0-9_-]", "-", m.group(1))})', inner)
    inner = re.sub(r'xlink:href="#([^"]+)"', lambda m: f'xlink:href="#{p}{re.sub(r"[^A-Za-z0-9_-]", "-", m.group(1))}"', inner)
    inner = re.sub(r'(\d+\.\d)\d+', r'\1', inner)  # 1 decimal is plenty at these sizes
    inner = re.sub(r'\s+', ' ', inner).strip()
    return w, h, inner


def place(kind, name, x, ground, s=1.0, flip=False, top=None):
    """Bottom of the figure sits on `ground` (or its top at `top`)."""
    w, h, inner = load(os.path.join(FIG if kind == 'fig' else SCENE, name + '.svg'))
    y = top if top is not None else ground - h * s
    if flip:
        t = f'translate({x + w * s:.1f},{y:.1f}) scale({-s},{s})'
    else:
        t = f'translate({x:.1f},{y:.1f}) scale({s})'
    # Outer group carries the animation so it never overrides the placement transform.
    return f'<g class="tp-fig"><g transform="{t}">{inner}</g></g>'


def svg(w, h, body, label):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'viewBox="0 0 {w} {h}" role="img" aria-label="{label}">'
        f'<!-- People: Humaaans by Pablo Stanley (humaaans.com), CC BY 4.0, recoloured and arranged for TestPool. -->'
        f'<style>{STYLE}</style>{body}</svg>'
    )


def ground(w, y, color='#F1F5F9', rx=None):
    return f'<ellipse cx="{w / 2}" cy="{y}" rx="{rx or w * 0.46}" ry="18" fill="{color}"/>'


def card(x, y, w=150, h=46, accent=EMERALD, done=True):
    check = (
        f'<circle cx="{x + 24}" cy="{y + h / 2}" r="12" fill="{accent}"/>'
        f'<path d="M{x + 18} {y + h / 2} l5 5 l9 -10" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
        if done else
        f'<circle cx="{x + 24}" cy="{y + h / 2}" r="11" fill="none" stroke="#CBD5E1" stroke-width="4"/>'
    )
    return (
        f'<g class="tp-card"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="#fff" stroke="#E2E8F0" stroke-width="3"/>'
        f'{check}<rect x="{x + 46}" y="{y + 14}" width="{w - 64}" height="8" rx="4" fill="#CBD5E1"/>'
        f'<rect x="{x + 46}" y="{y + 27}" width="{(w - 64) * 0.6:.0f}" height="7" rx="3.5" fill="#E2E8F0"/></g>'
    )


def big_check(cx, cy, r=46, color=EMERALD):
    return (
        f'<g class="tp-pop"><circle cx="{cx}" cy="{cy}" r="{r}" fill="{color}"/>'
        f'<path d="M{cx - r * 0.42} {cy + 2} l{r * 0.3} {r * 0.3} l{r * 0.55} -{r * 0.62}" stroke="#fff" '
        f'stroke-width="{r * 0.2:.0f}" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>'
    )


def confetti(w):
    bits = [
        (0.10, 40, CORAL, 'r'), (0.22, 90, AMBER, 'c'), (0.36, 30, TEAL, 't'), (0.5, 70, VIOLET, 'r'),
        (0.63, 25, SKY, 'c'), (0.76, 85, CORAL, 't'), (0.9, 45, EMERALD, 'r'), (0.3, 140, SKY, 'r'),
        (0.7, 150, AMBER, 'c'), (0.85, 170, TEAL, 'c'), (0.15, 175, VIOLET, 't'),
    ]
    out = []
    for i, (fx, y, c, k) in enumerate(bits):
        x = fx * w
        if k == 'r':
            out.append(f'<rect x="{x:.0f}" y="{y}" width="14" height="8" rx="2" fill="{c}" transform="rotate({(i * 37) % 90} {x:.0f} {y})"/>')
        elif k == 'c':
            out.append(f'<circle cx="{x:.0f}" cy="{y}" r="6" fill="{c}"/>')
        else:
            out.append(f'<path d="M{x:.0f} {y} l9 14 h-18 z" fill="{c}"/>')
    return '<g class="tp-confetti">' + ''.join(out) + '</g>'


def star(cx, cy, r, color=AMBER):
    import math
    pts = []
    for i in range(10):
        rr = r if i % 2 == 0 else r * 0.45
        a = math.pi / 2 + i * math.pi / 5
        pts.append(f'{cx + rr * math.cos(a):.1f},{cy - rr * math.sin(a):.1f}')
    return f'<polygon points="{" ".join(pts)}" fill="{color}"/>'


STYLE = (
    '.tp-fig,.tp-pop,.tp-card,.tp-confetti>*,.tp-clock{transform-box:fill-box;transform-origin:50% 100%}'
    '.tp-fig{animation:tp-sway 4.5s ease-in-out infinite}'
    '.tp-fig:nth-of-type(2n){animation-delay:-1.6s;animation-duration:5.2s}'
    '.tp-fig:nth-of-type(3n){animation-delay:-3s}'
    '@keyframes tp-sway{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-4px) rotate(.6deg)}}'
    '.tp-pop{transform-origin:50% 50%;animation:tp-pop 2.6s cubic-bezier(.3,1.6,.5,1) infinite}'
    '@keyframes tp-pop{0%{transform:scale(.6);opacity:0}18%{transform:scale(1);opacity:1}82%{transform:scale(1);opacity:1}100%{transform:scale(.9);opacity:0}}'
    '.tp-card{animation:tp-in .7s ease-out both}'
    '.tp-card:nth-of-type(2){animation-delay:.25s}.tp-card:nth-of-type(3){animation-delay:.5s}'
    '@keyframes tp-in{from{transform:translateX(24px);opacity:0}to{transform:none;opacity:1}}'
    '.tp-confetti>*{transform-origin:50% 50%;animation:tp-fall 3.4s ease-in-out infinite alternate}'
    '.tp-confetti>*:nth-child(3n){animation-delay:-1.1s}.tp-confetti>*:nth-child(3n+1){animation-delay:-2.2s;animation-duration:2.8s}'
    '@keyframes tp-fall{from{transform:translateY(-8px) rotate(0)}to{transform:translateY(14px) rotate(160deg)}}'
    '.tp-clock{transform-origin:50% 50%;animation:tp-tick 2s steps(2) infinite}'
    '@keyframes tp-tick{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}'
    '@media (prefers-reduced-motion:reduce){*{animation:none!important}}'
)

SCENES = {}

# Team: a mixed group, used for invites, leaderboards and the website.
W, H = 1140, 540
SCENES['team'] = svg(W, H, ground(W, 510) + ''.join([
    place('fig', 'standing-22', 0, 515),
    place('fig', 'sitting-4', 300, 515, 0.98),
    place('fig', 'standing-12', 560, 515, flip=True),
    place('fig', 'standing-19', 760, 515, flip=True),
]), 'A team working together')

# Celebrate: two people meeting with confetti (approved, month-end results).
W, H = 760, 540
SCENES['celebrate'] = svg(W, H, ground(W, 510) + confetti(W) + ''.join([
    place('fig', 'standing-13', 40, 515),
    place('fig', 'standing-10', 340, 515, flip=True),
]), 'People celebrating')

# Waiting: someone relaxed on a seat with a clock (empty states, not started).
W, H = 620, 470
clock = (
    f'<g class="tp-clock"><circle cx="500" cy="110" r="58" fill="#fff" stroke="{TEAL}" stroke-width="8"/>'
    f'<path d="M500 110 V75 M500 110 L528 126" stroke="{INK}" stroke-width="8" stroke-linecap="round"/></g>'
)
SCENES['waiting'] = svg(W, H, ground(W, 445) + clock + place('fig', 'sitting-8', 80, 450), 'Someone waiting')

# Testing: a tester at the screens (QA).
W, H = 900, 560
SCENES['testing'] = svg(W, H, ground(W, 530) + ''.join([
    place('scene', 'Wireframe', 250, 540, 0.85),
    place('fig', 'standing-11', 20, 535),
]), 'A tester checking screens')

# Work log: someone ticking off today's tasks (Team Work).
W, H = 700, 520
SCENES['worklog'] = svg(W, H, ground(W, 495) + ''.join([
    card(390, 90), card(440, 170, accent=TEAL), card(390, 250, done=False),
    place('fig', 'sitting-2', 60, 500),
]), 'Logging finished tasks')

# Review: an admin approving work.
W, H = 760, 520
SCENES['review'] = svg(W, H, ground(W, 495) + ''.join([
    card(380, 220, 190), big_check(560, 130),
    place('fig', 'standing-3', 30, 500),
]), 'Approving work')

# Problem (website): busy people, nobody can see who did what.
W, H = 960, 540
SCENES['problem'] = svg(W, H, ground(W, 510) + ''.join([
    place('scene', 'Whiteboard', 230, 470, 0.72),
    place('fig', 'standing-7', 10, 515),
    place('fig', 'standing-21', 600, 515, flip=True),
]), 'A busy team with no clear view of the work')

# Rewards (website): month-end podium.
W, H = 1000, 560
podium = (
    f'<rect x="300" y="380" width="120" height="150" rx="10" fill="{EMERALD}"/>'
    f'<rect x="420" y="320" width="120" height="210" rx="10" fill="{TEAL}"/>'
    f'<rect x="540" y="420" width="120" height="110" rx="10" fill="#5EEAD4"/>'
    f'<text x="480" y="440" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="64" fill="#fff">1</text>'
    + star(480, 250, 46)
)
SCENES['rewards'] = svg(W, H, ground(W, 530) + confetti(W) + podium + ''.join([
    place('fig', 'standing-23', 20, 535, 0.95),
    place('fig', 'standing-24', 630, 535, 0.95, flip=True),
]), 'Month-end winners on a podium')

os.makedirs(OUT, exist_ok=True)
for name, content in SCENES.items():
    with open(os.path.join(OUT, f'{name}.svg'), 'w', encoding='utf-8') as f:
        f.write(content)
    print(f'{name}.svg {len(content) // 1024} KB')
