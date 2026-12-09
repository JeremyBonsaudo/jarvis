// Voice commands Jarvis runs itself, without Claude (no tokens). Conservative: the phrase must contain
// only filler words plus keywords of a single intent, so "arrête les tests" still goes to Claude.
const MEDIA = {
  pause: ['pause', 'stop', 'arrete', 'coupe', 'stoppe'],
  play: ['play', 'joue', 'lecture', 'reprends', 'reprend', 'relance', 'lance', 'remets', 'remet'],
  next: ['next', 'suivant', 'suivante', 'skip', 'passe', 'zappe', 'change'],
  prev: ['previous', 'precedent', 'precedente', 'avant', 'reviens', 'retour', 'recule'],
}
const FILLER = new Set(
  ('mets met mettre en la le l les de du d a au une un sur on moi me musique chanson morceau titre piste son ' +
    'spotify son s il te plait stp svp merci peux tu je veux bien vas y ca cette ce celle-ci la-dessus')
    .split(' '),
)
// Project run (same as the lancer-projet widget buttons): only when the phrase names the project.
const RUN = {
  start: ['lance', 'lancer', 'demarre', 'demarrer', 'relance', 'allume', 'start'],
  stop: ['arrete', 'arreter', 'coupe', 'couper', 'stoppe', 'stop', 'eteins', 'ferme'],
}
// Stopwatch widget (chronometre.html): only when the phrase names the chrono.
const CHRONO = {
  start: ['lance', 'demarre', 'start', 'reprends', 'reprend', 'relance', 'go'],
  pause: ['pause', 'arrete', 'stop', 'stoppe', 'coupe'],
  lap: ['tour', 'lap', 'intermediaire'],
  reset: ['reset', 'zero', 'reinitialise', 'efface', 'remets', 'remet', 'remise'],
}
// Widgets (same as the .ui-cmd open/close/min lines): only when the phrase names a widget.
const WIDGET = {
  open: ['ouvre', 'ouvrir', 'affiche', 'afficher', 'montre', 'restaure', 'agrandis', 'deplie'],
  close: ['ferme', 'fermer', 'enleve', 'retire', 'vire'],
  min: ['reduis', 'reduire', 'minimise', 'minimiser', 'replie', 'cache'],
}
// Spoken names of the built-in widgets; custom ones are named by their file (lancer-projet.html -> "lancer projet").
const BUILTIN_WIDGETS = {
  orb: [['orbe'], ['orb']],
  tree: [['arborescence'], ['arbre']],
  preview: [['preview'], ['apercu']],
  terminal: [['terminal'], ['console'], ['claude', 'code']],
}
// Hue bulbs (all at once, like the lampes widget's "Tout allumer / Tout éteindre"): only when the phrase names the lights.
const LIGHTS = {
  on: ['allume', 'allumer', 'rallume', 'on'],
  off: ['eteins', 'eteint', 'eteindre', 'coupe', 'couper', 'off'],
}
const WIDGET_WORDS = new Set(['widget', 'widgets', 'fenetre'])
const keywords = (map) => new Map(Object.entries(map).flatMap(([intent, words]) => words.map((w) => [w, intent])))
const KEYWORD = keywords(MEDIA)
const WIDGET_VERB = keywords(WIDGET)
// A target word in the phrase routes it to that target's verbs instead of Spotify's.
const TARGETS = [
  { key: 'run', names: new Set(['projet', 'serveur', 'serveurs']), verbs: keywords(RUN) },
  { key: 'chrono', names: new Set(['chrono', 'chronometre']), verbs: keywords(CHRONO) },
  {
    key: 'lights',
    names: new Set(['lampe', 'lampes', 'lumiere', 'lumieres', 'ampoule', 'ampoules', 'luminosite']),
    verbs: keywords(LIGHTS),
    extra: new Set(['trois', 'toutes', 'tout', 'chambre']),
  },
]
// Words allowed around a brightness ("règle les lampes à 40 pour cent").
const LEVEL_WORDS = new Set(['pour', 'cent', 'pourcent', 'regle', 'regler', 'allume', 'baisse', 'monte', 'passe', 'intensite'])

// Brightness in % when the words hold one number 0-100 and only LEVEL_WORDS; 0 means off. Else null.
function percent(words) {
  const nums = words.filter((w) => /^\d+$/.test(w))
  if (nums.length !== 1 || +nums[0] > 100 || words.some((w) => w !== nums[0] && !LEVEL_WORDS.has(w))) return null
  return +nums[0] === 0 ? 'off' : +nums[0]
}

// The single intent all words share, or null.
function single(words, keyword) {
  const intents = new Set(words.map((w) => keyword.get(w)))
  return words.length && intents.size === 1 && !intents.has(undefined) ? [...intents][0] : null
}

const normalize = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // accents
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/[\s']+/)
    .filter(Boolean)

// The widget the phrase names (longest name wins) and its verb, or null.
// Names match before filler removal: "spotify" is a filler word but also a widget.
function widgetIntent(all, words, files) {
  const spoken = new Set(all.flatMap((w) => w.split('-')))
  const names = [
    ...Object.entries(BUILTIN_WIDGETS).flatMap(([name, aliases]) => aliases.map((a) => [name, a])),
    ...files.map((f) => [f, f.replace(/\.html$/, '').split(/[-_\s]+/).flatMap(normalize)]),
  ]
  const hit = names.filter(([, n]) => n.every((w) => spoken.has(w))).sort((a, b) => b[1].length - a[1].length)[0]
  if (!hit) return null
  const action = single(words.flatMap((w) => w.split('-')).filter((w) => !hit[1].includes(w) && !WIDGET_WORDS.has(w)), WIDGET_VERB)
  return action && { widget: { action, name: hit[0] } }
}

// { media: 'pause' | 'play' | 'next' | 'prev' }, { run: 'start' | 'stop' },
// { chrono: 'start' | 'pause' | 'lap' | 'reset' }, { lights: 'on' | 'off' | 1-100 (brightness %) }, { widget: { action: 'open' | 'close' | 'min', name } }
// or null (send to Claude). `widgets` = the .html files in widgets/.
function localIntent(text, widgets = []) {
  const all = normalize(text)
  const widget = widgetIntent(all, all.filter((w) => !FILLER.has(w)), widgets)
  if (widget) return widget
  const words = all.filter((w) => !FILLER.has(w))
  for (const { key, names, verbs, extra } of TARGETS) {
    if (!words.some((w) => names.has(w))) continue
    // a number right before a name counts lamps ("les 3 lampes"), it is not a brightness
    const rest = words.filter((w, i) => !names.has(w) && !extra?.has(w) && !(/^\d+$/.test(w) && names.has(words[i + 1])))
    const intent = (key === 'lights' && percent(rest)) || single(rest, verbs)
    return intent && { [key]: intent }
  }
  const media = single(words, KEYWORD)
  return media && { media }
}

module.exports = { localIntent }
