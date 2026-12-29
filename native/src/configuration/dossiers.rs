//! Grounded place dossiers, reusable architectural profiles, and visit-scoped storylet frames.
//! Loaded from `content/world/{architectural-profiles,storylets,place-dossiers}.yaml`.
use super::world_look::{
    LampStyle, PavingStyle, RoofStyle, VillageLandmark, WallStyle, WorldPaint,
};
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use ts_rs::TS;

const MAX_FACT_SUMMARY_CHARS: usize = 160;
const MAX_NEIGHBOR_HOOK_CHARS: usize = 140;

pub use super::world::TownSetting;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum IndexicalPropKind {
    KilnPottery,
    DyeVat,
    SpiceStall,
    FishRack,
    OlivePress,
    VineTrellis,
    CoffeeRack,
    StonePlaque,
    AqueductArch,
    FerrySign,
    Milestone,
    MusicStage,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum PropSlotAffinity {
    Plaza,
    Workshop,
    Cafe,
    Shore,
    Bridge,
    Landmark,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum FactCategory {
    Craft,
    Cuisine,
    Landmark,
    Geography,
    History,
    Music,
    Nature,
    Culture,
    Trade,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum NeighborRelation {
    Road,
    Rail,
    Ferry,
    CoastalRoute,
    MountainPass,
    RiverRoute,
    TradeRoute,
    PilgrimageRoute,
    AirLink,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "UPPERCASE")]
pub enum CompassBearing {
    N,
    Ne,
    E,
    Se,
    S,
    Sw,
    W,
    Nw,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct ArchitecturalProfile {
    pub id: String,
    pub label: String,
    pub paving: PavingStyle,
    pub stone: WorldPaint,
    pub cliff: WorldPaint,
    pub wall: WallStyle,
    pub paints: Vec<WorldPaint>,
    pub roof: RoofStyle,
    pub roof_paint: WorldPaint,
    pub frame: WorldPaint,
    pub accents: Vec<WorldPaint>,
    pub arched: bool,
    pub chimneys: bool,
    pub lamp: LampStyle,
    pub default_landmark: VillageLandmark,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct ArchitecturalProfilesDocument {
    pub schema_version: u32,
    pub revision: String,
    pub profiles: Vec<ArchitecturalProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct StoryletOpen {
    pub guidance: String,
    pub short_template: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct StoryletDevelop {
    pub guidance: String,
    pub stay_on_followup: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct StoryletClose {
    pub guidance: String,
    pub atlas_check_prompt: String,
    pub lead_pivot: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct StoryletFrame {
    pub id: String,
    pub label: String,
    pub fact_categories: Vec<FactCategory>,
    pub npc_roles: Vec<String>,
    #[serde(default)]
    pub prop_kinds: Vec<IndexicalPropKind>,
    pub requires_neighbor: bool,
    pub open: StoryletOpen,
    pub develop: StoryletDevelop,
    pub close: StoryletClose,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct StoryletsDocument {
    pub schema_version: u32,
    pub revision: String,
    pub storylets: Vec<StoryletFrame>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct DossierLandmark {
    pub name: String,
    pub local_name: String,
    pub famous: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct DossierProp {
    pub kind: IndexicalPropKind,
    pub slot_affinity: PropSlotAffinity,
    pub label: String,
    pub local_label: String,
    pub fact_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct DossierFact {
    pub id: String,
    pub category: FactCategory,
    pub atlas_label: String,
    pub short_hint: String,
    pub summary: String,
    pub source_url: String,
    pub source_section: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct DossierNeighbor {
    pub target_place_id: String,
    pub relation: NeighborRelation,
    pub bearing: CompassBearing,
    pub distance_km: u32,
    pub shared_thread: String,
    pub hook: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PlaceDossier {
    pub place_id: String,
    pub name: String,
    pub own_name: String,
    pub language_id: String,
    pub variety_id: String,
    pub cluster: String,
    pub lat: f64,
    pub lon: f64,
    pub elevation_m: i32,
    pub koppen: String,
    pub setting: TownSetting,
    pub architectural_profile: String,
    pub landmark: DossierLandmark,
    pub props: Vec<DossierProp>,
    pub facts: Vec<DossierFact>,
    pub neighbors: Vec<DossierNeighbor>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PlaceDossiersDocument {
    pub schema_version: u32,
    pub revision: String,
    pub dossiers: Vec<PlaceDossier>,
}

fn require_nonempty(path: &str, value: &str, code: &str) -> Result<()> {
    if value.trim().is_empty() {
        return Err(error(path, code, "Expected non-empty text."));
    }
    Ok(())
}

fn validate_header(base: &str, schema_version: u32, revision: &str) -> Result<()> {
    if schema_version != 1 {
        return Err(error(base, "schema_version", "Expected schema_version 1."));
    }
    require_nonempty(base, revision, "empty_revision")
}

impl ArchitecturalProfilesDocument {
    pub fn load_from_yaml(text: &str) -> Result<Self> {
        let doc: Self = serde_yaml_ng::from_str(text)
            .map_err(|e| error("world/architectural-profiles.yaml", "yaml", e))?;
        doc.validate()?;
        Ok(doc)
    }

    pub fn get(&self, id: &str) -> Option<&ArchitecturalProfile> {
        self.profiles.iter().find(|p| p.id == id)
    }

    pub fn validate(&self) -> Result<()> {
        let base = "world/architectural-profiles.yaml";
        validate_header(base, self.schema_version, &self.revision)?;
        if self.profiles.is_empty() {
            return Err(error(
                base,
                "empty_profiles",
                "Define at least one profile.",
            ));
        }
        let mut seen = BTreeSet::new();
        for p in &self.profiles {
            let path = format!("{base}#profiles.{}", p.id);
            require_nonempty(&path, &p.id, "empty_id")?;
            require_nonempty(&path, &p.label, "empty_label")?;
            if !seen.insert(p.id.as_str()) {
                return Err(error(&path, "duplicate_id", "Duplicate profile id."));
            }
            if p.paints.is_empty() {
                return Err(error(
                    &path,
                    "empty_paints",
                    "Need at least one wall paint.",
                ));
            }
            if p.accents.is_empty() {
                return Err(error(
                    &path,
                    "empty_accents",
                    "Need at least one accent paint.",
                ));
            }
        }
        Ok(())
    }
}

impl StoryletsDocument {
    pub fn load_from_yaml(text: &str) -> Result<Self> {
        let doc: Self =
            serde_yaml_ng::from_str(text).map_err(|e| error("world/storylets.yaml", "yaml", e))?;
        doc.validate()?;
        Ok(doc)
    }

    pub fn get(&self, id: &str) -> Option<&StoryletFrame> {
        self.storylets.iter().find(|s| s.id == id)
    }

    pub fn validate(&self) -> Result<()> {
        let base = "world/storylets.yaml";
        validate_header(base, self.schema_version, &self.revision)?;
        if self.storylets.is_empty() {
            return Err(error(
                base,
                "empty_storylets",
                "Define at least one storylet.",
            ));
        }
        let mut seen = BTreeSet::new();
        for f in &self.storylets {
            let path = format!("{base}#storylets.{}", f.id);
            for (val, code) in [
                (&f.id, "empty_id"),
                (&f.label, "empty_label"),
                (&f.open.guidance, "empty_open_guidance"),
                (&f.open.short_template, "empty_short_template"),
                (&f.develop.guidance, "empty_develop_guidance"),
                (&f.close.guidance, "empty_close_guidance"),
                (&f.close.atlas_check_prompt, "empty_atlas_check"),
                (&f.close.lead_pivot, "empty_lead_pivot"),
            ] {
                require_nonempty(&path, val, code)?;
            }
            if !seen.insert(f.id.as_str()) {
                return Err(error(&path, "duplicate_id", "Duplicate storylet id."));
            }
            if f.fact_categories.is_empty() || f.npc_roles.is_empty() {
                return Err(error(
                    &path,
                    "empty_bindings",
                    "Need fact_categories and npc_roles.",
                ));
            }
        }
        Ok(())
    }
}

impl PlaceDossiersDocument {
    pub fn load_from_yaml(text: &str) -> Result<Self> {
        serde_yaml_ng::from_str(text).map_err(|e| error("world/place-dossiers.yaml", "yaml", e))
    }

    pub fn get(&self, place_id: &str) -> Option<&PlaceDossier> {
        self.dossiers.iter().find(|d| d.place_id == place_id)
    }

    pub fn validate(&self, profiles: &ArchitecturalProfilesDocument) -> Result<()> {
        let base = "world/place-dossiers.yaml";
        validate_header(base, self.schema_version, &self.revision)?;
        if self.dossiers.is_empty() {
            return Err(error(
                base,
                "empty_dossiers",
                "Define at least one dossier.",
            ));
        }
        let profile_ids: BTreeSet<&str> = profiles.profiles.iter().map(|p| p.id.as_str()).collect();
        let mut ids = BTreeSet::new();
        let mut clusters: BTreeMap<&str, BTreeSet<&str>> = BTreeMap::new();

        for d in &self.dossiers {
            let path = format!("{base}#{}", d.place_id);
            for (val, code) in [
                (&d.place_id, "empty_place_id"),
                (&d.name, "empty_name"),
                (&d.own_name, "empty_own_name"),
                (&d.language_id, "empty_language_id"),
                (&d.variety_id, "empty_variety_id"),
                (&d.cluster, "empty_cluster"),
                (&d.koppen, "empty_koppen"),
                (&d.landmark.name, "empty_landmark_name"),
                (&d.landmark.local_name, "empty_landmark_local_name"),
                (&d.landmark.famous, "empty_landmark_famous"),
            ] {
                require_nonempty(&path, val, code)?;
            }
            if !ids.insert(d.place_id.as_str()) {
                return Err(error(&path, "duplicate_place_id", "Duplicate place_id."));
            }
            if !d.lat.is_finite()
                || !d.lon.is_finite()
                || !(-90.0..=90.0).contains(&d.lat)
                || !(-180.0..=180.0).contains(&d.lon)
            {
                return Err(error(
                    &path,
                    "invalid_coordinates",
                    "Coordinates out of range.",
                ));
            }
            if !profile_ids.contains(d.architectural_profile.as_str()) {
                return Err(error(
                    &path,
                    "unknown_architectural_profile",
                    format!(
                        "Unknown architectural profile '{}'.",
                        d.architectural_profile
                    ),
                ));
            }
            let fact_ids = validate_facts(&path, &d.facts)?;
            validate_props(&path, &d.props, &fact_ids)?;
            clusters
                .entry(d.cluster.as_str())
                .or_default()
                .insert(d.place_id.as_str());
        }

        validate_neighbor_graph(base, &self.dossiers, &ids, &clusters)
    }
}

fn validate_facts<'a>(path: &str, facts: &'a [DossierFact]) -> Result<BTreeSet<&'a str>> {
    if !(3..=4).contains(&facts.len()) {
        return Err(error(
            path,
            "fact_count",
            "Each dossier requires 3 to 4 fact cards.",
        ));
    }
    let mut seen = BTreeSet::new();
    for f in facts {
        let fpath = format!("{path}.facts.{}", f.id);
        require_nonempty(&fpath, &f.id, "empty_fact_id")?;
        if !seen.insert(f.id.as_str()) {
            return Err(error(&fpath, "duplicate_fact_id", "Duplicate fact id."));
        }
        require_nonempty(&fpath, &f.atlas_label, "empty_atlas_label")?;
        require_nonempty(&fpath, &f.short_hint, "empty_short_hint")?;
        require_nonempty(&fpath, &f.summary, "empty_summary")?;
        require_nonempty(&fpath, &f.source_section, "empty_source_section")?;
        if f.summary.chars().count() > MAX_FACT_SUMMARY_CHARS {
            return Err(error(
                &fpath,
                "summary_too_long",
                "Fact summary exceeds 160 chars.",
            ));
        }
        let valid_wiki =
            f.source_url.starts_with("https://") && f.source_url.contains(".wikipedia.org/wiki/");
        if !valid_wiki {
            return Err(error(
                &fpath,
                "invalid_source_url",
                "Expected Wikipedia URL.",
            ));
        }
    }
    Ok(seen)
}

fn validate_props(path: &str, props: &[DossierProp], fact_ids: &BTreeSet<&str>) -> Result<()> {
    if !(2..=3).contains(&props.len()) {
        return Err(error(
            path,
            "prop_count",
            "Each dossier requires 2 to 3 indexical props.",
        ));
    }
    for p in props {
        require_nonempty(path, &p.label, "empty_prop_label")?;
        require_nonempty(path, &p.local_label, "empty_prop_local_label")?;
        if !fact_ids.contains(p.fact_id.as_str()) {
            return Err(error(
                path,
                "unknown_prop_fact",
                format!("Unknown fact_id '{}'.", p.fact_id),
            ));
        }
    }
    Ok(())
}

fn validate_neighbor_graph<'a>(
    base: &str,
    dossiers: &'a [PlaceDossier],
    ids: &BTreeSet<&'a str>,
    clusters: &BTreeMap<&'a str, BTreeSet<&'a str>>,
) -> Result<()> {
    let mut adj: BTreeMap<&str, BTreeSet<&str>> = BTreeMap::new();
    for d in dossiers {
        let path = format!("{base}#{}", d.place_id);
        if d.neighbors.is_empty() {
            return Err(error(
                &path,
                "isolated_place",
                "Need at least one neighbor link.",
            ));
        }
        let mut seen = BTreeSet::new();
        for nb in &d.neighbors {
            if nb.target_place_id == d.place_id {
                return Err(error(
                    &path,
                    "self_neighbor",
                    "Place cannot neighbor itself.",
                ));
            }
            if !ids.contains(nb.target_place_id.as_str()) {
                return Err(error(
                    &path,
                    "unknown_neighbor",
                    format!("Unknown target '{}'.", nb.target_place_id),
                ));
            }
            if !seen.insert(nb.target_place_id.as_str()) {
                return Err(error(
                    &path,
                    "duplicate_neighbor",
                    format!("Duplicate target '{}'.", nb.target_place_id),
                ));
            }
            if nb.distance_km == 0 {
                return Err(error(
                    &path,
                    "zero_distance",
                    "distance_km must be positive.",
                ));
            }
            require_nonempty(&path, &nb.shared_thread, "empty_shared_thread")?;
            require_nonempty(&path, &nb.hook, "empty_hook")?;
            if nb.hook.chars().count() > MAX_NEIGHBOR_HOOK_CHARS {
                return Err(error(
                    &path,
                    "hook_too_long",
                    "Neighbor hook exceeds 140 chars.",
                ));
            }
            adj.entry(d.place_id.as_str())
                .or_default()
                .insert(nb.target_place_id.as_str());
            adj.entry(nb.target_place_id.as_str())
                .or_default()
                .insert(d.place_id.as_str());
        }
    }
    for (cluster, members) in clusters {
        let Some(&start) = members.iter().next() else {
            continue;
        };
        let mut visited = BTreeSet::from([start]);
        let mut queue = VecDeque::from([start]);
        while let Some(cur) = queue.pop_front() {
            if let Some(nexts) = adj.get(cur) {
                for &next in nexts {
                    if members.contains(next) && visited.insert(next) {
                        queue.push_back(next);
                    }
                }
            }
        }
        if visited.len() != members.len() {
            return Err(error(
                format!("{base}#cluster.{cluster}"),
                "disconnected_cluster",
                format!("Cluster '{cluster}' has disconnected pilot places."),
            ));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const PROFILES_YAML: &str = include_str!("../../../content/world/architectural-profiles.yaml");
    const STORYLETS_YAML: &str = include_str!("../../../content/world/storylets.yaml");
    const DOSSIERS_YAML: &str = include_str!("../../../content/world/place-dossiers.yaml");

    #[test]
    fn bundled_profiles_storylets_and_global_dossiers_validate() {
        let profiles = ArchitecturalProfilesDocument::load_from_yaml(PROFILES_YAML)
            .expect("architectural-profiles.yaml must parse and validate");
        assert_eq!(profiles.profiles.len(), 16);

        let storylets = StoryletsDocument::load_from_yaml(STORYLETS_YAML)
            .expect("storylets.yaml must parse and validate");
        assert_eq!(storylets.storylets.len(), 5);
        assert!(
            storylets
                .get("traveler_jigsaw_lead")
                .unwrap()
                .requires_neighbor
        );

        let dossiers = PlaceDossiersDocument::load_from_yaml(DOSSIERS_YAML)
            .expect("place-dossiers.yaml must parse");
        dossiers
            .validate(&profiles)
            .expect("all global dossiers must validate");
        assert_eq!(dossiers.dossiers.len(), 174);
        assert!(
            dossiers
                .dossiers
                .iter()
                .filter(|d| d.language_id == "spanish")
                .count()
                >= 50
        );
        assert!(
            dossiers
                .dossiers
                .iter()
                .filter(|d| d.language_id == "english")
                .count()
                >= 48
        );
        assert!(
            dossiers
                .dossiers
                .iter()
                .filter(|d| d.language_id == "french")
                .count()
                >= 22
        );
        assert!(
            dossiers
                .dossiers
                .iter()
                .filter(|d| d.language_id == "arabic")
                .count()
                >= 26
        );
        assert!(dossiers.get("copan").is_some());
        assert!(dossiers.get("dingle").is_some());
        assert!(dossiers.get("city-paris").is_some());
        assert!(dossiers.get("city-cairo").is_some());
        assert!(dossiers.get("city-campeche").is_some());
        assert!(dossiers.get("city-tampa").is_some());
        assert!(dossiers.get("city-tokyo").is_some());
    }

    #[test]
    fn validation_rejects_unknown_profile_and_overlong_summary() {
        let profiles = ArchitecturalProfilesDocument::load_from_yaml(PROFILES_YAML).unwrap();
        let mut doc = PlaceDossiersDocument::load_from_yaml(DOSSIERS_YAML).unwrap();
        doc.dossiers[0].architectural_profile = "nonexistent-style".into();
        assert_eq!(
            doc.validate(&profiles).unwrap_err().code,
            "unknown_architectural_profile"
        );

        let mut doc = PlaceDossiersDocument::load_from_yaml(DOSSIERS_YAML).unwrap();
        doc.dossiers[0].facts[0].summary = "x".repeat(MAX_FACT_SUMMARY_CHARS + 1);
        assert_eq!(
            doc.validate(&profiles).unwrap_err().code,
            "summary_too_long"
        );
    }
}
