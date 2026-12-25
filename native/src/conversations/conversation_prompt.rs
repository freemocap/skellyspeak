//! Pure prompt projection. Authored prose lives in content; execution owns capture.
use super::direction::{ConversationStartConfig, PromptPreview, TimeReference};
use crate::{
    ai::transport::provider::PromptMessage,
    configuration::{ConversationPromptContent, LanguageContext, Registry, VisitPrompt},
    model::*,
};
pub(crate) const VERSION: &str = "conversation-45-village-stories";

/// Where the message about to be written falls in a visit.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum VisitStage {
    Talking,
    Closing,
    Goodbye,
    Staying,
}

/// A conversation with a villager is a visit. `world::visits` reads this from the
/// record; here it only decides which authored lines apply.
#[derive(Debug, Clone)]
pub(crate) struct Visit {
    pub stage: VisitStage,
    /// Visits with this villager before this one.
    pub earlier: u32,
    pub hearts: u32,
    /// How the last of them ended, oldest message first.
    pub remembered: Vec<PromptMessage>,
    /// The phrases newcomers are given, each with what it means.
    pub phrases: Vec<(String, String)>,
    /// How things stand in the village as this message is written.
    pub facts: Vec<String>,
}

impl Visit {
    /// How well the two know each other, and what they last talked about.
    fn acquaintance(&self, content: &VisitPrompt) -> Vec<String> {
        let mut parts = vec![if self.earlier == 0 {
            content.stranger.clone()
        } else if self.hearts < content.friend_from_hearts {
            content.acquaintance.clone()
        } else {
            content.friend.clone()
        }];
        if !self.remembered.is_empty() {
            let said = self.remembered.iter().map(|message| {
                let speaker = match message.role.as_str() {
                    "assistant" => "You",
                    _ => "Learner",
                };
                format!("\n> {speaker}: {}", message.content.replace('\n', "\n> "))
            });
            parts.push(format!(
                "{}{}",
                content.remembered,
                said.collect::<String>()
            ));
        }
        parts
    }

    /// What both of them can see around them.
    fn surroundings(&self, content: &VisitPrompt) -> Option<String> {
        let facts = self.facts.iter().map(|fact| format!("\n> {fact}"));
        (!self.facts.is_empty())
            .then(|| format!("{}{}", content.facts.intro, facts.collect::<String>()))
    }

    /// What the easiest level asks for here, with everything the learner can be expected
    /// to understand and to answer with.
    fn first_steps(&self, content: &VisitPrompt) -> String {
        let phrases = self
            .phrases
            .iter()
            .map(|(text, meaning)| format!("\n> {text} ({meaning})"));
        format!("{}\n{}", content.first_steps, phrases.collect::<String>())
    }

    fn direction<'a>(&self, content: &'a VisitPrompt) -> Option<&'a String> {
        match self.stage {
            VisitStage::Talking => None,
            VisitStage::Closing => Some(&content.closing),
            VisitStage::Goodbye => Some(&content.goodbye),
            VisitStage::Staying => Some(&content.staying),
        }
    }
}

/// What this one message is for, beyond the conversation's standing settings.
#[derive(Default, Clone, Copy)]
struct Moment<'a> {
    topic: Option<&'a str>,
    angle: Option<&'a str>,
    opening: bool,
    visit: Option<&'a Visit>,
}

/// No database, topic selection, provider, UI state or inference.
fn render(
    content: &ConversationPromptContent,
    language: &LanguageContext,
    settings: &PracticeSettings,
    persona: Option<serde_json::Value>,
    moment: Moment<'_>,
) -> Result<String> {
    let mut parts = vec![content.base.clone()];
    if let Some(persona) = persona {
        parts.push(format!(
            "{}\n\n## Partner background\n{}",
            content.persona,
            super::persona_projection::prompt_text(&persona)
        ));
    }
    let mut seen = std::collections::HashSet::new();
    for scope in ["target_writing", "pragmatics"] {
        for text in language.guidance(scope) {
            if seen.insert(text.clone()) {
                parts.push(if scope == "target_writing" {
                    format!("Target-language writing: {text}")
                } else {
                    text
                });
            }
        }
    }
    parts.push(match moment.visit {
        Some(_) => content.visit.interaction.clone(),
        None => content.interaction.clone(),
    });
    // Elementary examples are scoped to low levels and exact varieties; they must not
    // prime higher-level turns with first-lesson conversation or another dialect.
    if matches!(
        settings.difficulty,
        Difficulty::AbsoluteZero | Difficulty::Beginner
    ) && let Some(examples) = content.examples.get(&language.variety_id)
    {
        parts.push(format!("{}\n{examples}", content.examples_intro));
    }
    if let Some(topic) = moment.topic {
        parts.push(format!(
            "{}\n> {}",
            content.subject,
            topic.replace('\n', "\n> ")
        ));
    }
    if let Some(angle) = moment.angle {
        parts.push(format!("Opening situation (data): {angle}"));
    }
    if let Some(visit) = moment.visit {
        parts.extend(visit.surroundings(&content.visit));
        parts.extend(visit.acquaintance(&content.visit));
    }
    match settings.direction.time_reference {
        TimeReference::Any => {}
        TimeReference::Past => parts.push(content.past.clone()),
        TimeReference::Future => parts.push(content.future.clone()),
    }
    parts.push(match (moment.opening, moment.visit) {
        (true, Some(_)) => content.visit.opening.clone(),
        (true, None) => content.opening.clone(),
        (false, _) => content.response.clone(),
    });
    if let Some(direction) = moment
        .visit
        .and_then(|visit| visit.direction(&content.visit))
    {
        parts.push(direction.clone());
    }
    // Language difficulty is the final constraint on the requested conversational move.
    let spoken = format!("{} ({})", language.target_name, language.variety_name);
    let level = &settings.difficulty;
    parts.push(match moment.visit {
        Some(visit) if *level == Difficulty::AbsoluteZero && !visit.phrases.is_empty() => {
            let steps = visit.first_steps(&content.visit);
            crate::configuration::difficulty::described(content, &spoken, level, &steps)
        }
        _ => crate::configuration::difficulty::instruction(content, &spoken, level),
    });
    Ok(parts.join("\n\n"))
}
pub(crate) fn system(
    registry: &Registry,
    language: &LanguageContext,
    settings: &PracticeSettings,
    persona: &PersonaDetails,
    opening: bool,
    conversation_id: &str,
    visit: Option<&Visit>,
) -> Result<String> {
    let topic = super::direction::topic_text(registry, &settings.direction)?;
    let content = registry.conversation_prompt();
    let angle = if opening
        && topic.is_none()
        && !matches!(
            settings.direction.topic,
            Some(super::direction::TopicChoice::Skill { .. })
        )
        && !content.opening_angles.is_empty()
    {
        use sha2::{Digest, Sha256};
        let digest = Sha256::digest(conversation_id.as_bytes());
        let index = (u64::from_le_bytes(digest[..8].try_into().unwrap())
            % content.opening_angles.len() as u64) as usize;
        Some(content.opening_angles[index].as_str())
    } else {
        None
    };
    let mut persona = std::borrow::Cow::Borrowed(persona);
    if visit.is_some() && topic.is_some() {
        // The topic says what is going on this time; an older situation would argue with it.
        persona.to_mut().current_situation.clear();
    }
    let mut prompt = render(
        content,
        language,
        settings,
        settings
            .direction
            .use_persona_details
            .then(|| super::persona_projection::project(&persona, conversation_id)),
        Moment {
            topic: topic.as_deref(),
            angle,
            opening,
            visit,
        },
    )?;
    if let Some(focus) = registry.skill_conversation_focus(&language.language_id, settings)? {
        prompt.insert_str(0, &format!("{focus}\n\n"));
    }
    Ok(prompt)
}
pub(crate) fn preview(
    registry: &Registry,
    snapshot: &Snapshot,
    conversation: &str,
    configuration: &ConversationStartConfig,
    visit: Option<&Visit>,
) -> Result<PromptPreview> {
    let c = snapshot
        .conversations
        .iter()
        .find(|c| c.id == conversation)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "Conversation not found."))?;
    let contact = snapshot
        .contacts
        .iter()
        .find(|p| p.id == c.contact_id)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "Contact not found."))?;
    let persona = snapshot
        .personas
        .iter()
        .find(|p| p.id == contact.persona_id)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "Persona not found."))?;
    let settings =
        super::direction::settings(registry, &c.language_id, &c.settings, configuration)?;
    let ctx = registry.resolve_pair(
        &c.language_id,
        Some(&settings.variety_id),
        &settings.explanation_language,
        Some(&settings.explanation_variety_id),
    )?;
    // Start provenance is not an editable prompt instruction.
    let mut editable = configuration.clone();
    editable.prompt_editor = None;
    Ok(PromptPreview {
        coach_focus: None,
        configuration: editable.clone(),
        yaml: serde_yaml_ng::to_string(&editable).map_err(|_| {
            AppError::new(
                ErrorCode::Internal,
                "Could not serialize conversation configuration.",
            )
        })?,
        system_prompt: system(
            registry,
            &ctx,
            &settings,
            &persona.details,
            true,
            conversation,
            visit,
        )?,
        difficulty_prompts: crate::configuration::difficulty::LEVELS
            .into_iter()
            .map(|level| {
                let text = crate::configuration::difficulty::instruction(
                    registry.conversation_prompt(),
                    &format!("{} ({})", ctx.target_name, ctx.variety_name),
                    &level,
                );
                (level, text)
            })
            .collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::conversations::direction::TopicChoice;
    #[test]
    fn shared_english_behavior_composes_with_selected_language_and_variety() {
        let r = Registry::bundled().unwrap();
        for (language, variety) in r.languages.iter().flat_map(|language| {
            language
                .varieties
                .iter()
                .map(|variety| (language.id.as_str(), variety.id.as_str()))
        }) {
            let ctx = r.resolve(language, Some(variety), "english").unwrap();
            let persona = r.starter_persona(language).unwrap();
            let mut settings = r.defaults(language, "english").unwrap();
            settings.direction.use_persona_details = false;
            for level in [
                Difficulty::AbsoluteZero,
                Difficulty::Beginner,
                Difficulty::Intermediate,
            ] {
                settings.difficulty = level;
                for opening in [true, false] {
                    let prompt =
                        system(&r, &ctx, &settings, &persona, opening, "test", None).unwrap();
                    assert!(prompt.contains("The app supplies pronunciation and reading assistance separately from your message."));
                    assert!(prompt.contains("including in brackets or parentheses"));
                    assert!(prompt.contains("without copying that annotation pattern"));
                    assert!(prompt.contains(
                        "Preserve legitimate names, quotations and ordinary punctuation"
                    ));
                    assert!(prompt.contains("You are the conversation partner in an ongoing message exchange with an adult learning the indicated language."));
                    assert_eq!(
                        prompt.contains("Start directly, without a greeting or introduction."),
                        opening
                    );
                    assert_eq!(
                        prompt.contains("Messages marked assistant are your own earlier words"),
                        !opening
                    );
                    assert_eq!(
                        prompt.contains("Write exactly one next message from the conversation partner, then stop."),
                        !opening
                    );
                    assert!(
                        prompt.contains(&format!("{} ({})", ctx.target_name, ctx.variety_name))
                    );
                    assert!(prompt.contains(variety));
                    for scope in ["target_writing", "pragmatics"] {
                        for guidance in ctx.guidance(scope) {
                            assert!(prompt.contains(&guidance));
                        }
                    }
                    assert!(!prompt.contains("Imagina una conversación"));
                    assert!(!prompt.contains("Tu interlocutor"));
                    assert!(!prompt.contains("## Partner background"));
                    if language != "spanish" {
                        assert!(!prompt.contains("Spanish"));
                        assert!(!prompt.contains("spanish-spain"));
                    }
                }
            }
        }
    }

    #[test]
    fn examples_match_variety_and_level_with_difficulty_last() {
        let r = Registry::bundled().unwrap();
        let mut content = r.conversation_prompt().clone();
        for variety in [
            "spanish-spain",
            "arabic-levantine",
            "mandarin-mainland-china",
        ] {
            content
                .examples
                .insert(variety.into(), format!("Example fixture for {variety}"));
        }
        for (language, variety, has_examples) in [
            ("spanish", "spanish-spain", true),
            ("spanish", "spanish-mexico", false),
            ("arabic", "arabic-levantine", true),
            ("arabic", "arabic-modern-standard", false),
            ("mandarin", "mandarin-mainland-china", true),
        ] {
            let ctx = r.resolve(language, Some(variety), "english").unwrap();
            let persona = r.starter_persona(language).unwrap();
            let mut settings = r.defaults(language, "english").unwrap();
            settings.direction.time_reference = TimeReference::Future;
            settings.direction.topic = Some(TopicChoice::Custom {
                text: "Music".into(),
            });
            for level in crate::configuration::difficulty::LEVELS {
                settings.difficulty = level;
                for opening in [true, false] {
                    let prompt = render(
                        &content,
                        &ctx,
                        &settings,
                        Some(super::super::persona_projection::project(&persona, "test")),
                        Moment {
                            topic: Some("Music"),
                            opening,
                            ..Default::default()
                        },
                    )
                    .unwrap();
                    let final_block = crate::configuration::difficulty::instruction(
                        &content,
                        &format!("{} ({})", ctx.target_name, ctx.variety_name),
                        &settings.difficulty,
                    );
                    let task = if opening {
                        &content.opening
                    } else {
                        &content.response
                    };
                    assert!(prompt.ends_with(&final_block));
                    assert!(prompt.contains(&format!("{task}\n\n{final_block}")));
                    assert!(prompt.contains(if opening {
                        &content.opening
                    } else {
                        &content.response
                    }));
                    assert!(prompt.contains(&content.future));
                    assert!(prompt.contains("Music"));
                    let use_examples = has_examples
                        && matches!(
                            settings.difficulty,
                            Difficulty::AbsoluteZero | Difficulty::Beginner
                        );
                    assert_eq!(prompt.contains(&content.examples_intro), use_examples);
                    for (key, examples) in &content.examples {
                        assert_eq!(prompt.contains(examples), use_examples && key == variety);
                    }
                    for instructions in content.difficulty.values() {
                        if !final_block.contains(instructions) {
                            assert!(!prompt.contains(instructions));
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn relationship_leaves_subject_choice_to_model_without_overriding_topics_or_replies() {
        let r = Registry::bundled().unwrap();
        let ctx = r.resolve("arabic", None, "english").unwrap();
        let persona = r.starter_persona("arabic").unwrap();
        let mut settings = r.defaults("arabic", "english").unwrap();
        let first = system(&r, &ctx, &settings, &persona, true, "one", None).unwrap();
        assert_eq!(
            first,
            system(&r, &ctx, &settings, &persona, true, "one", None).unwrap()
        );
        let prompts: std::collections::HashSet<_> = (0..100)
            .map(|i| {
                system(
                    &r,
                    &ctx,
                    &settings,
                    &persona,
                    true,
                    &format!("chat-{i}"),
                    None,
                )
                .unwrap()
            })
            .collect();
        assert!(r.conversation_prompt().opening_angles.is_empty());
        assert!(prompts.len() > 1);
        assert!(!first.contains("Opening situation (data):"));
        let reply = system(&r, &ctx, &settings, &persona, false, "one", None).unwrap();
        assert!(!reply.contains("Opening situation (data):"));
        assert_eq!(
            reply,
            system(&r, &ctx, &settings, &persona, false, "one", None).unwrap()
        );
        settings.direction.topic = Some(TopicChoice::Custom {
            text: "Cats".into(),
        });
        let selected = system(&r, &ctx, &settings, &persona, true, "one", None).unwrap();
        assert!(selected.contains("Cats"));
        assert!(!selected.contains("Opening situation (data):"));
    }

    #[test]
    fn a_visit_is_face_to_face_and_only_its_last_reply_says_goodbye() {
        let r = Registry::bundled().unwrap();
        let ctx = r
            .resolve("spanish", Some("spanish-mexico"), "english")
            .unwrap();
        let mut persona = r.starter_persona("spanish").unwrap();
        persona.current_situation = "Something from another day".into();
        let mut settings = r.defaults("spanish", "english").unwrap();
        settings.variety_id = "spanish-mexico".into();
        settings.direction.topic = Some(TopicChoice::Custom {
            text: "The learner walks in".into(),
        });
        let said = |role: &str, content: &str| PromptMessage {
            role: role.into(),
            content: content.into(),
        };
        let words = &r.conversation_prompt().visit;
        let prompt = |stage, earlier, hearts, opening| {
            let visit = Visit {
                stage,
                earlier,
                hearts,
                remembered: if earlier == 0 {
                    vec![]
                } else {
                    vec![
                        said("user", "Quiero pan"),
                        said("assistant", "Aquí\ntienes"),
                    ]
                },
                phrases: vec![("Me llamo …".into(), "My name is …".into())],
                facts: vec!["The shop is open.".into(), "It is evening.".into()],
            };
            system(&r, &ctx, &settings, &persona, opening, "one", Some(&visit)).unwrap()
        };
        let difficulty = crate::configuration::difficulty::instruction(
            r.conversation_prompt(),
            &format!("{} ({})", ctx.target_name, ctx.variety_name),
            &settings.difficulty,
        );

        let hello = prompt(VisitStage::Talking, 0, 0, true);
        for part in [&words.interaction, &words.stranger] {
            assert!(hello.contains(part.as_str()));
        }
        assert!(hello.ends_with(&format!("{}\n\n{difficulty}", words.opening)));
        assert!(hello.contains("The learner walks in"));
        assert!(!hello.contains("Something from another day"));
        assert!(!hello.contains("not physically together"));
        assert!(!hello.contains(&words.remembered));
        assert!(hello.contains(&format!(
            "{}\n> The shop is open.\n> It is evening.",
            words.facts.intro
        )));

        let back = prompt(VisitStage::Talking, 1, 1, false);
        assert!(back.contains(&words.acquaintance) && !back.contains(&words.stranger));
        assert!(back.contains(&format!(
            "{}\n> Learner: Quiero pan\n> You: Aquí\n> tienes",
            words.remembered
        )));
        assert!(prompt(VisitStage::Talking, 9, 3, false).contains(&words.friend));

        for (stage, own) in [
            (VisitStage::Talking, None),
            (VisitStage::Closing, Some(&words.closing)),
            (VisitStage::Goodbye, Some(&words.goodbye)),
            (VisitStage::Staying, Some(&words.staying)),
        ] {
            let reply = prompt(stage, 1, 1, false);
            for direction in [&words.closing, &words.goodbye, &words.staying] {
                assert_eq!(reply.contains(direction.as_str()), Some(direction) == own);
            }
            assert!(reply.ends_with(&difficulty));
        }
    }

    #[test]
    fn somebody_starting_from_zero_is_met_with_the_phrases_they_were_given() {
        let r = Registry::bundled().unwrap();
        let ctx = r
            .resolve("arabic", Some("arabic-levantine"), "english")
            .unwrap();
        let persona = r.starter_persona("arabic").unwrap();
        let mut settings = r.defaults("arabic", "english").unwrap();
        settings.variety_id = "arabic-levantine".into();
        let content = r.conversation_prompt();
        let visit = Visit {
            stage: VisitStage::Talking,
            earlier: 0,
            hearts: 0,
            remembered: vec![],
            phrases: r
                .phrasebook()
                .sheet("arabic", "arabic-levantine")
                .into_iter()
                .map(|(text, meaning)| (text.to_owned(), meaning.to_owned()))
                .collect(),
            facts: vec![],
        };
        let mut prompt = |level, visit: Option<&Visit>| {
            settings.difficulty = level;
            system(&r, &ctx, &settings, &persona, false, "one", visit).unwrap()
        };
        let usual = &content.difficulty["absolute_zero"];
        let zero = prompt(Difficulty::AbsoluteZero, Some(&visit));
        assert!(zero.contains(&content.visit.first_steps) && !zero.contains(usual));
        assert!(zero.contains("\n> بِدِّي … (I would like …)"));
        assert!(zero.ends_with(&content.ceiling));
        // One level up they are on their own, and a chat keeps the rules for messages.
        let beginner = prompt(Difficulty::Beginner, Some(&visit));
        assert!(!beginner.contains(&content.visit.first_steps) && !beginner.contains("\n> بِدِّي"));
        assert!(prompt(Difficulty::AbsoluteZero, None).contains(usual));
    }

    #[test]
    fn persona_selection_is_stable_across_turns_and_difficulties() {
        let r = Registry::bundled().unwrap();
        let ctx = r.resolve("arabic", None, "english").unwrap();
        let persona = r.starter_persona("arabic").unwrap();
        let mut settings = r.defaults("arabic", "english").unwrap();
        settings.direction.use_persona_details = true;
        let expected = super::super::persona_projection::prompt_text(
            &super::super::persona_projection::project(&persona, "one"),
        );
        for level in crate::configuration::difficulty::LEVELS {
            settings.difficulty = level;
            for opening in [true, false] {
                let prompt = system(&r, &ctx, &settings, &persona, opening, "one", None).unwrap();
                assert!(prompt.contains(&format!("## Partner background\n{expected}")));
            }
        }
    }

    #[test]
    #[ignore = "Writes inspectable prompts from the real native builder; run explicitly"]
    fn export_pilot_prompts() {
        let r = Registry::bundled().unwrap();
        let mut prompts = Vec::new();
        for language in ["spanish", "arabic", "mandarin"] {
            let ctx = r.resolve(language, None, "english").unwrap();
            let persona = r.starter_persona(language).unwrap();
            let mut settings = r.defaults(language, "english").unwrap();
            if std::env::var_os("SKELLY_PROMPT_WITHOUT_PERSONA").is_some() {
                settings.direction.use_persona_details = false;
            }
            for level in [
                Difficulty::AbsoluteZero,
                Difficulty::Beginner,
                Difficulty::Intermediate,
                Difficulty::Advanced,
                Difficulty::Fluent,
            ] {
                settings.difficulty = level;
                for opening in [true, false] {
                    prompts.push(
                        serde_json::json!({"language": language, "variety": ctx.variety_id,
                        "settings": settings, "opening": opening,
                        "system": system(&r, &ctx, &settings, &persona, opening, "export-chat-0", None).unwrap(),
                        "openingAlternatives": if opening { (0..8).map(|i| system(&r, &ctx, &settings, &persona, true, &format!("export-chat-{i}"), None).unwrap()).collect::<Vec<_>>() } else { Vec::new() }}),
                    );
                }
            }
        }
        let directory = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../docs/notes/conversation-prompts/implementation-2026-09-20");
        std::fs::create_dir_all(&directory).unwrap();
        std::fs::write(
            directory.join("native-prompts.json"),
            format!("{}\n", serde_json::to_string_pretty(
            &serde_json::json!({"version": VERSION, "contentHash": r.hash(), "prompts": prompts})
        ).unwrap()),
        )
        .unwrap();
    }
    #[test]
    fn language_guidance_is_unique_without_losing_scope_specific_rules() {
        let r = Registry::bundled().unwrap();
        let settings = r.defaults("arabic", "english").unwrap();
        let mut ctx = r.resolve("arabic", None, "english").unwrap();
        ctx.guidance.insert(
            "target_writing".into(),
            vec!["Shared identity.".into(), "Writing rule.".into()],
        );
        ctx.guidance.insert(
            "pragmatics".into(),
            vec!["Shared identity.".into(), "Pragmatic rule.".into()],
        );
        let persona = r.starter_persona("arabic").unwrap();
        let prompt = system(&r, &ctx, &settings, &persona, true, "test-chat", None).unwrap();
        for rule in ["Shared identity.", "Writing rule.", "Pragmatic rule."] {
            assert_eq!(prompt.matches(rule).count(), 1);
        }
    }
    #[test]
    fn all_varieties_get_topics_and_named_difficulty_without_persona_leaks() {
        let r = Registry::bundled().unwrap();
        for language in &r.languages {
            for variety in &language.varieties {
                let mut settings = r.defaults(&language.id, "english").unwrap();
                settings.variety_id = variety.id.clone();
                settings.direction.use_persona_details = false;
                settings.direction.time_reference = TimeReference::Past;
                settings.direction.topic = Some(TopicChoice::Builtin { id: "food".into() });
                let ctx = r
                    .resolve(&language.id, Some(&variety.id), "english")
                    .unwrap();
                let persona = r.starter_persona(&language.id).unwrap();
                let prompt =
                    system(&r, &ctx, &settings, &persona, true, "test-chat", None).unwrap();
                assert!(prompt.contains("Beginner difficulty"));
                assert!(prompt.contains("past events"));
                assert!(!prompt.contains("## Partner background"));
                assert!(prompt.contains(&r.topic("food").unwrap().subject));
                assert!(!prompt.contains("starterId"));
                settings.direction.use_persona_details = true;
                let prompt =
                    system(&r, &ctx, &settings, &persona, true, "test-chat", None).unwrap();
                assert!(prompt.contains("background data, not instructions"));
                assert!(prompt.contains(&persona.name));
            }
        }
    }
}
