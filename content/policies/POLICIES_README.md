# policies

`teaching-policy.yaml` declares teaching, feedback and reward configuration. `skill-credit.yaml` declares the main-skill correct-use threshold. `behavioral-shaping.yaml` declares how many replies a visit in a village has, after how many visits the next level is offered to somebody who has chosen one, how talks follow everybody else (`difficulty`: each number with the range the learner can set it in), what practice there earns (a message by how it was made: said, typed, built or picked), the discount for asking in the language, level sizes and the chance of a tip. The app shows these numbers to the learner. Its last block (quiet mode) is marked planned: nothing reads it. Model instructions belong in `prompts/`; language facts belong in `languages/`.

`language-support.yaml` says which languages the villagers' model writes, by its maker's list and by a test of
those it does not list. Together with the lists in `speech/speech-routing.yaml` the app works out a level of support for any
language: full, partial, text only or unsupported. No level is written down anywhere; see `native/src/configuration/support.rs`.

`guide-authoring.yaml` declares each target language's source explanation edition
and the English, Spanish and Arabic bundled translation target. Source guides and
assessment guidance are mandatory. Other explanation editions can be translated
on opening and cached locally; bundled translation gaps do not block readiness.
