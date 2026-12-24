"""Who reads for each voice the app can ask for.

The app chooses a voice by the person who is speaking: every resident of a village has one
in content/world/world-regions.yaml. Which of the provider's voices that is, is decided here
alone. A request names it in a header, so that a service which does not know voices yet
simply reads with the one it has; an unknown or missing name does the same.

These are premade voices every ElevenLabs account has. All of them speak every language of
the multilingual models. The languages noted are the ones ElevenLabs had verified them for,
out of Arabic and Spanish, when the account's voices were listed on 2026-12-24.
"""

HEADER = "x-skellyspeak-voice"

VOICES = {
    # Women.
    "coral": "EXAVITQu4vr4xnSDxMaL",    # Sarah, young. Arabic, Spanish.
    "shimmer": "cgSgspJ2msm6clMCkdW9",  # Jessica, young, playful. Arabic.
    "sage": "XrExE9yKIg1WjnnlVkGX",     # Matilda, middle-aged. Arabic, Spanish.
    # Men.
    "verse": "bIHbv24MWmeRgasZH58o",    # Will, young, relaxed. Spanish.
    "echo": "iP95p4xoKVk53GoZ742B",     # Chris, middle-aged, casual. Arabic.
    "ash": "JBFqnCBsd6RMkjVDRZzb",      # George, middle-aged, warm. Arabic, Spanish.
    "ballad": "pqHfZKP75CvOlQylNhV4",   # Bill, old. Arabic.
}


def voice_for(name, default):
    """The provider's voice for a name out of a request header."""
    return VOICES.get(name or "", default)
