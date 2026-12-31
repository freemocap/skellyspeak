//! What can be seen of somebody in the crowd, and what of that can be said. The names are those of `world/square.yaml`.
//!
//! Not everything that is said is clearly so or clearly not. Curly hair can be short as well, and what is a hat in one language
//! and a cap in another has a single name in many. So a thing can also be perhaps true of somebody. It is only ever said of
//! people of whom it clearly is, and it never tells them apart from somebody of whom it perhaps is.
use super::{SquarePersonView, SquareThing};
use crate::configuration::world_look::{HairCut, Headwear, WorldPaint};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// What people differ in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Kind {
    HairColor,
    Hair,
    Head,
    Glasses,
    Face,
    Shirt,
    Tie,
    Earrings,
    Holding,
}

/// Something that can be said of somebody, such as that they wear a cap.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub(super) struct Fact {
    pub kind: Kind,
    pub value: &'static str,
}

/// Whether something is so.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum Fits {
    No,
    Perhaps,
    Yes,
}

impl Fits {
    fn when(so: bool) -> Self {
        if so { Self::Yes } else { Self::No }
    }
}

const HAIR_COLORS: &[&str] = &["black", "brown", "blond", "red", "gray"];
const HAIR: &[&str] = &["long", "short", "curly", "bun", "braids"];
const HEAD: &[&str] = &["straw_hat", "cap", "headscarf", "flower", "nothing"];
const YES_OR_NO: &[&str] = &["yes", "no"];
const YES: &[&str] = &["yes"];
const FACE: &[&str] = &["beard", "mustache", "nothing"];
const SHIRTS: &[&str] = &[
    "red", "blue", "green", "yellow", "white", "black", "purple", "pink",
];
const THINGS: &[&str] = &[
    "cat",
    "dog",
    "hen",
    "parrot",
    "book",
    "letter",
    "map",
    "cup",
    "bread",
    "cake",
    "ice_cream",
    "flowers",
    "umbrella",
    "guitar",
    "balloon",
    "ball",
    "present",
    "clock",
];
/// Many languages have one name for both, or they look much the same.
const NEARLY_THE_SAME: &[(Kind, &str, &str)] = &[
    (Kind::HairColor, "black", "brown"),
    (Kind::Shirt, "blue", "green"),
    (Kind::Shirt, "red", "pink"),
    (Kind::Shirt, "purple", "pink"),
    (Kind::Holding, "ball", "balloon"),
    (Kind::Holding, "hen", "parrot"),
    (Kind::Holding, "letter", "map"),
    (Kind::Holding, "letter", "book"),
];

impl Kind {
    pub const ALL: [Self; 9] = [
        Self::HairColor,
        Self::Hair,
        Self::Head,
        Self::Glasses,
        Self::Face,
        Self::Shirt,
        Self::Tie,
        Self::Earrings,
        Self::Holding,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Self::HairColor => "hair_color",
            Self::Hair => "hair",
            Self::Head => "head",
            Self::Glasses => "glasses",
            Self::Face => "face",
            Self::Shirt => "shirt",
            Self::Tie => "tie",
            Self::Earrings => "earrings",
            Self::Holding => "holding",
        }
    }

    /// Everything of this kind that can be said.
    pub fn values(self) -> &'static [&'static str] {
        match self {
            Self::HairColor => HAIR_COLORS,
            Self::Hair => HAIR,
            Self::Head => HEAD,
            Self::Glasses => YES_OR_NO,
            Self::Face => FACE,
            Self::Shirt => SHIRTS,
            Self::Tie | Self::Earrings => YES,
            Self::Holding => THINGS,
        }
    }

    /// What of it says that something is not there.
    pub fn absence(self) -> Option<&'static str> {
        match self {
            Self::Glasses => Some("no"),
            Self::Head | Self::Face => Some("nothing"),
            _ => None,
        }
    }
}

pub(super) fn names() -> BTreeMap<&'static str, Vec<&'static str>> {
    let sorted = |kind: Kind| {
        let mut values = kind.values().to_vec();
        values.sort_unstable();
        (kind.name(), values)
    };
    Kind::ALL.into_iter().map(sorted).collect()
}

impl Fact {
    pub fn new(kind: Kind, value: &'static str) -> Self {
        Self { kind, value }
    }

    /// Something is said not to be there.
    pub fn is_absence(self) -> bool {
        self.kind.absence() == Some(self.value)
    }
}

/// What a color in the picture is called.
pub(super) fn hair_color(paint: WorldPaint) -> Option<&'static str> {
    Some(match paint {
        WorldPaint::Black | WorldPaint::Charcoal => "black",
        WorldPaint::Teak | WorldPaint::Wood => "brown",
        WorldPaint::Gold => "blond",
        WorldPaint::Orange => "red",
        WorldPaint::Grey | WorldPaint::Silver => "gray",
        _ => return None,
    })
}

fn shirt(paint: WorldPaint) -> Option<&'static str> {
    Some(match paint {
        WorldPaint::Red => "red",
        WorldPaint::Cobalt => "blue",
        WorldPaint::Leaf => "green",
        WorldPaint::Gold => "yellow",
        WorldPaint::White => "white",
        WorldPaint::Black | WorldPaint::Charcoal => "black",
        WorldPaint::Violet => "purple",
        WorldPaint::Pink => "pink",
        _ => return None,
    })
}

pub(super) const fn thing(thing: SquareThing) -> &'static str {
    match thing {
        SquareThing::Cat => "cat",
        SquareThing::Dog => "dog",
        SquareThing::Hen => "hen",
        SquareThing::Parrot => "parrot",
        SquareThing::Book => "book",
        SquareThing::Letter => "letter",
        SquareThing::Map => "map",
        SquareThing::Cup => "cup",
        SquareThing::Bread => "bread",
        SquareThing::Cake => "cake",
        SquareThing::IceCream => "ice_cream",
        SquareThing::Flowers => "flowers",
        SquareThing::Umbrella => "umbrella",
        SquareThing::Guitar => "guitar",
        SquareThing::Balloon => "balloon",
        SquareThing::Ball => "ball",
        SquareThing::Present => "present",
        SquareThing::Clock => "clock",
    }
}

fn hair(value: &str, cut: HairCut) -> Fits {
    let perhaps = |cuts: &[HairCut]| {
        if cuts.contains(&cut) {
            Fits::Perhaps
        } else {
            Fits::No
        }
    };
    match (value, cut) {
        ("long", HairCut::Long)
        | ("short", HairCut::Short)
        | ("curly", HairCut::Curly)
        | ("bun", HairCut::Bun)
        | ("braids", HairCut::Braids) => Fits::Yes,
        ("long", _) => perhaps(&[HairCut::Braids, HairCut::Curly, HairCut::Bun, HairCut::Bob]),
        ("short", _) => perhaps(&[HairCut::Curly, HairCut::Bun, HairCut::Bob, HairCut::Shaved]),
        // Braids that are put up, or a knot that is braided.
        ("bun", _) => perhaps(&[HairCut::Braids]),
        ("braids", _) => perhaps(&[HairCut::Bun]),
        _ => Fits::No,
    }
}

fn head(value: &str, person: &SquarePersonView) -> Fits {
    let on = person.look.headwear;
    let hat = matches!(on, Headwear::Straw | Headwear::Cap | Headwear::Beret);
    match value {
        "straw_hat" if on == Headwear::Straw => Fits::Yes,
        "cap" if on == Headwear::Cap => Fits::Yes,
        "straw_hat" | "cap" if hat => Fits::Perhaps,
        "headscarf" => Fits::when(on == Headwear::Scarf),
        "flower" if person.flower => Fits::Yes,
        "flower" if person.holds == Some(SquareThing::Flowers) => Fits::Perhaps,
        "nothing" if on == Headwear::None && !person.flower => Fits::Yes,
        "nothing" if !hat => Fits::Perhaps,
        _ => Fits::No,
    }
}

fn face(value: &str, person: &SquarePersonView) -> Fits {
    let (beard, mustache) = (person.look.beard, person.mustache && !person.look.beard);
    match value {
        "beard" if beard => Fits::Yes,
        "mustache" if mustache => Fits::Yes,
        "beard" | "mustache" if beard || mustache => Fits::Perhaps,
        "nothing" if mustache => Fits::Perhaps,
        "nothing" => Fits::when(!beard),
        _ => Fits::No,
    }
}

/// The same thing, or one that goes by the same name in many languages.
fn same(fact: Fact, has: Option<&str>) -> Fits {
    let Some(has) = has else { return Fits::No };
    let near = |(kind, one, other): &(Kind, &str, &str)| {
        *kind == fact.kind
            && ((*one == fact.value && *other == has) || (*other == fact.value && *one == has))
    };
    if fact.value == has {
        Fits::Yes
    } else if NEARLY_THE_SAME.iter().any(near) {
        Fits::Perhaps
    } else {
        Fits::No
    }
}

/// Whether something can be said of somebody.
pub(super) fn fits(fact: Fact, person: &SquarePersonView) -> Fits {
    let look = &person.look;
    let covered = look.headwear == Headwear::Scarf;
    match fact.kind {
        // Nobody can see what is under a headscarf.
        Kind::HairColor | Kind::Hair if covered => Fits::Perhaps,
        Kind::HairColor => same(fact, hair_color(look.hair)),
        Kind::Hair => hair(fact.value, look.cut),
        Kind::Head => head(fact.value, person),
        Kind::Glasses => Fits::when((fact.value == "yes") == look.glasses),
        Kind::Face => face(fact.value, person),
        Kind::Shirt => same(fact, shirt(look.top)),
        Kind::Tie => Fits::when(person.tie),
        Kind::Earrings => Fits::when(person.earrings),
        Kind::Holding if fact.value == "flowers" && person.flower && person.holds.is_none() => {
            Fits::Perhaps
        }
        Kind::Holding => same(fact, person.holds.map(thing)),
    }
}

/// Everything that is clearly so with somebody.
pub(super) fn facts(person: &SquarePersonView) -> impl Iterator<Item = Fact> + '_ {
    let all = Kind::ALL.into_iter().flat_map(|kind| {
        let values = kind.values().iter();
        values.map(move |value| Fact::new(kind, value))
    });
    all.filter(|fact| fits(*fact, person) == Fits::Yes)
}
