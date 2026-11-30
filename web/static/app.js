'use strict';

/*
 * Aurora Watch dashboard. English is the default, ?lang=de switches to German.
 * Static English text lives in index.html, its German version in STRINGS.de.static.
 * Kp levels arrive from the API (`color`), so the thresholds are defined once,
 * in kp/models.py.
 */

const REFRESH_MS = 3 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const KP_MS = 3 * HOUR_MS;
const HP30_MS = HOUR_MS / 2;
const L1_DISTANCE_KM = 1.5e6;
// Halfway between 4+ (4.33) and 5− (4.67): every bar above it is at least G1
const STORM_THRESHOLD = 4.5;
// Night shading: dark enough for aurora once the Sun is 12° below the horizon
// (nautical twilight), seen from the middle of Germany
const GERMANY = { lat: 51, lon: 10 };
const DARK_SUN_ELEVATION = -12;
// Bars at least this wide (px) carry their value as a label
const LABEL_MIN_BAR_PX = 16;

const LEVELS = ['quiet', 'unsettled', 'active', 'minor', 'moderate', 'strong', 'severe', 'extreme'];
const STORM_LEVELS = LEVELS.slice(3);  // G1 … G5

// NOAA's codes for the spacecraft at L1
const SPACECRAFT = { SOLAR1: 'SOLAR-1 (NOAA)', ACE: 'ACE (NASA)', IMAP: 'IMAP (NASA)', DSCOVR: 'DSCOVR (NOAA)' };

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
    // Paraphrased from the NOAA Space Weather Scales
    spacecraft: {
      minor: 'Minor impact on satellite operations possible',
      moderate: 'Ground control may need to correct orientation; changing drag affects orbit predictions',
      strong: 'Surface charging possible; more drag in low Earth orbit; orientation problems may need correcting',
      severe: 'Surface charging and tracking problems; orientation may need correcting',
      extreme: 'Extensive surface charging; problems with orientation, uplink, downlink and tracking',
    },
    navigation: {
      minor: '–',
      moderate: 'HF radio can fade at higher latitudes',
      strong: 'Intermittent problems with satellite and low-frequency radio navigation; HF radio intermittent',
      severe: 'HF radio sporadic; satellite navigation degraded for hours; low-frequency radio navigation disrupted',
      extreme: 'HF radio may be impossible in many areas for one to two days; satellite navigation degraded for days',
    },
    // Row labels when tables are shown as cards on small screens
    cardLabels: {
      reach: 'Aurora down to¹',
      germany: 'Germany',
      spacecraft: 'Spacecraft',
      navigation: 'Navigation and radio',
    },
    source: {
      def: 'GFZ Potsdam, definitive',
      pre: 'GFZ Potsdam, preliminary',
      gfz: 'GFZ Potsdam',
      noaa: 'NOAA SWPC, estimate',
      forecast: 'NOAA SWPC, forecast',
    },
    now: 'Now',
    nowMarker: 'now',
    forecast: 'Forecast',
    forecastPeak: (kp, level) => `up to Kp ${kp} (${level})`,
    southward: 'southward',
    northward: 'northward',
    justNow: 'just now',
    unavailable: 'Unavailable',
    errorCurrent: 'Current data could not be loaded. The page retries automatically.',
    errorUpdate: 'last update failed, retrying',
    errorHistory: 'The Kp history could not be loaded.',
    errorWind: 'Solar wind data could not be loaded.',
    chartLabel: (from, to, max, at) =>
      `Bar chart of Kp values from ${from} to ${to} UTC. Highest measured value: Kp ${max} (${at}).`,
    chartForecastLabel: (max) => ` NOAA forecast up to Kp ${max}.`,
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
    spacecraft: {
      minor: 'Geringe Auswirkungen auf den Satellitenbetrieb möglich',
      moderate: 'Bodenkontrolle muss evtl. die Lage korrigieren; veränderter Luftwiderstand verfälscht Bahnvorhersagen',
      strong: 'Oberflächenaufladung möglich; mehr Luftwiderstand im niedrigen Orbit; Lageprobleme müssen evtl. korrigiert werden',
      severe: 'Oberflächenaufladung und Probleme bei der Bahnverfolgung; Lage muss evtl. korrigiert werden',
      extreme: 'Starke Oberflächenaufladung; Probleme mit Lage, Uplink, Downlink und Bahnverfolgung',
    },
    navigation: {
      minor: '–',
      moderate: 'Kurzwellenfunk kann in höheren Breiten schwinden',
      strong: 'Zeitweise Probleme bei Satelliten- und Langwellennavigation; Kurzwellenfunk zeitweise gestört',
      severe: 'Kurzwellenfunk sporadisch; Satellitennavigation stundenlang beeinträchtigt; Langwellennavigation gestört',
      extreme: 'Kurzwellenfunk vielerorts ein bis zwei Tage womöglich unmöglich; Satellitennavigation tagelang beeinträchtigt',
    },
    cardLabels: {
      reach: 'Polarlicht bis¹',
      germany: 'Deutschland',
      spacecraft: 'Raumfahrzeuge',
      navigation: 'Navigation und Funk',
    },
    source: {
      def: 'GFZ Potsdam, endgültig',
      pre: 'GFZ Potsdam, vorläufig',
      gfz: 'GFZ Potsdam',
      noaa: 'NOAA SWPC, Schätzung',
      forecast: 'NOAA SWPC, Prognose',
    },
    now: 'Jetzt',
    nowMarker: 'jetzt',
    forecast: 'Prognose',
    forecastPeak: (kp, level) => `bis Kp ${kp} (${level})`,
    southward: 'südwärts',
    northward: 'nordwärts',
    justNow: 'gerade eben',
    unavailable: 'Nicht verfügbar',
    errorCurrent: 'Aktuelle Daten konnten nicht geladen werden. Die Seite versucht es automatisch erneut.',
    errorUpdate: 'letzte Aktualisierung fehlgeschlagen, neuer Versuch folgt',
    errorHistory: 'Der Kp-Verlauf konnte nicht geladen werden.',
    errorWind: 'Die Sonnenwind-Daten konnten nicht geladen werden.',
    chartLabel: (from, to, max, at) =>
      `Balkendiagramm der Kp-Werte von ${from} bis ${to} UTC. Höchster gemessener Wert: Kp ${max} (${at}).`,
    chartForecastLabel: (max) => ` NOAA-Prognose bis Kp ${max}.`,
    static: {
      title: 'Aurora Watch – Kp-Index-Monitor',
      tagline: 'Kp-Index-Monitor · Deutschland',
      languageLabel: 'Sprache',
      currentKp: 'Aktueller Kp',
      loading: 'Lädt …',
      metaInterval: 'Intervall',
      metaSource: 'Quelle',
      metaUpdated: 'Abgerufen',
      metaHp30: 'Hp30 (30 Min.)',
      metaForecast: 'Prognose, nächste 24 Std.',
      windTitle: 'Sonnenwind bei L1',
      windSpeed: 'Geschwindigkeit',
      windDensity: 'Dichte',
      windBz: 'Bz (Nord–Süd)',
      windBt: 'Bt (Gesamtfeld)',
      windNote: 'Gemessen am Lagrange-Punkt L1, etwa 1,5 Millionen km sonnenwärts; die Linien zeigen die letzten 6 Stunden. Bei der aktuellen Geschwindigkeit erreicht der Sonnenwind die Erde in etwa <span id="wind-eta">–</span> Minuten. Ein südwärts gerichtetes (negatives) Bz lässt Energie des Sonnenwinds in die Magnetosphäre: Bz unter etwa −10 nT über mehrere Stunden führt typischerweise zu einem starken Sturm.',
      chartTitle: 'Kp-Verlauf',
      rangeLabel: 'Zeitraum',
      range1: '24 Std.',
      range3: '3 Tage',
      range7: '7 Tage',
      range30: '30 Tage',
      legendQuiet: 'Ruhig (Kp 0–3)',
      legendActive: 'Aktiv (Kp 4)',
      legendStorm: 'Sturm (ab Kp 5−)',
      legendForecast: 'Prognose (NOAA)',
      legendHp30: 'Hp30 (30 Min.)',
      legendNight: 'Dunkel in Mitteldeutschland',
      chartNote: 'Zeiten in UTC. Jeder Balken ist ein Drei-Stunden-Intervall; Balken über der gestrichelten Linie erreichen Sturmstärke. Schraffierte Balken rechts von „jetzt“ sind die Prognose der NOAA. Grau hinterlegt: In der Mitte Deutschlands steht die Sonne mehr als 12° unter dem Horizont, dunkel genug für Polarlicht.',
      scaleTitle: 'Polarlicht-Sichtbarkeit nach Kp-Stufe',
      thKp: 'Kp',
      thLevel: 'Stufe',
      thReach: 'Polarlicht bis etwa¹',
      thGermany: 'In Deutschland (47–55° N)',
      scaleNote: '¹ Typische Ausdehnung Richtung Äquator in geomagnetischer Breite, nach den NOAA Space Weather Scales. In Mitteleuropa liegt die geomagnetische Breite einige Grad unter der geografischen. Die Spalte zu Deutschland ist nur ein grober Anhaltspunkt: Kp ist ein globaler Drei-Stunden-Index, und Dunkelheit, klarer Himmel und lokale Substürme zählen genauso.',
      satTitle: 'Was geomagnetische Stürme für Raumfahrzeuge bedeuten',
      thSpacecraft: 'Satellitenbetrieb',
      thNavigation: 'Navigation und Funk',
      satExample: '<strong>Beispiel:</strong> Im Februar 2022 erhöhte ein kleiner geomagnetischer Sturm (G1) den Luftwiderstand in rund 210 km Höhe um bis zu 50 Prozent. 38 der 49 am 3. Februar gestarteten Starlink-Satelliten erreichten ihre Zielbahn nie und verglühten (<a href="https://doi.org/10.1029/2022SW003193">Fang et al., 2022</a>).',
      satNote: 'Auswirkungen nach den NOAA Space Weather Scales. Mehr Luftwiderstand trifft vor allem Satelliten im niedrigen Erdorbit, Oberflächenaufladung vor allem Raumfahrzeuge in höheren Bahnen wie der geostationären.',
      aboutTitle: 'Was ist der Kp-Index?',
      aboutP1: 'Der Kp-Index ist das Standardmaß für die globale geomagnetische Aktivität. Für jedes Drei-Stunden-Intervall (00–03 UTC, 03–06 UTC, …) fasst er die Störung des Erdmagnetfelds an 13 Observatorien weltweit in einer Zahl zusammen, auf einer quasi-logarithmischen Skala von 0 (ruhig) bis 9 (extremer Sturm). Angegeben wird in Dritteln: 5− = 4,67, 5o = 5,00, 5+ = 5,33.',
      aboutP2: 'Ab Kp 5 spricht die NOAA von einem geomagnetischen Sturm (G1–G5). Je stärker der Sturm, desto weiter dehnt sich das Polarlichtoval von den Polargebieten Richtung Äquator aus. Deshalb ist Kp ein verbreiteter Anhaltspunkt für Polarlicht-Chancen in mittleren Breiten. Der Name steht für „planetarische Kennziffer“.',
      aboutP3: 'Hp30 ist das halbstündliche Gegenstück des GFZ zu Kp: ähnlich hergeleitet, aber alle 30 Minuten und ohne Obergrenze bei 9. Er zeigt deshalb kurze Aktivitätsschübe und die Spitzen extremer Stürme, die der Drei-Stunden-Wert Kp glättet.',
      dataTitle: 'Datenquellen',
      dataP1: 'Kp und Hp30 kommen vom <a href="https://kp.gfz.de/">GFZ Potsdam</a>, das den offiziellen Kp-Index erstellt. Das GFZ veröffentlicht vorläufige Werte nahezu in Echtzeit und ersetzt sie später durch endgültige.',
      dataP2: 'Hat das GFZ ein Intervall noch nicht veröffentlicht, greift der Monitor auf den <a href="https://www.swpc.noaa.gov/products/planetary-k-index">geschätzten planetaren Kp</a> des Space Weather Prediction Center (SWPC) der NOAA zurück. Auch die Kp-Prognose und der Echtzeit-Sonnenwind stammen vom SWPC. Ein Fingertipp oder Mauszeiger auf einem Balken zeigt, woher sein Wert stammt.',
      dataP3: 'Der Server hält die Quelldaten einige Minuten im Cache, die Seite aktualisiert sich alle drei Minuten. Die JSON-API dahinter ist unter <a href="/docs">/docs</a> dokumentiert.',
      footerData: 'Kp und Hp30: <a href="https://kp.gfz.de/">GFZ German Research Centre for Geosciences</a> (<a href="https://doi.org/10.5880/Kp.0001">Matzka et al., 2021</a>; <a href="https://doi.org/10.22541/essoar.171838396.68563140/v1">Yamazaki et al., 2024</a>), Lizenz <a href="https://creativecommons.org/licenses/by/4.0/deed.de">CC BY 4.0</a>. Geschätzter Kp, Prognose und Sonnenwind: <a href="https://www.swpc.noaa.gov/">NOAA SWPC</a>.',
      footerProject: 'Die Polarlicht-Hinweise sind grobe Anhaltspunkte, keine Vorhersage. Open Source (MIT) auf <a href="https://github.com/Erik4444/KP-Index">GitHub</a>.',
    },
  },
};

// ─── Setup ────────────────────────────────────────────────────────────────────

const params = new URLSearchParams(location.search);
const lang = params.get('lang') === 'de' ? 'de' : 'en';
const T = STRINGS[lang];
const $ = id => document.getElementById(id);
const rootStyle = getComputedStyle(document.documentElement);
const narrowScreen = matchMedia('(max-width: 700px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasChartJs = typeof Chart !== 'undefined';

const fmt = {
  dateTime: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
  time: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }),
  day: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', day: 'numeric', month: 'short' }),
  kp: new Intl.NumberFormat(T.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  whole: new Intl.NumberFormat(T.locale, { maximumFractionDigits: 0 }),
  tenth: new Intl.NumberFormat(T.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  signed: new Intl.NumberFormat(T.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }),
  relative: new Intl.RelativeTimeFormat(T.locale, { numeric: 'always' }),
};

let rangeDays = 3;
// What the chart shows: Kp and Hp30 for `days`, plus NOAA's forecast
let chartData = { days: null, kp: [], hp30: [], forecast: [] };
// Legend toggles. Hp30 is opt-in: its 30-minute steps on top of the bars make the chart harder to read.
const visible = { forecast: true, hp30: false };
let chartRequest = 0;
let chart = null;
let fetchedAt = null;
let currentFailed = false;

// ─── Helpers ──────────────────────────────────────────────────────────────────

const cssVar = name => rootStyle.getPropertyValue(name).trim();
const levelColor = level => cssVar(`--c-${level}`);

function withAlpha(hex, alpha) {
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0');
}

// Mixes a tone towards the text colour; gives the pale pastel bars a visible edge
function shade(hex, amount = 0.35) {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const text = rgb(cssVar('--text'));
  return '#' + rgb(hex)
    .map((v, i) => Math.round(v + (text[i] - v) * amount).toString(16).padStart(2, '0'))
    .join('');
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

// 4.67 → "5−", 5 → "5", 5.33 → "5+"
function kpThirds(kp) {
  const thirds = Math.round(kp * 3);
  const whole = Math.floor((thirds + 1) / 3);
  return whole + { '-1': '−', 0: '', 1: '+' }[thirds - 3 * whole];
}

function formatSpan(startMs, lengthMs) {
  return `${fmt.dateTime.format(new Date(startMs))}–${fmt.time.format(new Date(startMs + lengthMs))} UTC`;
}

const formatInterval = iso => formatSpan(Date.parse(iso), KP_MS);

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

const peakOf = readings => readings.reduce((a, b) => (b.kp > a.kp ? b : a));

// ─── Static text and tables ───────────────────────────────────────────────────

function applyLanguage() {
  document.documentElement.lang = lang;
  document.querySelectorAll('.lang-switch a').forEach(a => {
    // Keep any other URL parameters when switching the language
    const target = new URLSearchParams(params);
    target.set('lang', a.hreflang);
    a.href = `?${target}`;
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

function buildTables() {
  const now = `<span class="now">${T.now}</span>`;
  $('scale-body').innerHTML = SCALE.map(({ level, kp, g }) => `
    <tr class="lvl-${level}" data-level="${level}">
      <td class="col-kp"><span class="swatch" aria-hidden="true"></span>${kp}</td>
      <td class="col-level">${g ? `<strong>${g}</strong> · ` : ''}${T.levels[level]}${now}</td>
      <td data-label="${T.cardLabels.reach}">${T.reach[level]}</td>
      <td data-label="${T.cardLabels.germany}">${T.germany[level]}</td>
    </tr>`).join('');

  $('sat-body').innerHTML = STORM_LEVELS.map((level, i) => `
    <tr class="lvl-${level}" data-level="${level}">
      <td class="col-level"><strong>G${i + 1}</strong> · ${T.levels[level]}${now}</td>
      <td data-label="${T.cardLabels.spacecraft}">${T.spacecraft[level]}</td>
      <td data-label="${T.cardLabels.navigation}">${T.navigation[level]}</td>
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

  document.querySelectorAll('tbody tr[data-level]').forEach(tr => {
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

// Latest Hp30 value and the forecast peak of the next 24 hours
function renderOutlook() {
  const hp30 = chartData.hp30.at(-1);
  if (hp30) {
    const from = Date.parse(hp30.timestamp);
    const span = `${fmt.time.format(new Date(from))}–${fmt.time.format(new Date(from + HP30_MS))} UTC`;
    $('meta-hp30').textContent = `${kpThirds(hp30.hp30)} · ${span}`;
  } else {
    $('meta-hp30').textContent = '–';
  }

  const soon = chartData.forecast.filter(r => Date.parse(r.timestamp) < Date.now() + 24 * HOUR_MS);
  if (soon.length) {
    const peak = peakOf(soon);
    $('meta-forecast').textContent = T.forecastPeak(kpThirds(peak.kp), levelName(peak.color));
  } else {
    $('meta-forecast').textContent = '–';
  }
}

async function updateCurrent() {
  try {
    const data = await getJson('/api/kp/current');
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

// ─── Solar wind ───────────────────────────────────────────────────────────────

function latestValue(samples, key) {
  for (let i = samples.length - 1; i >= 0; i--) {
    if (samples[i][key] != null) return samples[i][key];
  }
  return null;
}

function sparkline(svg, values, withZeroLine = false) {
  const width = 120;
  const height = 32;
  const points = values.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (points.length < 2) {
    svg.innerHTML = '';
    return;
  }
  let min = Math.min(...points.map(([, v]) => v));
  let max = Math.max(...points.map(([, v]) => v));
  if (withZeroLine) {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  const x = i => ((i / (values.length - 1)) * width).toFixed(1);
  const y = v => (height - 2 - ((v - min) / (max - min || 1)) * (height - 4)).toFixed(1);
  const zero = withZeroLine ? `<line class="spark-zero" x1="0" x2="${width}" y1="${y(0)}" y2="${y(0)}"/>` : '';
  svg.innerHTML = `${zero}<polyline class="spark-line" points="${points.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')}"/>`;
}

function renderSolarWind({ source, samples }) {
  const speed = latestValue(samples, 'speed');
  const density = latestValue(samples, 'density');
  const bz = latestValue(samples, 'bz');
  const bt = latestValue(samples, 'bt');
  const show = (value, format) => (value == null ? '–' : format.format(value));

  const spacecraft = SPACECRAFT[source] ?? source;
  const time = `${fmt.time.format(new Date(samples.at(-1).timestamp))} UTC`;
  $('wind-meta').textContent = spacecraft ? `${spacecraft} · ${time}` : time;
  $('wind-speed').textContent = show(speed, fmt.whole);
  $('wind-density').textContent = show(density, fmt.tenth);
  $('wind-bz').textContent = show(bz, fmt.signed).replace('-', '−');
  $('wind-bz-dir').textContent = bz ? (bz < 0 ? T.southward : T.northward) : '';
  $('wind-bt').textContent = show(bt, fmt.tenth);
  // Storm criteria after Gonzalez et al.: about −5 nT for hours means moderate, −10 nT intense storms
  $('tile-bz').classList.toggle('is-elevated', bz != null && bz <= -5 && bz > -10);
  $('tile-bz').classList.toggle('is-high', bz != null && bz <= -10);

  const eta = $('wind-eta');
  if (eta) eta.textContent = speed ? fmt.whole.format(Math.round(L1_DISTANCE_KM / speed / 60 / 5) * 5) : '–';

  sparkline($('spark-speed'), samples.map(s => s.speed));
  sparkline($('spark-density'), samples.map(s => s.density));
  sparkline($('spark-bz'), samples.map(s => s.bz), true);
  sparkline($('spark-bt'), samples.map(s => s.bt));
}

async function updateSolarWind() {
  try {
    renderSolarWind(await getJson('/api/solar-wind'));
    $('wind-error').hidden = true;
  } catch (err) {
    console.error('Failed to load solar wind:', err);
    $('wind-error').textContent = T.errorWind;
    $('wind-error').hidden = false;
  }
}

// ─── Chart ────────────────────────────────────────────────────────────────────

// Dashed line at storm level, drawn behind the bars
const stormLine = {
  id: 'stormLine',
  beforeDatasetsDraw({ ctx, chartArea, scales }) {
    const y = Math.round(scales.y.getPixelForValue(STORM_THRESHOLD)) + 0.5;
    ctx.save();
    ctx.strokeStyle = withAlpha(cssVar('--accent'), 0.8);
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(chartArea.left, y);
    ctx.lineTo(chartArea.right, y);
    ctx.stroke();
    ctx.restore();
  },
};

// Vertical marker at the current time, between measurements and forecast
const nowLine = {
  id: 'nowLine',
  afterDatasetsDraw({ ctx, chartArea, scales }) {
    const now = Date.now();
    if (now < scales.x.min || now > scales.x.max) return;
    const x = Math.round(scales.x.getPixelForValue(now)) + 0.5;
    ctx.save();
    ctx.strokeStyle = cssVar('--text-muted');
    ctx.fillStyle = cssVar('--text-muted');
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.font = `11px ${cssVar('--font-mono')}`;
    ctx.textAlign = 'center';
    ctx.fillText(T.nowMarker, x, chartArea.top - 6);
    ctx.restore();
  },
};

// Sun elevation in degrees, low-precision formula of the Astronomical Almanac
// (good to a fraction of a degree, plenty for shading nights)
function sunElevation(ms, latDeg, lonDeg) {
  const rad = Math.PI / 180;
  const d = ms / 86_400_000 - 10_957.5;  // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * rad;
  const lambda = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const epsilon = (23.439 - 0.00000036 * d) * rad;
  const rightAscension = Math.atan2(Math.cos(epsilon) * Math.sin(lambda), Math.cos(lambda));
  const declination = Math.asin(Math.sin(epsilon) * Math.sin(lambda));
  const hourAngle = (280.46061837 + 360.98564736629 * d + lonDeg) * rad - rightAscension;
  const lat = latDeg * rad;
  return Math.asin(
    Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle),
  ) / rad;
}

// Time spans in which it is dark in central Germany, sampled every 10 minutes
const darkCache = new Map();
function darkIntervals(from, to) {
  const key = `${from}-${to}`;
  if (!darkCache.has(key)) {
    const step = 10 * 60 * 1000;
    const spans = [];
    let start = null;
    for (let t = from; t <= to; t += step) {
      const dark = sunElevation(t, GERMANY.lat, GERMANY.lon) < DARK_SUN_ELEVATION;
      if (dark && start === null) start = t;
      if (!dark && start !== null) {
        spans.push([start, t]);
        start = null;
      }
    }
    if (start !== null) spans.push([start, to]);
    darkCache.clear();
    darkCache.set(key, spans);
  }
  return darkCache.get(key);
}

// Night bands, drawn first so grid lines and bars stay on top
const nightBands = {
  id: 'nightBands',
  beforeDraw({ ctx, chartArea: area, scales: { x } }) {
    if (!area) return;
    ctx.save();
    ctx.fillStyle = cssVar('--bg-raised');
    for (const [from, to] of darkIntervals(x.min, x.max)) {
      const left = Math.max(area.left, x.getPixelForValue(from));
      const right = Math.min(area.right, x.getPixelForValue(to));
      if (right > left) ctx.fillRect(left, area.top, right - left, area.bottom - area.top);
    }
    ctx.restore();
  },
};

// Value on top of each bar when there is room, otherwise only on the highest measured one
const valueLabels = {
  id: 'valueLabels',
  afterDatasetsDraw(c) {
    const bars = c.getDatasetMeta(0).data;
    const points = c.data.datasets[0].data;
    if (!bars.length) return;
    const roomy = bars[0].width >= LABEL_MIN_BAR_PX;
    let peak = -1;
    points.forEach((p, i) => {
      if (p.kind === 'measured' && (peak < 0 || p.y > points[peak].y)) peak = i;
    });

    const { ctx } = c;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    bars.forEach((bar, i) => {
      if (!roomy && i !== peak) return;
      ctx.font = `${i === peak ? 700 : 400} 11px ${cssVar('--font-mono')}`;
      ctx.fillStyle = i === peak ? cssVar('--text') : cssVar('--text-muted');
      ctx.fillText(kpThirds(points[i].y), bar.x, bar.y - 3);
    });
    ctx.restore();
  },
};

// Diagonal hatching for forecast bars, drawn at device resolution
const hatchCache = new Map();
function hatch(c, color) {
  if (!hatchCache.has(color)) {
    const ratio = window.devicePixelRatio || 1;
    const size = 6;
    const tile = document.createElement('canvas');
    tile.width = tile.height = size * ratio;
    const g = tile.getContext('2d');
    g.scale(ratio, ratio);
    g.strokeStyle = shade(color);
    g.lineWidth = 1;
    g.beginPath();
    for (const offset of [-size, 0, size]) {  // three diagonals keep the tile seamless
      g.moveTo(offset, size);
      g.lineTo(offset + size, 0);
    }
    g.stroke();
    const pattern = c.ctx.createPattern(tile, 'repeat');
    pattern.setTransform(new DOMMatrix().scale(1 / ratio));
    hatchCache.set(color, pattern);
  }
  return hatchCache.get(color);
}

function barBackground(ctx) {
  const point = ctx.raw;
  if (!point) return 'transparent';
  const color = levelColor(point.reading.color);
  return point.kind === 'forecast' ? hatch(ctx.chart, color) : color;
}

// Label every 3 h … 10 days, whichever keeps the axis readable; ≥ 24 h lands on midnight UTC
const TICK_STEPS_H = [3, 6, 12, 24, 48, 120, 240];
function buildTimeTicks(scale) {
  const maxTicks = narrowScreen.matches ? 5 : 12;
  const hours = TICK_STEPS_H.find(h => (scale.max - scale.min) / (h * HOUR_MS) <= maxTicks) ?? 240;
  const step = hours * HOUR_MS;
  const ticks = [];
  for (let t = Math.ceil(scale.min / step) * step; t <= scale.max; t += step) ticks.push({ value: t });
  scale.ticks = ticks;
}

function tickLabel(ms) {
  const t = new Date(ms);
  return t.getUTCHours() === 0 ? fmt.day.format(t) : fmt.time.format(t);
}

function chartSeries() {
  const { days, kp, hp30, forecast } = chartData;
  const bar = (reading, kind) => ({ x: Date.parse(reading.timestamp) + KP_MS / 2, y: reading.kp, kind, reading });
  const measured = kp.map(r => bar(r, 'measured'));

  // The forecast looks as far ahead as the range looks back, at most what NOAA provides
  const lastMeasured = kp.length ? Date.parse(kp.at(-1).timestamp) : -Infinity;
  const horizon = Date.now() + Math.min(days, 3) * 24 * HOUR_MS;
  const predicted = visible.forecast
    ? forecast
      .filter(r => Date.parse(r.timestamp) > lastMeasured && Date.parse(r.timestamp) < horizon)
      .map(r => bar(r, 'forecast'))
    : [];

  const line = visible.hp30
    ? hp30.map(r => ({ x: Date.parse(r.timestamp) + HP30_MS / 2, y: r.hp30, reading: r }))
    : [];
  return { measured, predicted, line };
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
  if (!hasChartJs || !chartData.kp.length) {
    showChartError(T.errorHistory);
    return;
  }
  $('chart-error').hidden = true;

  const { measured, predicted, line } = chartSeries();
  const bars = [...measured, ...predicted];
  const start = Date.parse(chartData.kp[0].timestamp);
  const end = Math.max(bars.at(-1).x + KP_MS / 2, Date.now());
  // Hp30 is open-ended, so the axis grows beyond 9 during extreme storms
  const top = Math.max(9, Math.ceil(Math.max(...bars.map(p => p.y), ...line.map(p => p.y))));
  const faint = cssVar('--text-faint');
  const border = cssVar('--border');
  const narrow = narrowScreen.matches;
  const dense = chartData.days > 3 || narrow;
  const tickFont = { size: narrow ? 11 : 12, family: cssVar('--font-mono') };

  if (chart) chart.destroy();
  chart = new Chart($('kp-chart'), {
    type: 'bar',
    data: {
      datasets: [
        {
          label: 'Kp',
          data: bars,
          halfWidth: KP_MS / 2,
          backgroundColor: barBackground,
          borderColor: ({ raw }) => (raw ? shade(levelColor(raw.reading.color)) : 'transparent'),
          borderWidth: 1,
          borderRadius: 0,
          borderSkipped: false,
          barPercentage: 0.85,
          categoryPercentage: 0.9,
          order: 1,
        },
        {
          type: 'line',
          label: 'Hp30',
          data: line,
          halfWidth: HP30_MS / 2,
          borderColor: withAlpha(cssVar('--hp30'), 0.9),
          borderWidth: dense ? 1 : 1.25,
          pointRadius: 0,
          pointHoverRadius: 3,
          pointHoverBackgroundColor: cssVar('--hp30'),
          stepped: 'middle',
          order: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reducedMotion ? false : { duration: 300 },
      layout: { padding: { top: 22 } },
      interaction: { mode: 'interval', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: cssVar('--bg-card'),
          borderColor: cssVar('--border-strong'),
          borderWidth: 1,
          titleColor: cssVar('--text'),
          bodyColor: cssVar('--text-muted'),
          padding: 10,
          cornerRadius: 0,
          displayColors: false,
          callbacks: {
            title: items => {
              const barItem = items.find(i => i.datasetIndex === 0);
              return barItem
                ? formatInterval(barItem.raw.reading.timestamp)
                : formatSpan(Date.parse(items[0].raw.reading.timestamp), HP30_MS);
            },
            label: item => {
              const { reading } = item.raw;
              if (item.datasetIndex === 1) {
                const from = Date.parse(reading.timestamp);
                return `Hp30 ${kpThirds(reading.hp30)} (${fmt.kp.format(reading.hp30)}) · ${fmt.time.format(new Date(from))}–${fmt.time.format(new Date(from + HP30_MS))}`;
              }
              const value = `Kp ${kpThirds(reading.kp)} (${fmt.kp.format(reading.kp)}) · ${levelName(reading.color)}`;
              return item.raw.kind === 'forecast'
                ? [`${T.forecast}: ${value}`, T.source.forecast]
                : [value, sourceLabel(reading)];
            },
          },
        },
      },
      scales: {
        x: {
          type: 'linear',
          min: start,
          max: end,
          grid: { display: false },
          border: { color: border },
          afterBuildTicks: buildTimeTicks,
          ticks: { color: faint, font: tickFont, maxRotation: 0, callback: tickLabel },
        },
        y: {
          min: 0,
          max: top,
          grid: { color: border },
          border: { display: false },
          title: { display: !narrow, text: 'Kp', color: faint, font: tickFont },
          ticks: { stepSize: 1, color: faint, font: tickFont },
        },
        // Right-hand axis naming the NOAA storm levels
        g: {
          position: 'right',
          min: 0,
          max: top,
          grid: { display: false },
          border: { display: false },
          ticks: {
            stepSize: 1,
            color: faint,
            font: tickFont,
            callback: value => (value >= 5 && value <= 9 ? `G${value - 4}` : ''),
          },
        },
      },
    },
    plugins: [nightBands, stormLine, valueLabels, nowLine],
  });

  const peak = peakOf(chartData.kp);
  let label = T.chartLabel(
    fmt.dateTime.format(new Date(start)),
    fmt.dateTime.format(new Date(Date.parse(chartData.kp.at(-1).timestamp) + KP_MS)),
    kpThirds(peak.kp),
    formatInterval(peak.timestamp),
  );
  if (predicted.length) label += T.chartForecastLabel(kpThirds(peakOf(predicted.map(p => p.reading)).kp));
  $('kp-chart').setAttribute('aria-label', label);
}

async function updateChart() {
  const request = ++chartRequest;
  const days = rangeDays;
  const [kp, hp30, forecast] = await Promise.allSettled([
    getJson(`/api/kp/history?days=${days}`),
    getJson(`/api/hp30/history?days=${days}`),
    getJson('/api/kp/forecast'),
  ]);
  if (request !== chartRequest) return;  // another range was picked meanwhile
  [kp, hp30, forecast]
    .filter(r => r.status === 'rejected')
    .forEach(r => console.error('Failed to load chart data:', r.reason));

  const sameRange = chartData.days === days;
  if (kp.status === 'fulfilled') {
    chartData = {
      days,
      kp: kp.value.readings,
      // A failed refresh keeps the previous Hp30 and forecast rather than dropping them
      hp30: hp30.status === 'fulfilled' ? hp30.value.readings : (sameRange ? chartData.hp30 : []),
      forecast: forecast.status === 'fulfilled' ? forecast.value.readings : chartData.forecast,
    };
    renderChart();
  } else if (!sameRange || !chartData.kp.length) {
    showChartError(T.errorHistory);  // a failed range switch must not show stale data
  }
  renderOutlook();
}

// ─── Wiring ───────────────────────────────────────────────────────────────────

if (hasChartJs) {
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 12;

  // Hovering anywhere inside an interval picks that interval's Kp bar and Hp30 value
  Chart.Interaction.modes.interval = (c, event) => {
    const area = c.chartArea;
    if (event.x < area.left || event.x > area.right || event.y < area.top || event.y > area.bottom) return [];
    const x = c.scales.x.getValueForPixel(event.x);
    const items = [];
    c.data.datasets.forEach((dataset, datasetIndex) => {
      if (!c.isDatasetVisible(datasetIndex)) return;
      const index = dataset.data.findIndex(p => Math.abs(p.x - x) <= dataset.halfWidth);
      if (index !== -1) items.push({ element: c.getDatasetMeta(datasetIndex).data[index], datasetIndex, index });
    });
    return items;
  };
}

document.querySelectorAll('.range button').forEach(button => {
  button.addEventListener('click', () => {
    rangeDays = Number(button.dataset.days);
    document.querySelectorAll('.range button').forEach(b => {
      b.setAttribute('aria-pressed', String(b === button));
    });
    updateChart();
  });
});

document.querySelectorAll('button.key').forEach(button => {
  button.addEventListener('click', () => {
    const series = button.dataset.series;
    visible[series] = !visible[series];
    button.setAttribute('aria-pressed', String(visible[series]));
    if (chartData.kp.length) renderChart();
  });
});

narrowScreen.addEventListener('change', () => {
  if (chartData.kp.length) renderChart();
});

function refresh() {
  updateCurrent();
  updateChart();
  updateSolarWind();
}

applyLanguage();
buildTables();
refresh();
setInterval(refresh, REFRESH_MS);
setInterval(() => {
  renderUpdated();
  chart?.draw();  // moves the "now" marker
}, 30_000);
