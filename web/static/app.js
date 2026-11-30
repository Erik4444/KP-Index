'use strict';

/*
 * Aurora Watch dashboard. English is the default, ?lang=de switches to German.
 * Static English text lives in index.html, its German version in STRINGS.de.static.
 * Kp levels arrive from the API (`color`), so the thresholds are defined once,
 * in kp/models.py.
 */

const REFRESH_MS = 3 * 60 * 1000;
const INTERVAL_MS = 3 * 60 * 60 * 1000;
// Halfway between 4+ (4.33) and 5− (4.67): every bar above it is at least G1
const STORM_THRESHOLD = 4.5;

const LEVELS = ['quiet', 'unsettled', 'active', 'minor', 'moderate', 'strong', 'severe', 'extreme'];

const SCALE = [
  { level: 'quiet', kp: '0–2' },
  { level: 'unsettled', kp: '3' },
  { level: 'active', kp: '4' },
  { level: 'minor', kp: '5', g: 'G1' },
  { level: 'moderate', kp: '6', g: 'G2' },
  { level: 'strong', kp: '7', g: 'G3' },
  { level: 'severe', kp: '8, 9−', g: 'G4' },
  { level: 'extreme', kp: '9', g: 'G5' },
];

const STRINGS = {
  en: {
    locale: 'en-GB',
    levels: {
      quiet: 'Quiet',
      unsettled: 'Unsettled',
      active: 'Active',
      minor: 'Minor storm',
      moderate: 'Moderate storm',
      strong: 'Strong storm',
      severe: 'Severe storm',
      extreme: 'Extreme storm',
    },
    headline: {
      quiet: 'No aurora expected in Germany',
      unsettled: 'No aurora expected in Germany',
      active: 'Aurora at high latitudes only',
      minor: 'Aurora possible on the northern horizon at the coast',
      moderate: 'Aurora possible in northern Germany',
      strong: 'Aurora possible in northern and central Germany',
      severe: 'Aurora possible across most of Germany',
      extreme: 'Aurora likely across all of Germany',
    },
    hint: {
      quiet: 'The geomagnetic field is quiet. The aurora stays close to the polar regions.',
      unsettled: 'Slightly unsettled conditions. The aurora stays close to the polar regions.',
      active: 'Active conditions: aurora is likely in northern Scandinavia, but not visible from Germany.',
      minor: 'Minor geomagnetic storm. From the North Sea and Baltic coast a faint glow may show up low in the north, mostly on camera.',
      moderate: 'Moderate geomagnetic storm. Look north from a dark place; the aurora will stay low on the horizon.',
      strong: 'Strong geomagnetic storm. Look north from a dark place away from city lights.',
      severe: 'Severe geomagnetic storm. The aurora may be visible even in southern Germany.',
      extreme: 'Extreme geomagnetic storm. The aurora may appear high in the sky, even overhead.',
    },
    reach: {
      quiet: 'Auroral zone only',
      unsettled: 'Auroral zone only',
      active: 'Auroral zone only',
      minor: 'High latitudes',
      moderate: '≈ 55°',
      strong: '≈ 50°',
      severe: '≈ 45°',
      extreme: '≈ 40°',
    },
    germany: {
      quiet: 'Not visible',
      unsettled: 'Not visible',
      active: 'Not visible',
      minor: 'Coast only, low on the northern horizon (camera)',
      moderate: 'Northern Germany, low in the north',
      strong: 'Northern and central Germany',
      severe: 'Most of Germany',
      extreme: 'All of Germany, possibly overhead',
    },
    // Row labels when the table is shown as cards on small screens
    cardLabels: { reach: 'Aurora down to¹', germany: 'Germany' },
    source: {
      def: 'GFZ Potsdam, definitive',
      pre: 'GFZ Potsdam, preliminary',
      gfz: 'GFZ Potsdam',
      noaa: 'NOAA SWPC, estimate',
    },
    now: 'Now',
    justNow: 'just now',
    unavailable: 'Unavailable',
    errorCurrent: 'Current data could not be loaded. The page retries automatically.',
    errorUpdate: 'last update failed, retrying',
    errorHistory: 'The Kp history could not be loaded.',
    chartLabel: (from, to, max, at) =>
      `Bar chart of Kp values from ${from} to ${to} UTC. Highest value: Kp ${max} (${at}).`,
  },

  de: {
    locale: 'de-DE',
    levels: {
      quiet: 'Ruhig',
      unsettled: 'Unruhig',
      active: 'Aktiv',
      minor: 'Kleiner Sturm',
      moderate: 'Mäßiger Sturm',
      strong: 'Starker Sturm',
      severe: 'Schwerer Sturm',
      extreme: 'Extremer Sturm',
    },
    headline: {
      quiet: 'Kein Polarlicht in Deutschland zu erwarten',
      unsettled: 'Kein Polarlicht in Deutschland zu erwarten',
      active: 'Polarlicht nur in hohen Breiten',
      minor: 'Polarlicht am Nordhorizont an der Küste möglich',
      moderate: 'Polarlicht in Norddeutschland möglich',
      strong: 'Polarlicht in Nord- und Mitteldeutschland möglich',
      severe: 'Polarlicht in weiten Teilen Deutschlands möglich',
      extreme: 'Polarlicht in ganz Deutschland wahrscheinlich',
    },
    hint: {
      quiet: 'Das Erdmagnetfeld ist ruhig. Polarlichter bleiben nahe den Polargebieten.',
      unsettled: 'Leicht unruhige Bedingungen. Polarlichter bleiben nahe den Polargebieten.',
      active: 'Aktive Bedingungen: In Nordskandinavien sind Polarlichter wahrscheinlich, von Deutschland aus aber nicht sichtbar.',
      minor: 'Kleiner geomagnetischer Sturm. An Nord- und Ostsee kann tief im Norden ein schwacher Schimmer auftauchen, meist nur auf Fotos.',
      moderate: 'Mäßiger geomagnetischer Sturm. Von einem dunklen Ort nach Norden schauen; das Polarlicht bleibt tief am Horizont.',
      strong: 'Starker geomagnetischer Sturm. Von einem dunklen Ort abseits der Stadtlichter nach Norden schauen.',
      severe: 'Schwerer geomagnetischer Sturm. Polarlicht kann selbst in Süddeutschland sichtbar sein.',
      extreme: 'Extremer geomagnetischer Sturm. Polarlicht kann hoch am Himmel stehen, sogar im Zenit.',
    },
    reach: {
      quiet: 'Nur Polarlichtzone',
      unsettled: 'Nur Polarlichtzone',
      active: 'Nur Polarlichtzone',
      minor: 'Hohe Breiten',
      moderate: '≈ 55°',
      strong: '≈ 50°',
      severe: '≈ 45°',
      extreme: '≈ 40°',
    },
    germany: {
      quiet: 'Nicht sichtbar',
      unsettled: 'Nicht sichtbar',
      active: 'Nicht sichtbar',
      minor: 'Nur an der Küste, tief am Nordhorizont (Kamera)',
      moderate: 'Norddeutschland, tief im Norden',
      strong: 'Nord- und Mitteldeutschland',
      severe: 'Großteil Deutschlands',
      extreme: 'Ganz Deutschland, evtl. im Zenit',
    },
    cardLabels: { reach: 'Polarlicht bis¹', germany: 'Deutschland' },
    source: {
      def: 'GFZ Potsdam, endgültig',
      pre: 'GFZ Potsdam, vorläufig',
      gfz: 'GFZ Potsdam',
      noaa: 'NOAA SWPC, Schätzung',
    },
    now: 'Jetzt',
    justNow: 'gerade eben',
    unavailable: 'Nicht verfügbar',
    errorCurrent: 'Aktuelle Daten konnten nicht geladen werden. Die Seite versucht es automatisch erneut.',
    errorUpdate: 'letzte Aktualisierung fehlgeschlagen, neuer Versuch folgt',
    errorHistory: 'Der Kp-Verlauf konnte nicht geladen werden.',
    chartLabel: (from, to, max, at) =>
      `Balkendiagramm der Kp-Werte von ${from} bis ${to} UTC. Höchster Wert: Kp ${max} (${at}).`,
    static: {
      title: 'Aurora Watch – Kp-Index-Monitor',
      tagline: 'Kp-Index-Monitor · Deutschland',
      languageLabel: 'Sprache',
      currentKp: 'Aktueller Kp',
      loading: 'Lädt …',
      metaInterval: 'Intervall',
      metaSource: 'Quelle',
      metaUpdated: 'Abgerufen',
      chartTitle: 'Kp-Verlauf',
      rangeLabel: 'Zeitraum',
      range1: '24 Std.',
      range3: '3 Tage',
      range7: '7 Tage',
      range30: '30 Tage',
      chartNote: 'Drei-Stunden-Intervalle, Zeiten in UTC. Balken über der gestrichelten Linie erreichen Sturmstärke (ab Kp 5−, NOAA G1).',
      scaleTitle: 'Polarlicht-Sichtbarkeit nach Kp-Stufe',
      thKp: 'Kp',
      thLevel: 'Stufe',
      thReach: 'Polarlicht bis etwa¹',
      thGermany: 'In Deutschland (47–55° N)',
      scaleNote: '¹ Typische Ausdehnung Richtung Äquator in geomagnetischer Breite, nach den NOAA Space Weather Scales. In Mitteleuropa liegt die geomagnetische Breite einige Grad unter der geografischen. Die Spalte zu Deutschland ist nur ein grober Anhaltspunkt: Kp ist ein globaler Drei-Stunden-Index, und Dunkelheit, klarer Himmel und lokale Substürme zählen genauso.',
      aboutTitle: 'Was ist der Kp-Index?',
      aboutP1: 'Der Kp-Index ist das Standardmaß für die globale geomagnetische Aktivität. Für jedes Drei-Stunden-Intervall (00–03 UTC, 03–06 UTC, …) fasst er die Störung des Erdmagnetfelds an 13 Observatorien weltweit in einer Zahl zusammen, auf einer quasi-logarithmischen Skala von 0 (ruhig) bis 9 (extremer Sturm). Angegeben wird in Dritteln: 5− = 4,67, 5o = 5,00, 5+ = 5,33.',
      aboutP2: 'Ab Kp 5 spricht die NOAA von einem geomagnetischen Sturm (G1–G5). Je stärker der Sturm, desto weiter dehnt sich das Polarlichtoval von den Polargebieten Richtung Äquator aus. Deshalb ist Kp ein verbreiteter Anhaltspunkt für Polarlicht-Chancen in mittleren Breiten. Der Name steht für „planetarische Kennziffer“.',
      dataTitle: 'Datenquellen',
      dataP1: 'Die Kp-Werte stammen vom <a href="https://kp.gfz.de/">Kp-Dienst des GFZ Potsdam</a>, der den offiziellen Index erstellt. Das GFZ veröffentlicht vorläufige Werte nahezu in Echtzeit und ersetzt sie später durch endgültige.',
      dataP2: 'Hat das GFZ ein Intervall noch nicht veröffentlicht, greift der Monitor auf den <a href="https://www.swpc.noaa.gov/products/planetary-k-index">geschätzten planetaren Kp</a> des Space Weather Prediction Center (SWPC) der NOAA zurück. Ein Fingertipp oder Mauszeiger auf einem Balken zeigt, woher sein Wert stammt.',
      dataP3: 'Der Server hält die Quelldaten einige Minuten im Cache, die Seite aktualisiert sich alle drei Minuten. Die JSON-API dahinter ist unter <a href="/docs">/docs</a> dokumentiert.',
      footerData: 'Kp-Daten: <a href="https://kp.gfz.de/">GFZ German Research Centre for Geosciences</a> (<a href="https://doi.org/10.5880/Kp.0001">Matzka et al., 2021</a>), Lizenz <a href="https://creativecommons.org/licenses/by/4.0/deed.de">CC BY 4.0</a>. Ersatzwerte: <a href="https://www.swpc.noaa.gov/">NOAA SWPC</a>.',
      footerProject: 'Die Polarlicht-Hinweise sind grobe Anhaltspunkte, keine Vorhersage. Open Source (MIT) auf <a href="https://github.com/Erik4444/KP-Index">GitHub</a>.',
    },
  },
};

// ─── Setup ────────────────────────────────────────────────────────────────────

const lang = new URLSearchParams(location.search).get('lang') === 'de' ? 'de' : 'en';
const T = STRINGS[lang];
const $ = id => document.getElementById(id);
const rootStyle = getComputedStyle(document.documentElement);
const narrowScreen = matchMedia('(max-width: 640px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasChartJs = typeof Chart !== 'undefined';

const fmt = {
  dateTime: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
  time: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }),
  day: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', day: 'numeric', month: 'short' }),
  kp: new Intl.NumberFormat(T.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  relative: new Intl.RelativeTimeFormat(T.locale, { numeric: 'always' }),
};

let rangeDays = 3;
let readings = [];
let readingsDays = null;
let historyRequest = 0;
let chart = null;
let fetchedAt = null;
let currentFailed = false;

// ─── Helpers ──────────────────────────────────────────────────────────────────

const cssVar = name => rootStyle.getPropertyValue(name).trim();
const levelColor = level => cssVar(`--c-${level}`);

function withAlpha(hex, alpha) {
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0');
}

// 4.67 → "5−", 5 → "5", 5.33 → "5+"
function kpThirds(kp) {
  const thirds = Math.round(kp * 3);
  const whole = Math.floor((thirds + 1) / 3);
  return whole + { '-1': '−', 0: '', 1: '+' }[thirds - 3 * whole];
}

function formatInterval(iso) {
  const start = new Date(iso);
  const end = new Date(start.getTime() + INTERVAL_MS);
  return `${fmt.dateTime.format(start)}–${fmt.time.format(end)} UTC`;
}

// "Quiet", "G1 · Minor storm", …
function levelName(level) {
  const g = LEVELS.indexOf(level) - 2;
  return (g >= 1 ? `G${g} · ` : '') + T.levels[level];
}

function sourceLabel(reading) {
  if (reading.source === 'noaa') return T.source.noaa;
  return T.source[reading.status] ?? T.source.gfz;
}

function setLevel(el, level) {
  LEVELS.forEach(l => el.classList.remove(`lvl-${l}`));
  if (level) el.classList.add(`lvl-${level}`);
}

// ─── Static text and Kp table ─────────────────────────────────────────────────

function applyLanguage() {
  document.documentElement.lang = lang;
  document.querySelectorAll('.lang-switch a').forEach(a => {
    if (a.hreflang === lang) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });
  if (!T.static) return;

  document.title = T.static.title;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = T.static[el.dataset.i18n] ?? el.textContent;
  });
  // Only our own strings from STRINGS end up here, never data from the API
  document.querySelectorAll('[data-i18n-html]').forEach(el => {
    el.innerHTML = T.static[el.dataset.i18nHtml] ?? el.innerHTML;
  });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => {
    el.setAttribute('aria-label', T.static[el.dataset.i18nAria] ?? el.getAttribute('aria-label'));
  });
}

function buildScaleTable() {
  $('scale-body').innerHTML = SCALE.map(({ level, kp, g }) => `
    <tr class="lvl-${level}" data-level="${level}">
      <td class="col-kp"><span class="swatch" aria-hidden="true"></span>${kp}</td>
      <td class="col-level">${g ? `<strong>${g}</strong> · ` : ''}${T.levels[level]}<span class="now">${T.now}</span></td>
      <td data-label="${T.cardLabels.reach}">${T.reach[level]}</td>
      <td data-label="${T.cardLabels.germany}">${T.germany[level]}</td>
    </tr>`).join('');
}

// ─── Current Kp ───────────────────────────────────────────────────────────────

function renderCurrent(data) {
  const level = data.color;
  setLevel($('status'), level);
  $('kp-value').textContent = kpThirds(data.kp);
  $('kp-decimal').textContent = `Kp ${fmt.kp.format(data.kp)}`;
  $('level-name').textContent = levelName(level);
  $('status-headline').textContent = T.headline[level];
  $('status-hint').textContent = T.hint[level];
  $('meta-interval').textContent = formatInterval(data.timestamp);
  $('meta-source').textContent = sourceLabel(data);
  fetchedAt = new Date(data.fetched_at);
  renderUpdated();

  document.querySelectorAll('#scale-body tr').forEach(tr => {
    tr.classList.toggle('is-current', tr.dataset.level === level);
  });
}

function renderUpdated() {
  if (!fetchedAt) return;
  const minutes = Math.round((Date.now() - fetchedAt.getTime()) / 60000);
  let text = T.justNow;
  if (minutes >= 60) text = fmt.relative.format(-Math.round(minutes / 60), 'hour');
  else if (minutes >= 1) text = fmt.relative.format(-minutes, 'minute');

  const el = $('meta-updated');
  el.textContent = currentFailed ? `${text} (${T.errorUpdate})` : text;
  el.title = `${fmt.dateTime.format(fetchedAt)} UTC`;
}

async function updateCurrent() {
  try {
    const res = await fetch('/api/kp/current');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    currentFailed = false;
    renderCurrent(data);
  } catch (err) {
    console.error('Failed to load current Kp:', err);
    currentFailed = true;
    if (fetchedAt) {
      renderUpdated();  // keep showing the last good values
      return;
    }
    setLevel($('status'), null);
    $('level-name').textContent = T.unavailable;
    $('status-headline').textContent = T.errorCurrent;
  }
}

// ─── History chart ────────────────────────────────────────────────────────────

// Dashed line at storm level, drawn behind the bars
const stormLine = {
  id: 'stormLine',
  beforeDatasetsDraw({ ctx, chartArea, scales }) {
    const y = Math.round(scales.y.getPixelForValue(STORM_THRESHOLD)) + 0.5;
    ctx.save();
    ctx.strokeStyle = withAlpha(levelColor('minor'), 0.75);
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(chartArea.left, y);
    ctx.lineTo(chartArea.right, y);
    ctx.stroke();
    ctx.restore();
  },
};

// Hours between x-axis labels. Multiples of 24 put the labels on midnight UTC.
function labelStepHours(days) {
  const narrow = narrowScreen.matches;
  const steps = { 1: narrow ? 6 : 3, 3: narrow ? 24 : 12, 7: narrow ? 48 : 24, 30: narrow ? 240 : 120 };
  return steps[days] ?? 24;
}

function tickLabel(iso, stepHours) {
  const t = new Date(iso);
  if ((t.getTime() / 3_600_000) % stepHours !== 0) return '';
  return t.getUTCHours() === 0 ? fmt.day.format(t) : fmt.time.format(t);
}

// Each bar fades from its own top to the baseline, so low values stay visible
function barFill(ctx, color) {
  const { chart: c, raw } = ctx;
  if (!c.chartArea) return withAlpha(color, 0.6);
  const y = c.scales.y;
  const gradient = c.ctx.createLinearGradient(0, y.getPixelForValue(raw), 0, y.getPixelForValue(0));
  gradient.addColorStop(0, withAlpha(color, 0.85));
  gradient.addColorStop(1, withAlpha(color, 0.2));
  return gradient;
}

function showChartError(message) {
  if (chart) {
    chart.destroy();
    chart = null;
  }
  $('chart-error').textContent = message;
  $('chart-error').hidden = false;
}

function renderChart() {
  if (!hasChartJs || !readings.length) {
    showChartError(T.errorHistory);
    return;
  }
  $('chart-error').hidden = true;

  const data = readings;
  const colors = data.map(r => levelColor(r.color));
  const stepHours = labelStepHours(readingsDays);
  const faint = cssVar('--text-faint');
  const border = cssVar('--border');

  if (chart) chart.destroy();
  chart = new Chart($('kp-chart'), {
    type: 'bar',
    data: {
      labels: data.map(r => r.timestamp),
      datasets: [{
        data: data.map(r => r.kp),
        backgroundColor: ctx => barFill(ctx, colors[ctx.dataIndex]),
        borderColor: colors,
        borderWidth: 1,
        borderRadius: 3,
        borderSkipped: false,
        barPercentage: 0.85,
        categoryPercentage: 0.9,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reducedMotion ? false : { duration: 300 },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: cssVar('--bg-card'),
          borderColor: cssVar('--border-strong'),
          borderWidth: 1,
          titleColor: cssVar('--text'),
          bodyColor: cssVar('--text-muted'),
          padding: 10,
          displayColors: false,
          callbacks: {
            title: items => formatInterval(data[items[0].dataIndex].timestamp),
            label: item => {
              const r = data[item.dataIndex];
              return [`Kp ${kpThirds(r.kp)} (${fmt.kp.format(r.kp)}) · ${levelName(r.color)}`, sourceLabel(r)];
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: border },
          ticks: {
            color: faint,
            autoSkip: false,
            maxRotation: 0,
            callback: (_, index) => tickLabel(data[index].timestamp, stepHours),
          },
        },
        y: {
          min: 0,
          max: 9,
          grid: { color: withAlpha(border, 0.7) },
          border: { display: false },
          ticks: { stepSize: 1, color: faint },
        },
        // Right-hand axis naming the NOAA storm levels
        g: {
          position: 'right',
          min: 0,
          max: 9,
          grid: { display: false },
          border: { display: false },
          ticks: {
            stepSize: 1,
            font: { weight: '600' },
            color: ({ tick }) => (tick.value >= 5 ? levelColor(LEVELS[tick.value - 2]) : faint),
            callback: value => (value >= 5 ? `G${value - 4}` : ''),
          },
        },
      },
    },
    plugins: [stormLine],
  });

  const peak = data.reduce((a, b) => (b.kp > a.kp ? b : a));
  const end = new Date(new Date(data.at(-1).timestamp).getTime() + INTERVAL_MS);
  $('kp-chart').setAttribute('aria-label', T.chartLabel(
    fmt.dateTime.format(new Date(data[0].timestamp)),
    fmt.dateTime.format(end),
    kpThirds(peak.kp),
    formatInterval(peak.timestamp),
  ));
}

async function updateHistory() {
  const request = ++historyRequest;
  const days = rangeDays;
  try {
    const res = await fetch(`/api/kp/history?days=${days}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (request !== historyRequest) return;  // another range was picked meanwhile
    readings = data.readings;
    readingsDays = days;
    renderChart();
  } catch (err) {
    if (request !== historyRequest) return;
    console.error('Failed to load Kp history:', err);
    // A failed periodic refresh keeps the chart; a failed range switch must not show stale data
    if (readingsDays !== days || !readings.length) showChartError(T.errorHistory);
  }
}

// ─── Wiring ───────────────────────────────────────────────────────────────────

document.querySelectorAll('.range button').forEach(button => {
  button.addEventListener('click', () => {
    rangeDays = Number(button.dataset.days);
    document.querySelectorAll('.range button').forEach(b => {
      b.setAttribute('aria-pressed', String(b === button));
    });
    updateHistory();
  });
});

narrowScreen.addEventListener('change', () => {
  if (readings.length) renderChart();
});

function refresh() {
  updateCurrent();
  updateHistory();
}

if (hasChartJs) {
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 11;
}
applyLanguage();
buildScaleTable();
refresh();
setInterval(refresh, REFRESH_MS);
setInterval(renderUpdated, 30_000);
