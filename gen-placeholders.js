// Generuje własne placeholdery kart (SVG 5:7) do assets/placeholders/<id>.svg
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, 'assets', 'placeholders');
fs.mkdirSync(out, {recursive: true});

// id (nazwa pliku), nazwa na karcie, znacznik, kolor tła, kolor akcentu
const CARDS = [
  ['attack',     'Atak x2',            'x2',  '#c0392b', '#ffb199'],
  ['attackdead', 'Atak Umarłych',      'x3+', '#7b1e3a', '#f2a6c0'],
  ['cat',        'Kot',                '=',   '#8e5bd1', '#e0cdfa'],
  ['clair',      'Jasnowidz',          '?',   '#1f7a8c', '#a8e6f0'],
  ['clone',      'Sobowtór',           '2',   '#5c6b73', '#d3dde2'],
  ['dig',        'Głębszy Dobór',      'v',   '#b9770e', '#fbd68a'],
  ['explode',    'Kot-Bomba',          '!',   '#212121', '#ff8a65'],
  ['favor',      'Przysługa',          '+',   '#2e8b57', '#b7efc9'],
  ['feed',       'Nakarm Umarłego',    '>',   '#6d4c41', '#d7b8a8'],
  ['grave',      'Rabuś Grobów',       '#',   '#37474f', '#b0bec5'],
  ['nope',       'Veto!',              'X',   '#b71c1c', '#ff9e9e'],
  ['see',        'Zerknięcie x3',      '3',   '#1565c0', '#a9cdf7'],
  ['shufflenow', 'Tasuj TERAZ',        '~',   '#00897b', '#9ee6dc'],
  ['skip',       'Pas',                '>>',  '#f9a825', '#fff0a8'],
  ['superskip',  'Super Pas',          '>>>', '#ef6c00', '#ffd2a1'],
  ['zombie',     'Zombie-Kot',         'Z',   '#33691e', '#c5e89a'],
  ['back',       'Undead Paws',        '',    '#2b2145', '#7a6aa8']
];

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function paw(cx, cy, s, fill) {
  // własny znak łapy: duża poduszka + 4 palce
  return `<ellipse cx="${cx}" cy="${cy + s * 0.25}" rx="${s * 0.55}" ry="${s * 0.45}" fill="${fill}"/>` +
    [[-0.75, -0.25], [-0.28, -0.65], [0.28, -0.65], [0.75, -0.25]]
      .map(([dx, dy]) => `<ellipse cx="${cx + dx * s * 0.6}" cy="${cy + dy * s * 0.6}" rx="${s * 0.17}" ry="${s * 0.23}" fill="${fill}"/>`).join('');
}
for (const [id, name, mark, bg, ac] of CARDS) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 700" width="500" height="700">
<rect x="6" y="6" width="488" height="688" rx="34" fill="${bg}" stroke="${ac}" stroke-width="8"/>
<rect x="30" y="30" width="440" height="640" rx="24" fill="none" stroke="${ac}" stroke-opacity=".45" stroke-width="3"/>
${paw(250, 300, 150, ac)}
${mark ? `<text x="250" y="470" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="700" font-size="84" fill="#fff">${esc(mark)}</text>` : ''}
<text x="250" y="590" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="600" font-size="${name.length > 14 ? 38 : 46}" fill="#fff">${esc(name)}</text>
<text x="250" y="90" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="22" fill="${ac}" opacity=".9">PLACEHOLDER</text>
</svg>`;
  fs.writeFileSync(path.join(out, id + '.svg'), svg, 'utf8');
}
console.log('Wygenerowano ' + CARDS.length + ' placeholderów w ' + out);
