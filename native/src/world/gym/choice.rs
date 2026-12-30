//! Choosing around how hard it should be. Whatever is close enough to that is as good as anything else that is, and among those it
//! goes by what is liked better. One of so many is clearly easier, so that something goes well. Where there is too little of what
//! is wanted, the nearest comes up.
use super::judge;
use crate::configuration::gym::GymChallengePolicy;
use crate::drill::comparison::matching_view;

/// So far apart two things can be and still be as hard as each other.
const CLOSE: u8 = 8;

/// How far something is from what is wanted, in steps within which everything is as good.
pub(super) fn off(hardness: u8, wanted: u8) -> usize {
    usize::from(hardness.abs_diff(wanted) / CLOSE)
}

/// How hard things should be that come one after the other.
#[derive(Debug, Clone, Copy)]
pub(super) struct Around<'p> {
    policy: &'p GymChallengePolicy,
    pub wanted: u8,
    /// The place of the first one that is easier, from 0.
    first: usize,
}

impl<'p> Around<'p> {
    /// `first` is the place of the first one that is easier than the others.
    pub fn new(policy: &'p GymChallengePolicy, wanted: u8, first: usize) -> Self {
        Self {
            policy,
            wanted,
            first,
        }
    }

    /// How hard the one at this place should be, from 0. Any so many neighbors have one among them that is easier.
    pub fn at(&self, place: usize) -> u8 {
        let one_in = self.policy.one_easier_in as usize;
        if place % one_in == self.first % one_in {
            self.easier()
        } else {
            self.wanted
        }
    }

    /// How hard those are that are easier.
    pub fn easier(&self) -> u8 {
        let by = u8::try_from(self.policy.easier_by).unwrap_or(u8::MAX);
        self.wanted.saturating_sub(by)
    }
}

/// What a line is made of, to tell how much of it is in another one: its words, and where no spaces are written between them any
/// two signs that follow one another. One sign alone is in so many lines there that it says nothing.
pub(super) fn made_of(line: &str) -> Vec<String> {
    let runs = judge::runs(line, |word| {
        Some(matching_view(word)).filter(|view| !view.is_empty())
    });
    let mut all = Vec::new();
    for run in runs {
        let signs: Vec<String> = run.into_iter().map(|(.., sign)| sign).collect();
        if signs.len() == 1 {
            all.extend(signs);
        } else {
            all.extend(signs.windows(2).map(|two| two.concat()));
        }
    }
    all
}

/// Whether two lines have most of what they are made of in common, so that nobody wants to say both of them one after the other.
pub(super) fn much_alike(one: &[String], other: &[String]) -> bool {
    let (short, long) = if one.len() <= other.len() {
        (one, other)
    } else {
        (other, one)
    };
    let both = short.iter().filter(|word| long.contains(word)).count();
    both * 2 > short.len()
}

/// The best of all that are left, which is taken out. The first one counts where several are as good.
pub(super) fn take<T, K: Ord>(left: &mut Vec<T>, key: impl Fn(&T) -> K) -> Option<T> {
    let (at, _) = left
        .iter()
        .enumerate()
        .min_by_key(|(at, one)| (key(one), *at))?;
    Some(left.remove(at))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    #[test]
    fn one_of_six_neighbors_is_easier() {
        let config = Registry::bundled().unwrap();
        let policy = &config.behavioral_shaping().gym.challenge;
        let around = Around::new(policy, 60, 2);
        let all: Vec<u8> = (0..60).map(|place| around.at(place)).collect();
        for six in all.windows(6) {
            assert_eq!(six.iter().filter(|hardness| **hardness == 35).count(), 1);
            assert_eq!(six.iter().filter(|hardness| **hardness == 60).count(), 5);
        }
        // Nothing is easier than nothing.
        assert_eq!(Around::new(policy, 10, 0).at(0), 0);
        assert_eq!((off(50, 55), off(50, 58), off(10, 90)), (0, 1, 10));
    }

    #[test]
    fn lines_with_most_of_their_words_in_common_are_much_alike() {
        for (one, other, alike) in [
            ("el tren sale a las nueve", "el tren sale a la una", true),
            ("la casa", "la casa blanca", true),
            // An article alone is not most of it.
            ("la mesa", "la silla", false),
            ("quiero un café", "tengo un gato", false),
            ("駅まで歩きます。", "駅まで歩きました。", true),
            ("我想喝茶。", "我想喝水。", true),
            // Signs that are in every second line do not make two of them alike.
            ("いいえ", "新しい家は大きいです。", false),
            ("昼です", "これは本です。", false),
            ("我是老师。", "你是学生。", false),
        ] {
            assert_eq!(much_alike(&made_of(one), &made_of(other)), alike, "{one}");
            assert_eq!(much_alike(&made_of(other), &made_of(one)), alike, "{one}");
        }
    }
}
