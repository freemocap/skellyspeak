//! A recording as the recognizers take it: 16,000 samples a second. They bring everything down to that by themselves
//! [@groq_transcription_input], so whoever sends more only sends it for longer: a microphone gives three times as much.
//! What is kept, played and drawn stays as it was recorded.
use std::io::Cursor;

pub(crate) const RATE: u32 = 16_000;
/// Speech is let through up to here, and nothing from half of the new rate on, which would come back as a wrong tone.
const PASSED: f64 = 7_000.0;
const STOPPED: f64 = 8_000.0;

fn common(a: u32, b: u32) -> u32 {
    if b == 0 { a } else { common(b, a % b) }
}

/// The modified Bessel function of the first kind that the window is made of.
fn bessel(x: f64) -> f64 {
    let (mut sum, mut term) = (1.0, 1.0);
    for k in 1..32 {
        term *= (x / (2.0 * f64::from(k))).powi(2);
        sum += term;
    }
    sum
}

/// The filter between the samples, one row for each place that a new sample can have between two old ones.
fn filter(rate: u32, places: u32) -> (usize, Vec<Vec<f32>>) {
    let rate = f64::from(rate);
    let width = (STOPPED - PASSED) / rate;
    let middle = (STOPPED + PASSED) / rate;
    // A window after Kaiser that leaves less than a thousandth of what must not get through.
    let half = (52.0 / (2.285 * std::f64::consts::TAU * width) / 2.0).ceil();
    let shape = 5.65;
    let row = |place: u32| {
        let shift = f64::from(place) / f64::from(places);
        let weights: Vec<f64> = (0..=2 * half as i64 + 1)
            .map(|at| {
                let x = at as f64 - half - shift;
                let inside = 1.0 - (x / (half + 1.0)).powi(2);
                if inside <= 0.0 {
                    return 0.0;
                }
                let turn = std::f64::consts::PI * middle * x;
                let sinc = if x == 0.0 { 1.0 } else { turn.sin() / turn };
                sinc * bessel(shape * inside.sqrt())
            })
            .collect();
        let sum: f64 = weights.iter().sum();
        weights.iter().map(|weight| (weight / sum) as f32).collect()
    };
    (half as usize, (0..places).map(row).collect())
}

/// `None` where nothing is won, or where it is no plain recording: then it goes as it is.
pub(crate) fn for_recognition(wav: &[u8]) -> Option<Vec<u8>> {
    let mut reader = hound::WavReader::new(Cursor::new(wav)).ok()?;
    let spec = reader.spec();
    let plain = spec.channels == 1
        && spec.bits_per_sample == 16
        && spec.sample_format == hound::SampleFormat::Int;
    if !plain || spec.sample_rate <= RATE {
        return None;
    }
    let samples: Vec<f32> = reader
        .samples::<i16>()
        .map(|sample| sample.map(f32::from))
        .collect::<Result<_, _>>()
        .ok()?;
    let shared = common(spec.sample_rate, RATE);
    let (places, step) = (
        u64::from(RATE / shared),
        u64::from(spec.sample_rate / shared),
    );
    let (half, rows) = filter(spec.sample_rate, places as u32);
    let mut packed = Cursor::new(Vec::new());
    let mut writer = hound::WavWriter::new(
        &mut packed,
        hound::WavSpec {
            sample_rate: RATE,
            ..spec
        },
    )
    .ok()?;
    let count = samples.len() as u64 * places / step;
    for new in 0..count {
        let at = (new * step / places) as usize;
        let row = &rows[(new * step % places) as usize];
        let sum: f32 = row
            .iter()
            .enumerate()
            .filter_map(|(k, weight)| {
                let from = (at + k).checked_sub(half)?;
                samples.get(from).map(|sample| sample * weight)
            })
            .sum();
        let sample = sum.round().clamp(f32::from(i16::MIN), f32::from(i16::MAX));
        writer.write_sample(sample as i16).ok()?;
    }
    writer.finalize().ok()?;
    Some(packed.into_inner())
}

#[cfg(test)]
pub(crate) fn tone(rate: u32, hertz: f64, seconds: f64) -> Vec<u8> {
    let mut bytes = Cursor::new(Vec::new());
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: rate,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer = hound::WavWriter::new(&mut bytes, spec).unwrap();
    for at in 0..(f64::from(rate) * seconds) as u32 {
        let turn = std::f64::consts::TAU * hertz * f64::from(at) / f64::from(rate);
        writer.write_sample((turn.sin() * 20_000.0) as i16).unwrap();
    }
    writer.finalize().unwrap();
    bytes.into_inner()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn samples(wav: &[u8]) -> (u32, Vec<f64>) {
        let mut reader = hound::WavReader::new(Cursor::new(wav)).unwrap();
        let rate = reader.spec().sample_rate;
        let samples = reader.samples::<i16>().map(|one| f64::from(one.unwrap()));
        (rate, samples.collect())
    }

    #[test]
    fn a_recording_is_sent_at_the_rate_that_recognizers_work_with_and_sounds_the_same_to_them() {
        for rate in [44_100, 48_000, 96_000] {
            for hertz in [200.0, 1_000.0, 6_500.0] {
                let small = for_recognition(&tone(rate, hertz, 0.5)).unwrap();
                let (at, heard) = samples(&small);
                assert_eq!((at, heard.len()), (RATE, 8_000), "{rate} {hertz}");
                // The same tone at the same moment, not only one as loud. Both ends have nothing beside them.
                for (nth, sample) in heard.iter().enumerate().skip(400).take(7_200) {
                    let turn = std::f64::consts::TAU * hertz * nth as f64 / f64::from(RATE);
                    let off = (sample - turn.sin() * 20_000.0).abs();
                    assert!(off < 200.0, "{rate} {hertz}: sample {nth} is off by {off}");
                }
            }
            // What the lower rate cannot carry is gone, and does not come back as another tone.
            let (_, heard) = samples(&for_recognition(&tone(rate, 10_000.0, 0.5)).unwrap());
            let loudest = heard[400..7_600]
                .iter()
                .fold(0.0, |most: f64, one| most.max(one.abs()));
            assert!(loudest < 40.0, "{rate}: {loudest} is left of it");
        }
    }

    #[test]
    fn a_third_of_the_bytes_goes_out_and_whatever_is_small_enough_stays_as_it_is() {
        let recorded = tone(48_000, 440.0, 1.0);
        let sent = for_recognition(&recorded).unwrap();
        assert_eq!(sent.len(), 44 + 32_000);
        assert_eq!(recorded.len(), 44 + 96_000);
        assert!(for_recognition(&sent).is_none());
        assert!(for_recognition(&tone(8_000, 440.0, 0.1)).is_none());
        assert!(for_recognition(b"no recording").is_none());
        // One that has been cut off in the middle is left to whoever says what is wrong with it.
        assert!(for_recognition(&recorded[..recorded.len() - 7]).is_none());
    }
}
