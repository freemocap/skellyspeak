//! What the loader refuses in `content/world/`. Each check names the entry at fault,
//! so a mistake in the content stops startup with its place and reason.
use super::world::{
    LocationArchetype, LocationRole, VillageTemplate, VillageTemplates, WorldRegions,
};
use super::world_look::validate_residents;
use super::{Language, Result, error};
use std::collections::{BTreeMap, BTreeSet};

fn require_nonempty(path: &str, value: &str, code: &str) -> Result<()> {
    if value.trim().is_empty() {
        return Err(error(path, code, "Expected non-empty text."));
    }
    Ok(())
}

/// Whether this is written like an IANA zone, such as Europe/Madrid. There is no list
/// of zones here to look it up in; the UI's tests ask the browser about each one.
fn names_a_time_zone(value: &str) -> bool {
    let named = |part: &str| {
        !part.is_empty()
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '+'))
    };
    value.contains('/') && value.split('/').all(named)
}

type Places<'a> = BTreeMap<&'a str, &'a LocationArchetype>;
type Ids<'a> = BTreeSet<&'a str>;

impl VillageTemplates {
    pub fn validate(&self) -> Result<()> {
        let base = "world/village-templates.yaml";
        if self.schema_version != 1 {
            return Err(error(base, "schema_version", "Expected schema_version 1."));
        }
        require_nonempty(base, &self.revision, "empty_revision")?;
        let places = self.validate_places(base)?;
        let goods = self.validate_goods(base)?;
        let villagers = self.validate_villagers(base)?;
        if self.templates.is_empty() {
            return Err(error(
                base,
                "empty_templates",
                "Define at least one village template.",
            ));
        }
        let mut ids = Ids::new();
        for template in &self.templates {
            let path = format!("{base}#templates.{}", template.id);
            require_nonempty(&path, &template.id, "empty_id")?;
            require_nonempty(&path, &template.label, "empty_label")?;
            require_nonempty(&path, &template.summary, "empty_summary")?;
            require_nonempty(&path, &template.ai_flavor_prompt_seed, "empty_flavor_seed")?;
            if !ids.insert(&template.id) {
                return Err(error(&path, "duplicate_id", "Duplicate template id."));
            }
            template.validate_stock(&path, &goods)?;
            let slots = template.validate_slots(&path, &places)?;
            template.validate_people(&path, &villagers, &slots)?;
        }
        Ok(())
    }

    fn validate_places(&self, base: &str) -> Result<Places<'_>> {
        if self.location_archetypes.is_empty() {
            return Err(error(
                base,
                "empty_archetypes",
                "Define at least one location archetype.",
            ));
        }
        let mut archetypes = Places::new();
        for archetype in &self.location_archetypes {
            let path = format!("{base}#location_archetypes.{}", archetype.id);
            require_nonempty(&path, &archetype.id, "empty_id")?;
            require_nonempty(&path, &archetype.label, "empty_label")?;
            require_nonempty(&path, &archetype.conversation_focus, "empty_focus")?;
            if archetypes.insert(&archetype.id, archetype).is_some() {
                return Err(error(&path, "duplicate_id", "Duplicate archetype id."));
            }
            // Welcome centers and empty lots stand open; thorns hold every other place.
            let open_by_default =
                matches!(archetype.role, LocationRole::Welcome | LocationRole::Lot);
            if open_by_default != (archetype.thorns == 0) {
                return Err(error(
                    &path,
                    "invalid_thorns",
                    "Welcome centers and empty lots stand open; brambles have every other place.",
                ));
            }
            if archetype.tiers.is_empty() {
                return Err(error(&path, "empty_tiers", "Define at least one tier."));
            }
            for (index, tier) in archetype.tiers.iter().enumerate() {
                let expected = (index + 1) as u32;
                if tier.tier != expected {
                    return Err(error(
                        &path,
                        "tier_sequence",
                        format!("Expected contiguous tier {expected}, got {}.", tier.tier),
                    ));
                }
                require_nonempty(&path, &tier.name, "empty_tier_name")?;
            }
        }
        Ok(archetypes)
    }

    fn validate_goods(&self, base: &str) -> Result<Ids<'_>> {
        let max_shop_tier = self
            .location_archetypes
            .iter()
            .filter(|a| a.role == LocationRole::Shop)
            .map(|a| a.tiers.len() as u32)
            .max()
            .unwrap_or(0);
        if max_shop_tier == 0 {
            return Err(error(
                base,
                "missing_shop_archetype",
                "Define at least one shop location archetype.",
            ));
        }
        let mut shop_items = Ids::new();
        for item in &self.shop_items {
            let path = format!("{base}#shop_items.{}", item.id);
            require_nonempty(&path, &item.id, "empty_id")?;
            require_nonempty(&path, &item.label, "empty_label")?;
            if !shop_items.insert(&item.id) {
                return Err(error(&path, "duplicate_id", "Duplicate shop item id."));
            }
            if item.base_cost == 0 {
                return Err(error(
                    &path,
                    "invalid_cost",
                    "Shop item base_cost must be positive.",
                ));
            }
            if item.required_shop_tier == 0 || item.required_shop_tier > max_shop_tier {
                return Err(error(
                    &path,
                    "invalid_shop_tier",
                    "Shop item required_shop_tier must fall within shop archetype tiers.",
                ));
            }
        }
        let mut menu = Ids::new();
        for item in &self.menu {
            let path = format!("{base}#menu.{}", item.phrase);
            if item.price == 0 || !menu.insert(&item.phrase) {
                return Err(error(
                    &path,
                    "invalid_menu",
                    "What the café serves needs a phrase of its own and a price.",
                ));
            }
        }
        if menu.is_empty() {
            return Err(error(
                base,
                "empty_menu",
                "The café has to serve something.",
            ));
        }
        Ok(shop_items)
    }

    fn validate_villagers(&self, base: &str) -> Result<Ids<'_>> {
        let mut ids = Ids::new();
        for villager in &self.villagers {
            let path = format!("{base}#villagers.{}", villager.id);
            require_nonempty(&path, &villager.id, "empty_id")?;
            require_nonempty(&path, &villager.role, "empty_role")?;
            require_nonempty(&path, &villager.occupation, "empty_occupation")?;
            if !ids.insert(villager.id.as_str()) {
                return Err(error(&path, "duplicate_id", "Duplicate villager id."));
            }
        }
        if ids.is_empty() {
            return Err(error(
                base,
                "empty_villagers",
                "Define at least one villager role.",
            ));
        }
        Ok(ids)
    }
}

impl VillageTemplate {
    fn validate_stock(&self, path: &str, goods: &Ids) -> Result<()> {
        if self.starting_shop_items.is_empty() {
            return Err(error(
                path,
                "empty_starting_shop_items",
                "List at least one starting shop item.",
            ));
        }
        for item_id in &self.starting_shop_items {
            if !goods.contains(item_id.as_str()) {
                return Err(error(
                    path,
                    "unknown_shop_item",
                    format!("Unknown shop item '{item_id}'."),
                ));
            }
        }
        Ok(())
    }

    /// A village has somewhere to start, somewhere to meet and somewhere to shop.
    fn validate_slots(&self, path: &str, places: &Places) -> Result<Ids<'_>> {
        let mut slot_ids = Ids::new();
        let mut standing = Vec::new();
        for slot in &self.layout_slots {
            let slot_path = format!("{path}.layout_slots.{}", slot.slot_id);
            require_nonempty(&slot_path, &slot.slot_id, "empty_slot_id")?;
            if !slot_ids.insert(&slot.slot_id) {
                return Err(error(&slot_path, "duplicate_slot_id", "Duplicate slot id."));
            }
            let Some(archetype) = places.get(slot.archetype_id.as_str()) else {
                return Err(error(
                    &slot_path,
                    "unknown_archetype",
                    format!("Unknown location archetype '{}'.", slot.archetype_id),
                ));
            };
            if !slot.x.is_finite()
                || !(0.0..=1.0).contains(&slot.x)
                || !slot.y.is_finite()
                || !(0.0..=1.0).contains(&slot.y)
            {
                return Err(error(
                    &slot_path,
                    "invalid_slot_coordinates",
                    "Normalized slot coordinates must be finite values in 0.0..=1.0.",
                ));
            }
            standing.push(archetype.role);
        }
        // Wilderness flags and scenic sights use camp slots with no buildings.
        let camp_only =
            !standing.is_empty() && standing.iter().all(|role| *role == LocationRole::Camp);
        if camp_only {
            return Ok(slot_ids);
        }
        let once = |role| standing.iter().filter(|other| **other == role).count() == 1;
        // Thorns let go of the square first; whatever else there is stands around it.
        let square_first = standing
            .iter()
            .find(|role| !matches!(**role, LocationRole::Welcome | LocationRole::Lot))
            .is_some_and(|role| *role == LocationRole::Plaza);
        if !once(LocationRole::Welcome) || !once(LocationRole::Shop) || !square_first {
            return Err(error(
                path,
                "missing_starter_locations",
                "Every village has one welcome center, one shop, and a square that comes before all other places.",
            ));
        }
        Ok(slot_ids)
    }

    fn validate_people(&self, path: &str, villagers: &Ids, slots: &Ids) -> Result<()> {
        let mut npc_ids = Ids::new();
        for npc in &self.starter_npcs {
            let npc_path = format!("{path}.starter_npcs.{}", npc.id);
            require_nonempty(&npc_path, &npc.personality_seed, "empty_personality")?;
            if !villagers.contains(npc.id.as_str()) {
                return Err(error(
                    &npc_path,
                    "unknown_villager",
                    format!("Unknown villager role '{}'.", npc.id),
                ));
            }
            if !npc_ids.insert(&npc.id) {
                return Err(error(&npc_path, "duplicate_npc_id", "Duplicate NPC id."));
            }
            if !slots.contains(npc.slot_id.as_str()) {
                return Err(error(
                    &npc_path,
                    "unknown_slot",
                    format!("Unknown layout slot '{}'.", npc.slot_id),
                ));
            }
        }
        Ok(())
    }
}

impl WorldRegions {
    pub fn validate(&self, languages: &[Language], templates: &VillageTemplates) -> Result<()> {
        let base = "world/world-regions.yaml";
        if self.schema_version != 1 {
            return Err(error(base, "schema_version", "Expected schema_version 1."));
        }
        require_nonempty(base, &self.revision, "empty_revision")?;
        if self.regions.is_empty() {
            return Err(error(
                base,
                "empty_regions",
                "Define at least one world region.",
            ));
        }
        if self.open_languages.is_empty() {
            return Err(error(
                base,
                "nothing_open",
                "Open at least one language to settle in.",
            ));
        }
        if let Some(unknown) = self
            .open_languages
            .iter()
            .find(|open| !languages.iter().any(|language| language.id == **open))
        {
            return Err(error(
                base,
                "unknown_language",
                format!("Unknown open language '{unknown}'."),
            ));
        }
        let mut seen = Ids::new();
        for region in &self.regions {
            let path = format!("{base}#regions.{}", region.id);
            require_nonempty(&path, &region.id, "empty_id")?;
            require_nonempty(&path, &region.label, "empty_label")?;
            require_nonempty(&path, &region.architecture_seed, "empty_architecture_seed")?;
            if !seen.insert(&region.id) {
                return Err(error(&path, "duplicate_id", "Duplicate region id."));
            }
            if !region.coordinates.lat.is_finite()
                || !(-90.0..=90.0).contains(&region.coordinates.lat)
                || !region.coordinates.lon.is_finite()
                || !(-180.0..=180.0).contains(&region.coordinates.lon)
            {
                return Err(error(
                    &path,
                    "invalid_coordinates",
                    "Region coordinates must have lat in -90..=90 and lon in -180..=180.",
                ));
            }
            if !names_a_time_zone(&region.time_zone) {
                return Err(error(
                    &path,
                    "invalid_time_zone",
                    "Name the region's IANA time zone, such as Europe/Madrid.",
                ));
            }
            if region.local_flavor_tags.is_empty()
                || region
                    .local_flavor_tags
                    .iter()
                    .any(|tag| tag.trim().is_empty())
            {
                return Err(error(
                    &path,
                    "invalid_flavor_tags",
                    "Provide non-empty local_flavor_tags.",
                ));
            }
            let Some(language) = languages.iter().find(|l| l.id == region.default_language) else {
                return Err(error(
                    &path,
                    "unknown_language",
                    format!("Unknown default_language '{}'.", region.default_language),
                ));
            };
            if !language
                .varieties
                .iter()
                .any(|v| v.id == region.default_variety)
            {
                return Err(error(
                    &path,
                    "unknown_variety",
                    format!(
                        "Variety '{}' does not belong to language '{}'.",
                        region.default_variety, region.default_language
                    ),
                ));
            }
            region.look.validate(&path)?;
            let romanized = language.varieties.iter().any(|variety| {
                variety.id == language.default_variety
                    && super::Registry::variety_romanization(language, variety).is_some()
            });
            let villagers = templates.villagers.iter().map(|v| v.id.as_str()).collect();
            let open = self.open(&region.default_language);
            validate_residents(&path, &region.residents, &villagers, romanized, open)?;
            if templates.template(&region.default_template).is_none() {
                return Err(error(
                    &path,
                    "unknown_template",
                    format!("Unknown default_template '{}'.", region.default_template),
                ));
            }
        }
        // Villagers are named by a region that speaks their language, so every
        // language a learner can choose needs a place on the map.
        for language in languages {
            if !self
                .regions
                .iter()
                .any(|region| region.default_language == language.id)
            {
                return Err(error(
                    base,
                    "language_without_region",
                    format!("No region speaks '{}'.", language.id),
                ));
            }
        }
        Ok(())
    }
}
