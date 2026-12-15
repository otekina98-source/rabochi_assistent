/* One small, decorative layer shared by all pages. */
(() => {
  'use strict';
  const key = 'ra-winter-background';
  const svgNS = 'http://www.w3.org/2000/svg';
  function svgNode(name, attrs) {
    const node = document.createElementNS(svgNS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }
  function random(index, salt) {
    // Stable positions, with enough variation to avoid a band of matching flakes.
    const n = Math.sin((index + 1) * 83.1 + salt * 31.7) * 43758.5453;
    return n - Math.floor(n);
  }
  const palette = ['#b85471', '#537cae', '#48896f', '#b18138', '#8a66aa'];
  function addLamp(wire, x, y, n, radius) {
    const color = palette[n % palette.length];
    const lamp = svgNode('circle', { class: 'ra-winter-light',
      cx: x, cy: y, r: radius, fill: color, stroke: color,
      'stroke-width': 2.8, 'vector-effect': 'non-scaling-stroke' });
    lamp.style.setProperty('--light-delay', -(random(n, 1) * 8).toFixed(2) + 's');
    lamp.style.setProperty('--light-speed', (2.5 + random(n, 2) * 2.3).toFixed(2) + 's');
    wire.append(lamp);
  }
  function makeCrown() {
    // The top strip stays visible even when the workspace panels cover the backdrop.
    const wire = svgNode('svg', { class: 'ra-winter-crown', viewBox: '0 0 1000 32',
      preserveAspectRatio: 'none', focusable: 'false', 'aria-hidden': 'true' });
    let path = 'M 0 4';
    const sections = 8;
    for (let i = 0; i < sections; i++) {
      const x = i * 1000 / sections;
      const span = 1000 / sections;
      const y0 = i % 2 ? 10 : 4;
      const y1 = i % 2 ? 4 : 10;
      path += ` Q ${x + span / 2} 29 ${x + span} ${y1}`;
      for (let j = 0; j < 5; j++) {
        const t = (j + .55) / 5;
        const y = (1-t)*(1-t)*y0 + 2*t*(1-t)*29 + t*t*y1;
        addLamp(wire, x + span*t, y + 1.5, i*5 + j + i%3, 1.65);
      }
    }
    wire.prepend(svgNode('path', { d: path }));
    return wire;
  }
  function makeScene() {
    const scene = document.createElement('div');
    scene.className = 'ra-winter-scene';
    scene.setAttribute('aria-hidden', 'true');
    const wire = svgNode('svg', { class: 'ra-winter-wire', viewBox: '0 0 1000 1000',
      preserveAspectRatio: 'none', focusable: 'false' });
    const peaks = [[-40, 0], [1000, 180], [0, 365], [1000, 555], [0, 745], [1040, 945]];
    const paths = [];
    for (let i = 0; i < peaks.length - 1; i++) {
      const [x0, y0] = peaks[i], [x1, y1] = peaks[i + 1];
      paths.push(i === 0 ? 'M ' + x0 + ' ' + y0 : '');
      paths.push('Q ' + ((x0 + x1) / 2) + ' ' + ((y0 + y1) / 2 + 46) + ' ' + x1 + ' ' + y1);
    }
    wire.append(svgNode('path', { d: paths.join(' ') }));
    // Keep bulb proportions round when the viewport aspect ratio changes.
    for (let i = 0; i < peaks.length - 1; i++) {
      const [x0, y0] = peaks[i], [x1, y1] = peaks[i + 1];
      for (let j = 0; j < 11; j++) {
        const t = (j + .55) / 11;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t + 92 * t * (1 - t);
        const n = i * 11 + j;
        addLamp(wire, x, y, n, 2.2);
      }
    }
    scene.append(wire);
    for (let i = 0; i < 24; i++) {
      const flake = document.createElement('span');
      flake.className = 'ra-winter-flake';
      flake.textContent = i % 4 === 0 ? '❅' : '❄';
      const speed = 16 + random(i, 2) * 19;
      const props = {
        x: random(i, 3) * 100 + '%', y: random(i, 4) * 100 + '%',
        alpha: .24 + random(i, 5) * .20, size: 8 + random(i, 6) * 9 + 'px',
        speed: speed + 's', delay: -(random(i, 4) * speed) + 's',
        drift: (random(i, 7) - .5) * 110 + 'px'
      };
      for (const [k, v] of Object.entries(props)) flake.style.setProperty('--flake-' + k, v);
      scene.append(flake);
    }
    return scene;
  }
  let scene, crown;
  let enabled = false;
  const frame = document.createElement('div');
  frame.className = 'ra-winter-controls';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ra-winter-toggle';
  frame.append(button);
  document.body.append(frame);
  function setEnabled(next) {
    enabled = next;
    if (enabled) {
      scene ||= makeScene();
      crown ||= makeCrown();
      document.body.prepend(scene, crown);
    } else if (scene) {
      scene.remove();
      crown.remove();
    }
    document.body.classList.toggle('ra-winter-on', enabled);
    button.textContent = enabled ? 'Выключить праздничный фон' : 'Включить праздничный фон';
  }
  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  setEnabled(saved !== 'off');
  button.addEventListener('click', () => {
    setEnabled(!enabled);
    try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch {}
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) setEnabled(event.newValue !== 'off');
  });
  function visibility() {
    document.body.classList.toggle('ra-winter-paused', document.hidden);
  }
  document.addEventListener('visibilitychange', visibility);
  visibility();
})();
