//! Structural checks for shared content and declared prompt fragments.
use super::validation::{parse, text};
use super::*;
use crate::configuration::{Result, error};

pub(super) fn require_files(files: &BTreeMap<String, String>) -> Result<()> {
    for path in [
        "language-foundations/language-foundations.yaml",
        "conversation-topics/conversation-topics.yaml",
        "policies/teaching-policy.yaml",
        "policies/behavioral-shaping.yaml",
        "policies/guide-authoring.yaml",
        crate::configuration::support::PATH,
        "world/world-regions.yaml",
        "world/village-templates.yaml",
        "world/phrasebook.yaml",
        crate::configuration::first_words::PATH,
        crate::configuration::cafe::PATH,
        crate::configuration::square::PATH,
        "world/stories.yaml",
        "world/wild.yaml",
        "world/local-stories.yaml",
        "world/guests.yaml",
        "world/areas.yaml",
        "world/places.yaml",
        "world/cities.yaml",
        "world/places-by-chance.yaml",
        "world/place-gazetteer.yaml",
        "world/architectural-profiles.yaml",
        "world/storylets.yaml",
        "world/place-dossiers.yaml",
        "world/tongues.yaml",
        "prompts/skills/guide-translation.md",
        "prompts/skills/coach-guide.md",
        "speech/speech-routing.yaml",
        "policies/skill-credit.yaml",
        "prompts/assessment/skill-assessment.md",
        "prompts/assessment/skill-criteria.yaml",
        "prompts/assessment/evidence-attribution.md",
        "prompts/assessment/grammar.md",
        "prompts/assessment/grammar-criteria.yaml",
        "prompts/assessment/understandability.md",
        "prompts/assessment/understandability-criteria.yaml",
        "prompts/practice/practice.md",
        "prompts/conversation/base.md",
        "prompts/conversation/persona.md",
        "prompts/conversation/interaction.md",
        "prompts/conversation/history-start.md",
        "prompts/conversation/examples-intro.md",
        "prompts/conversation/ceiling.md",
        "prompts/conversation/coach-focus.md",
        "prompts/conversation/past.md",
        "prompts/conversation/future.md",
        "prompts/conversation/opening.md",
        "prompts/conversation/phrase-opening.md",
        "prompts/conversation/response.md",
        "prompts/conversation/subject.md",
        "prompts/conversation/examples.yaml",
        "prompts/conversation/difficulty.yaml",
        "prompts/conversation/opening-angles.yaml",
        "prompts/conversation/visit.yaml",
        crate::configuration::hearing::PATH,
        crate::configuration::lines::PATH,
    ] {
        if !files.contains_key(path) {
            return Err(error(path, "missing", "Required content file is missing."));
        }
    }
    Ok(())
}

pub(super) fn validate_file(files: &BTreeMap<String, String>, path: &str) -> Result<()> {
    match path {
        path if crate::language::reading::preloaded::registered(path) => {
            crate::language::reading::preloaded::validate_document_shape(&files[path]).map_err(
                |cause| {
                    error(
                        path,
                        "reading_preload",
                        format!(
                            "{} Diagnostics: {}",
                            cause.message,
                            cause.diagnostics.unwrap_or(serde_json::Value::Null)
                        ),
                    )
                },
            )?;
        }
        "policies/guide-authoring.yaml" => {
            let _: guide_policy::GuidePolicy = parse(files, path)?;
        }
        "language-foundations/language-foundations.yaml" => {
            let _: documents::Foundations = parse(files, path)?;
        }
        "conversation-topics/conversation-topics.yaml" => {
            let _: Vec<documents::ConversationTopic> = parse(files, path)?;
        }
        "policies/teaching-policy.yaml" => {
            let _: documents::TeachingPolicy = parse(files, path)?;
        }
        "policies/behavioral-shaping.yaml" => {
            let policy: crate::configuration::behavioral_shaping::BehavioralShapingPolicy =
                parse(files, path)?;
            policy.validate()?;
        }
        crate::configuration::support::PATH => {
            let policy: crate::configuration::support::SupportPolicy = parse(files, path)?;
            policy.validate()?;
        }
        "world/world-regions.yaml" => {
            let _: crate::configuration::world::WorldRegions = parse(files, path)?;
        }
        "world/village-templates.yaml" => {
            let templates: crate::configuration::world::VillageTemplates = parse(files, path)?;
            templates.validate()?;
        }
        "world/phrasebook.yaml" => {
            let _: crate::configuration::phrasebook::Phrasebook = parse(files, path)?;
        }
        crate::configuration::first_words::PATH => {
            let words: crate::configuration::first_words::FirstWords = parse(files, path)?;
            words.validate()?;
        }
        crate::configuration::cafe::PATH => {
            let _: crate::configuration::cafe::CafeBook = parse(files, path)?;
        }
        crate::configuration::square::PATH => {
            let book: crate::configuration::square::SquareBook = parse(files, path)?;
            book.validate(&crate::world::square::names())?;
        }
        "world/stories.yaml" => {
            let _: crate::configuration::stories::Stories = parse(files, path)?;
        }
        "world/wild.yaml" => {
            let _: crate::configuration::wild::WildCatalog = parse(files, path)?;
        }
        "world/local-stories.yaml" => {
            let _: crate::configuration::local_stories::LocalStories = parse(files, path)?;
        }
        "world/guests.yaml" => {
            let _: crate::configuration::guests::Guests = parse(files, path)?;
        }
        "world/areas.yaml" => {
            let _: crate::configuration::local_stories::Areas = parse(files, path)?;
        }
        "world/places.yaml" => {
            let _: crate::configuration::places::WrittenPlaces = parse(files, path)?;
        }
        "world/cities.yaml" => {
            let _: crate::configuration::places::Cities = parse(files, path)?;
        }
        "world/places-by-chance.yaml" => {
            let _: crate::configuration::places::ChancePlaces = parse(files, path)?;
        }
        "world/place-gazetteer.yaml" => {
            let _: crate::configuration::places::PlaceGazetteer = parse(files, path)?;
        }
        "world/architectural-profiles.yaml" => {
            let profiles: crate::configuration::dossiers::ArchitecturalProfilesDocument =
                parse(files, path)?;
            profiles.validate()?;
        }
        "world/storylets.yaml" => {
            let storylets: crate::configuration::dossiers::StoryletsDocument = parse(files, path)?;
            storylets.validate()?;
        }
        "world/place-dossiers.yaml" => {
            let _: crate::configuration::dossiers::PlaceDossiersDocument = parse(files, path)?;
        }
        "world/tongues.yaml" => {
            let tongues: crate::configuration::tongues::Tongues = parse(files, path)?;
            tongues.validate()?;
        }
        "speech/speech-routing.yaml" => {
            let d: crate::configuration::speech::Catalog = parse(files, path)?;
            d.validate()?;
        }
        "policies/skill-credit.yaml"
        | "prompts/assessment/skill-criteria.yaml"
        | "prompts/assessment/grammar-criteria.yaml"
        | "prompts/assessment/understandability-criteria.yaml" => {
            let _: serde_yaml_ng::Value = parse(files, path)?;
        }
        "prompts/assessment/skill-assessment.md"
        | "prompts/skills/guide-translation.md"
        | "prompts/skills/coach-guide.md"
        | "prompts/assessment/evidence-attribution.md"
        | "prompts/assessment/grammar.md"
        | "prompts/assessment/understandability.md"
        | "prompts/practice/practice.md"
        | "prompts/conversation/base.md"
        | "prompts/conversation/persona.md"
        | "prompts/conversation/interaction.md"
        | "prompts/conversation/examples-intro.md"
        | "prompts/conversation/ceiling.md"
        | "prompts/conversation/coach-focus.md"
        | "prompts/conversation/past.md"
        | "prompts/conversation/future.md"
        | "prompts/conversation/opening.md"
        | "prompts/conversation/phrase-opening.md"
        | "prompts/conversation/response.md"
        | "prompts/conversation/history-start.md"
        | "prompts/conversation/subject.md" => text(path, &files[path])?,
        "prompts/conversation/examples.yaml" | "prompts/conversation/difficulty.yaml" => {
            let _: BTreeMap<String, String> = parse(files, path)?;
        }
        "prompts/conversation/opening-angles.yaml" => {
            let _: Vec<String> = parse(files, path)?;
        }
        "prompts/conversation/visit.yaml" => {
            let visit: documents::VisitPrompt = parse(files, path)?;
            for part in visit.parts() {
                text(path, part)?;
            }
        }
        crate::configuration::hearing::PATH => {
            let hearing: crate::configuration::hearing::HearingPrompt = parse(files, path)?;
            hearing.validate()?;
        }
        crate::configuration::lines::PATH => {
            let lines: crate::configuration::lines::LinesPrompt = parse(files, path)?;
            lines.validate()?;
        }
        _ => return Err(error(path, "unknown_file", "Unknown content file.")),
    }
    Ok(())
}

#[cfg(test)]
mod preload_tests {
    use super::*;

    #[test]
    fn reading_package_requires_registered_path_and_valid_shape() {
        let mut files = BTreeMap::new();
        let path = "reading/preload-pilot.json";
        files.insert(path.into(), "{invalid".into());
        let failure = validate_file(&files, path).unwrap_err();
        assert_eq!(failure.code, "reading_preload");
        assert!(failure.message.contains("preload_decode"));
        assert!(!failure.message.contains("{invalid"));
        assert_eq!(
            validate_file(&files, "reading/unregistered.json")
                .unwrap_err()
                .code,
            "unknown_file"
        );
    }
}
