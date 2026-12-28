/** Every address outside of the app that it opens. The system's browser gets only what `native/capabilities` allows, and
 * a test makes sure that all of these are in there. */
export const REPOSITORY = 'https://github.com/freemocap/skellyspeak'
export const FOUNDATION = 'https://freemocap.org'
/** Its name, which is the same in every language. */
export const FOUNDATION_NAME = 'FreeMoCap Foundation'
/** Where somebody can help to pay for the next version. */
export const FUND = 'https://fund.freemocap.org'
export const FREE_SOFTWARE = 'https://www.gnu.org/philosophy/free-sw.html'
/** The papers behind the difficulty that follows somebody: the rule itself, and what games do it for. */
export const STUDY_OF_THE_RULE = 'https://doi.org/10.1121/1.1912375'
export const STUDY_OF_GAMES = 'https://doi.org/10.1145/3041021.3054170'
/** They go by whoever wrote them, in every language. */
export const STUDY_NAMES = { [STUDY_OF_THE_RULE]: 'Levitt 1971', [STUDY_OF_GAMES]: 'Xue et al. 2017' } as const
/** Who has seen or measured what the globe and the sky around it show. They go by the same names in every language. */
export const SEEN_BY = {
  names: { GeoNames: 'https://www.geonames.org', 'Natural Earth': 'https://www.naturalearthdata.com', Wikidata: 'https://www.wikidata.org' },
  clouds: { 'NASA GIBS': 'https://worldview.earthdata.nasa.gov' },
  lightning: { 'NOAA nowCOAST': 'https://nowcoast.noaa.gov' },
  stars: { 'Yale Bright Star Catalogue': 'https://heasarc.gsfc.nasa.gov/W3Browse/star-catalog/bsc5p.html' },
  planets: { 'NASA JPL': 'https://ssd.jpl.nasa.gov/planets/approx_pos.html' },
  constellations: { 'd3-celestial': 'https://github.com/ofrohn/d3-celestial' },
  skyNames: { IAU: 'https://www.iau.org' },
} as const
/** Where the makers of the AI services publish how well they know each language. Whatever the app says about that stands
 * next to the page it is from. */
export const FIGURES_BY = {
  'OpenAI Whisper large v3': 'https://github.com/openai/whisper#available-models-and-languages',
  'ElevenLabs Scribe v2': 'https://elevenlabs.io/docs/overview/capabilities/speech-to-text',
  'ElevenLabs v4': 'https://elevenlabs.io/blog/eleven-v4',
  'ElevenLabs v3': 'https://elevenlabs.io/docs/help-center/other/what-languages-do-you-support',
  'Google Gemini': 'https://firebase.google.com/docs/ai-logic/models',
} as const
/** The Wikipedia for each language that the app itself can be read in. */
export const WIKIPEDIAS: Readonly<Record<string, string>> = { english: 'en', spanish: 'es', arabic: 'ar', mandarin: 'zh', cantonese: 'zh-yue', french: 'fr', german: 'de', portuguese: 'pt' }

/** A file or a folder of the source, by its path in the repository. A test makes sure that each of them is there. */
export const sourceOf = (path: string): string => `${REPOSITORY}/tree/main/${path}`
