use super::*;
use documents::*;
use std::cell::Cell;

thread_local! { static TRUSTED: Cell<bool> = const { Cell::new(false) }; }

/// What is built into the application has been through every check before it was, and cannot change after that. So
/// it is only read at the start. The tests and the tools check it, along with everything else.
pub(super) fn trusted() -> bool {
    TRUSTED.get()
}

fn trusting<T>(load: impl FnOnce() -> T) -> T {
    as_trusted(!cfg!(test), load)
}

/// The same on a thread that helps with it.
pub(super) fn as_trusted<T>(trusted: bool, load: impl FnOnce() -> T) -> T {
    TRUSTED.set(trusted);
    let loaded = load();
    TRUSTED.set(false);
    loaded
}

/// One of the files that came with the application.
pub(crate) fn built_in(name: &str) -> Option<&'static str> {
    let index = SEEDS.binary_search_by(|(known, _)| known.cmp(&name)).ok()?;
    Some(SEEDS[index].1)
}

pub(super) fn parse<T: DeserializeOwned>(
    files: &BTreeMap<String, String>,
    name: &str,
) -> Result<T> {
    let text = files
        .get(name)
        .ok_or_else(|| error(name, "missing", "Required content file is missing."))?;
    if !trusted() {
        // This is what finds a key that is there twice.
        let _: serde_yaml_ng::Value =
            serde_yaml_ng::from_str(text).map_err(|e| error(name, "yaml", e))?;
    }
    serde_yaml_ng::from_str(text).map_err(|e| error(name, "yaml", e))
}
fn required_text<'a>(files: &'a BTreeMap<String, String>, name: &str) -> Result<&'a str> {
    let text = files
        .get(name)
        .ok_or_else(|| error(name, "missing", "Required content file is missing."))?;
    if text.trim().is_empty() || text.len() > 16000 || text.contains('\0') {
        return Err(error(
            name,
            "text",
            "Expected nonempty, bounded, NUL-free content.",
        ));
    }
    Ok(text)
}
fn conversation_prompt(files: &BTreeMap<String, String>) -> Result<ConversationPromptContent> {
    let markdown = |name: &str| {
        required_text(files, &format!("prompts/conversation/{name}.md")).map(String::from)
    };
    Ok(ConversationPromptContent {
        base: markdown("base")?,
        persona: markdown("persona")?,
        interaction: markdown("interaction")?,
        history_start: markdown("history-start")?,
        examples_intro: markdown("examples-intro")?,
        ceiling: markdown("ceiling")?,
        coach_focus: markdown("coach-focus")?,
        past: markdown("past")?,
        future: markdown("future")?,
        opening: markdown("opening")?,
        phrase_opening: markdown("phrase-opening")?,
        response: markdown("response")?,
        subject: markdown("subject")?,
        examples: parse(files, "prompts/conversation/examples.yaml")?,
        difficulty: parse(files, "prompts/conversation/difficulty.yaml")?,
        opening_angles: parse(files, "prompts/conversation/opening-angles.yaml")?,
        visit: parse(files, "prompts/conversation/visit.yaml")?,
        hearing: parse(files, super::hearing::PATH)?,
        lines: parse(files, super::lines::PATH)?,
    })
}

impl Registry {
    /// A copy, for whoever wants to change something in it.
    pub fn bundled() -> Result<Self> {
        Ok(Self::clone(&*Self::shared()?))
    }
    /// The one that everybody goes by.
    pub fn shared() -> Result<std::sync::Arc<Self>> {
        static BUNDLED: std::sync::OnceLock<Result<std::sync::Arc<Registry>>> =
            std::sync::OnceLock::new();
        BUNDLED
            .get_or_init(|| {
                trusting(|| {
                    // The dictionaries go from the application straight into the workspace.
                    let read = SEEDS
                        .iter()
                        .filter(|(name, _)| !trusted() || !name.starts_with("reading/"));
                    let files = read.map(|(n, t)| (n.to_string(), t.to_string())).collect();
                    let mut registry = Self::from_files(files)?;
                    registry.known.shared = true;
                    Ok(std::sync::Arc::new(registry))
                })
            })
            .clone()
    }
    /// Repository tooling only. Runtime always loads the packaged content.
    pub fn load(dir: &Path) -> Result<Self> {
        authoring::templates::validate(dir)?;
        let mut files =
            super::content_files::read(dir).map_err(|e| error(dir.display(), "inventory", e))?;
        let bibliography = dir.parent().unwrap_or(dir).join("references.bib");
        files.insert(
            "references.bib".into(),
            fs::read_to_string(&bibliography)
                .map_err(|e| error(bibliography.display(), "io", e))?,
        );
        Self::from_files(files)
    }
    pub(super) fn from_files(mut files: BTreeMap<String, String>) -> Result<Self> {
        let bib = files.remove("references.bib").ok_or_else(|| {
            error(
                "references.bib",
                "missing",
                "Citation bibliography is missing.",
            )
        })?;
        // These three are the largest, and nothing else waits for them.
        let as_here = trusted();
        let (authored, chance_places, place_gazetteer) = std::thread::scope(|scope| {
            let authored = scope
                .spawn(|| as_trusted(as_here, || authoring::Content::from_files(&files, &bib)));
            let gazetteer =
                scope.spawn(|| as_trusted(as_here, || parse(&files, "world/place-gazetteer.yaml")));
            let chance: Result<places::ChancePlaces> = parse(&files, "world/places-by-chance.yaml");
            let stopped = |_| error("content", "stopped", "Reading it stopped.");
            Ok((
                authored.join().map_err(stopped)??,
                chance?,
                gazetteer.join().map_err(stopped)??,
            ))
        })?;
        let place_gazetteer: places::PlaceGazetteer = place_gazetteer;
        let speech: speech::Catalog = parse(&files, "speech/speech-routing.yaml")?;
        let foundations: Foundations =
            parse(&files, "language-foundations/language-foundations.yaml")?;
        let policy: TeachingPolicy = parse(&files, "policies/teaching-policy.yaml")?;
        let world_regions: world::WorldRegions = parse(&files, "world/world-regions.yaml")?;
        let village_templates: world::VillageTemplates =
            parse(&files, "world/village-templates.yaml")?;
        let phrasebook: phrasebook::Phrasebook = parse(&files, "world/phrasebook.yaml")?;
        let first_words: first_words::FirstWords = parse(&files, first_words::PATH)?;
        let cafe: cafe::CafeBook = parse(&files, cafe::PATH)?;
        let square: square::SquareBook = parse(&files, square::PATH)?;
        let stories: stories::Stories = parse(&files, "world/stories.yaml")?;
        let wild_catalog: wild::WildCatalog = parse(&files, "world/wild.yaml")?;
        let local_stories: local_stories::LocalStories = parse(&files, "world/local-stories.yaml")?;
        let guests: guests::Guests = parse(&files, "world/guests.yaml")?;
        let areas: local_stories::Areas = parse(&files, "world/areas.yaml")?;
        let written_places: places::WrittenPlaces = parse(&files, "world/places.yaml")?;
        let cities: places::Cities = parse(&files, "world/cities.yaml")?;
        let architectural_profiles: dossiers::ArchitecturalProfilesDocument =
            parse(&files, "world/architectural-profiles.yaml")?;
        let storylets: dossiers::StoryletsDocument = parse(&files, "world/storylets.yaml")?;
        let place_dossiers: dossiers::PlaceDossiersDocument =
            parse(&files, "world/place-dossiers.yaml")?;
        let tongues: tongues::Tongues = parse(&files, "world/tongues.yaml")?;
        let behavioral_shaping: behavioral_shaping::BehavioralShapingPolicy =
            parse(&files, "policies/behavioral-shaping.yaml")?;
        let language_support: support::SupportPolicy = parse(&files, support::PATH)?;
        let topics: Vec<ConversationTopic> =
            parse(&files, "conversation-topics/conversation-topics.yaml")?;
        let communication = communication::Catalog {
            schema_version: 1,
            revision: fingerprint(&authored.definitions),
            definition_language: "english".into(),
            origin: guides::GuideOrigin::Mixed,
            authorship: "Assembled from the authored skill definitions and subskills.".into(),
            review: identity::ReviewStatus::NeedsReview,
            sources: authored
                .definitions
                .values()
                .flat_map(|d| d.provenance.sources.clone())
                .collect::<BTreeSet<_>>()
                .into_iter()
                .collect(),
            groups: authored
                .definitions
                .values()
                .map(|d| communication::Group {
                    id: d.id.clone(),
                    name: d.name.clone(),
                    purpose: d.purpose.clone(),
                    boundary: d.boundary.clone(),
                    subskills: authored.subskills[&d.id].subskills.clone(),
                })
                .collect(),
        };
        let skills = skills::Catalog {
            skills: authored
                .definitions
                .values()
                .map(|d| skills::Skill {
                    id: d.id.clone(),
                    name: d.name.clone(),
                    overview: d.purpose.clone(),
                    boundary: d.boundary.clone(),
                })
                .collect(),
        };
        let mut registry = Self {
            languages: vec![],
            scripts: foundations.scripts,
            families: foundations.families,
            traits: foundations
                .traits
                .into_iter()
                .map(|t| Trait {
                    id: t.id,
                    review: t.review.to_string(),
                    requires: vec![],
                    guidance: vec![],
                    scalars: ScalarOverrides::default(),
                })
                .collect(),
            orthographies: vec![],
            romanizations: vec![],
            universal: policy.guidance,
            skills,
            communication,
            authored,
            assessment_instructions: authoring::prompts::instructions(&files)?,
            feedback: policy.feedback,
            estimator: policy.estimator,
            game: policy.game,
            world_regions,
            village_templates,
            phrasebook,
            first_words,
            cafe,
            square,
            stories,
            wild_catalog,
            local_stories,
            guests,
            areas,
            written_places,
            cities,
            chance_places,
            place_gazetteer,
            architectural_profiles,
            storylets,
            place_dossiers,
            tongues,
            behavioral_shaping,
            language_support,
            speech: speech.clone(),
            topics,
            conversation_prompt: conversation_prompt(&files)?,
            drill_instruction: required_text(&files, "prompts/practice/practice.md")?.into(),
            hash: String::new(),
            documents: BTreeMap::new(),
            source_files: files,
            known: Known::default(),
        };
        registry
            .source_files
            .insert("references.bib".into(), bib.clone());
        registry.add_definitions(
            "shared",
            &foundations.orthographies,
            &foundations.romanization_schemes,
        )?;
        for (id, document) in registry.authored.languages.clone() {
            speech.validate_preferences(&document.defaults.speech_routes)?;
            for variety in &document.varieties {
                speech.validate_preferences(&variety.overrides.speech_routes)?;
            }
            registry.add_language(&format!("languages/{id}/{id}-language.yaml"), document)?;
        }
        // These three put scenes together besides looking at them, so they are never left out.
        registry
            .wild_catalog
            .validate(&registry.phrasebook, &registry.first_words)?;
        registry.local_stories.validate(
            &registry.phrasebook,
            &registry.first_words,
            places::KNOWN_ICONS,
            registry.behavioral_shaping.visits.guide_replies,
        )?;
        registry.guests.validate(
            &registry.world_regions,
            &registry.village_templates,
            &registry.first_words,
            &registry.phrasebook,
        )?;
        if trusted() {
            registry.hash = CONTENT_DIGEST.into();
            return Ok(registry);
        }
        registry.validate_starter_content()?;
        registry.validate_practice_content()?;
        registry.village_templates.validate()?;
        registry
            .world_regions
            .validate(&registry.languages, &registry.village_templates)?;
        registry.phrasebook.validate(
            &registry.languages,
            &registry.world_regions.open_languages,
            &registry.village_templates.shop_items,
        )?;
        places::validate_places(&registry.written_places, &registry.chance_places)?;
        places::validate_cities(
            &registry.cities,
            &registry.written_places,
            &registry.chance_places,
        )?;
        places::validate_gazetteer(&registry.place_gazetteer, &registry.chance_places)?;
        registry.architectural_profiles.validate()?;
        registry.storylets.validate()?;
        registry
            .place_dossiers
            .validate(&registry.architectural_profiles)?;
        registry.tongues.validate()?;
        registry.behavioral_shaping.validate()?;
        registry.language_support.validate()?;
        registry.first_words.validate()?;
        registry
            .cafe
            .validate(&registry.languages, &registry.world_regions.open_languages)?;
        registry.square.validate(&crate::world::square::names())?;
        registry.stories.validate(
            &registry.village_templates,
            &registry.phrasebook,
            &registry.first_words,
            &registry.behavioral_shaping.visits,
        )?;
        registry.areas.validate()?;
        registry.validate(&bib).map_err(|mut e| {
            if let Some(path) = registry.entity_source(&e.path) {
                e.path = path;
            }
            e
        })?;
        let citations =
            citations::parse_bib(&bib).map_err(|e| error("references.bib", "bib", e))?;
        for (path, sources) in [
            ("speech/speech-routing.yaml", &speech.sources),
            (support::PATH, &registry.language_support.listed.sources),
        ] {
            if let Some(unknown) = sources
                .iter()
                .find(|source| !citations.contains_key(*source))
            {
                return Err(error(path, "citation", unknown));
            }
        }
        registry.hash = fingerprint(&(&registry, &registry.documents, &speech, citations));
        Ok(registry)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_only_read_at_the_start_is_the_same_as_what_has_been_checked() {
        let files = || {
            let seeds = SEEDS.iter().map(|(n, t)| (n.to_string(), t.to_string()));
            seeds.collect::<BTreeMap<_, _>>()
        };
        let told = |registry: &Registry| {
            let mut parts = BTreeMap::new();
            macro_rules! tell {
                ($($part:ident),*) => {$(parts.insert(stringify!($part), format!("{:?}", registry.$part));)*};
            }
            tell!(
                languages,
                scripts,
                orthographies,
                romanizations,
                traits,
                families,
                universal,
                skills,
                communication,
                assessment_instructions,
                feedback,
                estimator,
                game,
                world_regions,
                village_templates,
                phrasebook,
                first_words,
                cafe,
                stories,
                wild_catalog,
                local_stories,
                guests,
                areas,
                written_places,
                cities,
                chance_places,
                tongues,
                behavioral_shaping,
                language_support,
                speech,
                topics,
                conversation_prompt,
                drill_instruction,
                documents,
                source_files
            );
            parts
        };
        let checked = Registry::from_files(files()).unwrap();
        TRUSTED.set(true);
        let read = Registry::from_files(files());
        TRUSTED.set(false);
        let read = read.unwrap();
        let (read, checked) = (told(&read), told(&checked));
        for (part, known) in &checked {
            assert!(
                read[part] == *known,
                "{part} is another one when it is only read"
            );
        }
    }
}
