//! Lines that somebody can build. Which words go into one is only looked at by their letters: the marks
//! come with the line.
use crate::drill::comparison::matching_view;
use crate::learning::coaching::answer_lines::WordsToBuild;

fn letters(text: &str) -> String {
    let view = matching_view(text);
    view.chars().filter(|one| !one.is_whitespace()).collect()
}

/// Whether there are forms among the words that make up this line, one after the other and as often as they
/// are needed.
fn makes(words: &WordsToBuild, line: &str) -> bool {
    let forms: Vec<_> = words
        .words
        .iter()
        .flat_map(|word| {
            let turned = word.forms.iter();
            let turned = turned.flat_map(|forms| [&forms.now, &forms.before, &forms.later]);
            let turned = turned.flatten().map(|form| form.text.as_str());
            turned.chain([word.text.as_str()]).map(letters)
        })
        .filter(|form| !form.is_empty())
        .collect();
    let line = letters(line);
    let mut reached = vec![false; line.len() + 1];
    reached[0] = true;
    for at in 0..line.len() {
        if reached[at] {
            for form in forms
                .iter()
                .filter(|form| line[at..].starts_with(form.as_str()))
            {
                reached[at + form.len()] = true;
            }
        }
    }
    !line.is_empty() && reached[line.len()]
}

/// The line that is known already, or whatever the writer had in mind, as far as it can be built.
pub(super) fn lines(words: &WordsToBuild, known: Option<&str>) -> Vec<String> {
    // What only the learner knows is for them to write.
    let ideas = words.ideas.iter().map(|idea| idea.text.clone());
    let ideas = ideas.filter(|line| !line.contains('…'));
    let wanted = known.map_or_else(|| ideas.collect(), |known| vec![known.to_owned()]);
    let can = |line: &String| makes(words, line);
    wanted.into_iter().filter(can).collect()
}
