# policies

`teaching-policy.yaml` declares teaching, feedback and reward configuration. `skill-credit.yaml` declares the main-skill correct-use threshold. `behavioral-shaping.yaml` declares how many replies a visit in a village has, after how many visits the next level is offered, what practice there earns, the discount for asking in the language, level sizes and the chance of a tip. The app shows these numbers to the learner. Its last blocks (difficulty pacing, soft return, quiet mode) are marked planned: nothing reads them. Model instructions belong in `prompts/`; language facts belong in `languages/`.

`guide-authoring.yaml` declares each target language's source explanation edition
and the English, Spanish and Arabic bundled translation target. Source guides and
assessment guidance are mandatory. Other explanation editions can be translated
on opening and cached locally; bundled translation gaps do not block readiness.
