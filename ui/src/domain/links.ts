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
/** Who has measured how well a language is heard, by the names in `content/speech/speech-routing.yaml`: others first, then
 * the makers of the services. A figure in the app stands next to the page it is from, and none of them is ours. */
export const FIGURES_BY: Readonly<Record<string, string>> = {
  'Voice of India': 'https://arxiv.org/html/2604.19151v2',
  'Sada-ASR': 'https://arxiv.org/html/2611.19512',
  'Open ASR Leaderboard': 'https://arxiv.org/html/2510.06961v4',
  'Iberian ASR benchmark': 'https://arxiv.org/html/2609.36920',
  ElevenLabs: 'https://elevenlabs.io/docs/overview/capabilities/speech-to-text',
  OpenAI: 'https://github.com/openai/whisper#available-models-and-languages',
}
/** The models the app asks, and where their makers say which languages they know. */
export const SERVICES: Readonly<Record<string, { name: string; page: string }>> = {
  'whisper-large-v3': { name: 'OpenAI Whisper', page: FIGURES_BY.OpenAI },
  scribe_v2: { name: 'ElevenLabs Scribe', page: FIGURES_BY.ElevenLabs },
  eleven_v4_turbo: { name: 'ElevenLabs v4', page: 'https://elevenlabs.io/blog/eleven-v4' },
  eleven_v3: { name: 'ElevenLabs v3', page: 'https://elevenlabs.io/docs/help-center/other/what-languages-do-you-support' },
  gemini: { name: 'Google Gemini', page: 'https://firebase.google.com/docs/ai-logic/models' },
}
/** The Wikipedia for each language that the app itself can be read in. */
export const WIKIPEDIAS: Readonly<Record<string, string>> = { english: 'en', spanish: 'es', arabic: 'ar', mandarin: 'zh', cantonese: 'zh-yue', french: 'fr', german: 'de', portuguese: 'pt' }

/** A file or a folder of the source, by its path in the repository. A test makes sure that each of them is there. */
export const sourceOf = (path: string): string => `${REPOSITORY}/tree/main/${path}`
