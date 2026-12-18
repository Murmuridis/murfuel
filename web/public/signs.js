/* Рисунки дорожных знаков (упрощённые), SVG. */
window.MF_sign = function (kind, size) {
  var p = String(kind).split(':'), k = p[0], a = p[1] || '';
  var R = '#d32f2f', B = '#1565c0', s = '';
  var T = function (t, y, fs, fill) { return '<text x="50" y="' + y + '" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" font-size="' + fs + '" fill="' + fill + '">' + t + '</text>'; };
  if (k === 'stop') {
    var pts = [];
    for (var i = 0; i < 8; i++) { var an = Math.PI / 8 + i * Math.PI / 4; pts.push((50 + 48 * Math.cos(an)).toFixed(1) + ',' + (50 + 48 * Math.sin(an)).toFixed(1)); }
    s = '<polygon points="' + pts.join(' ') + '" fill="' + R + '" stroke="#fff" stroke-width="3"/>' + T('STOP', 60, 26, '#fff');
  } else if (k === 'yield') {
    s = '<polygon points="4,12 96,12 50,92" fill="#fff" stroke="' + R + '" stroke-width="10" stroke-linejoin="round"/>';
  } else if (k === 'warn') {
    var ic = a === 'child' ? '<circle cx="50" cy="52" r="7" fill="#000"/><rect x="45" y="60" width="10" height="16" rx="3" fill="#000"/><circle cx="64" cy="62" r="5" fill="#000"/><rect x="60" y="67" width="8" height="10" rx="2" fill="#000"/>'
      : a === 'works' ? '<circle cx="50" cy="52" r="6" fill="#000"/><rect x="44" y="58" width="12" height="16" rx="3" fill="#000"/><path d="M58 60 L72 70 L68 74 L56 66Z" fill="#000"/><path d="M34 76 L52 76 L43 62Z" fill="#000"/>'
      : '<rect x="30" y="50" width="40" height="22" rx="5" fill="#000"/><rect x="36" y="54" width="10" height="8" fill="#fff"/><rect x="54" y="54" width="10" height="8" fill="#fff"/><circle cx="40" cy="76" r="3.5" fill="#000"/><circle cx="60" cy="76" r="3.5" fill="#000"/>';
    s = '<polygon points="50,8 96,90 4,90" fill="#fff" stroke="' + R + '" stroke-width="10" stroke-linejoin="round"/>' + ic;
  } else if (k === 'priority') {
    s = '<polygon points="50,2 98,50 50,98 2,50" fill="#000"/><polygon points="50,5 95,50 50,95 5,50" fill="#fff"/><polygon points="50,13 87,50 50,87 13,50" fill="#ffc107"/>';
  } else if (k === 'cross') {
    s = '<rect x="4" y="4" width="92" height="92" rx="8" fill="' + B + '"/><polygon points="50,16 86,80 14,80" fill="#fff"/><circle cx="50" cy="38" r="5" fill="#000"/><path d="M50 44 L50 62 M50 50 L42 58 M50 50 L58 56 M50 62 L43 74 M50 62 L58 74" stroke="#000" stroke-width="4" stroke-linecap="round" fill="none"/>';
  } else if (k === 'oneway') {
    s = '<rect x="10" y="4" width="80" height="92" rx="8" fill="' + B + '"/><path d="M50 20 L50 80 M50 20 L34 38 M50 20 L66 38" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
  } else if (k === 'round') {
    s = '<circle cx="50" cy="50" r="48" fill="' + B + '" stroke="#fff" stroke-width="3"/>';
    for (var j = 0; j < 3; j++) {
      var a0 = -Math.PI / 2 + j * 2 * Math.PI / 3, sw = -1.45, r = 26;
      var x0 = 50 + r * Math.cos(a0), y0 = 50 + r * Math.sin(a0), a1 = a0 + sw, x1 = 50 + r * Math.cos(a1), y1 = 50 + r * Math.sin(a1);
      s += '<path d="M' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' A' + r + ' ' + r + ' 0 0 0 ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + '" stroke="#fff" stroke-width="7" fill="none"/>';
      var tx = Math.sin(a1), ty = -Math.cos(a1), nx = Math.cos(a1), ny = Math.sin(a1);
      var q = function (x, y) { return x.toFixed(1) + ',' + y.toFixed(1); };
      s += '<polygon points="' + q(x1 + tx * 11, y1 + ty * 11) + ' ' + q(x1 + nx * 9, y1 + ny * 9) + ' ' + q(x1 - nx * 9, y1 - ny * 9) + '" fill="#fff"/>';
    }
  } else {
    var blue = k === 'nopark' || k === 'nostop';
    s = '<circle cx="50" cy="50" r="48" fill="' + (blue ? B : '#fff') + '"/><circle cx="50" cy="50" r="43" fill="none" stroke="' + R + '" stroke-width="10"/>';
    if (k === 'noentry') s += '<circle cx="50" cy="50" r="38" fill="' + R + '"/><rect x="18" y="43" width="64" height="14" rx="2" fill="#fff"/>';
    else if (k === 'nopark') s += '<line x1="17" y1="83" x2="83" y2="17" stroke="' + R + '" stroke-width="9" stroke-linecap="round"/>';
    else if (k === 'nostop') s += '<path d="M20 80 L80 20 M20 20 L80 80" stroke="' + R + '" stroke-width="9" stroke-linecap="round"/>';
    else if (k === 'speed') s += T(a, 62, 40, '#000');
  }
  return '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '" role="img" aria-label="дорожный знак">' + s + '</svg>';
};
