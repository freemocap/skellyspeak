//! Bounded, ordered PCM transport. Detection and publication remain shared.
use super::wav;
use base64::{Engine, engine::general_purpose::STANDARD};

/// The most samples that come at once.
const MOST: usize = 8192;

/// What the page hears comes as text, sixteen bits for every sample.
pub(super) fn decoded(pcm_base64: &str) -> Result<Vec<u8>, &'static str> {
    let invalid = "Invalid microphone audio chunk.";
    if pcm_base64.len() > (MOST * 2).div_ceil(3) * 4 {
        return Err(invalid);
    }
    let pcm = STANDARD.decode(pcm_base64).map_err(|_| invalid)?;
    if pcm.len() % 2 == 0 {
        Ok(pcm)
    } else {
        Err(invalid)
    }
}

pub(super) fn samples(pcm: &[u8]) -> Vec<f32> {
    let (pairs, _) = pcm.as_chunks::<2>();
    let whole = pairs.iter().map(|pair| i16::from_le_bytes(*pair));
    whole.map(|sample| f32::from(sample) / 32768.0).collect()
}

/// Pieces come one after the other, all of them at one rate.
#[derive(Default)]
struct Order {
    rate: Option<u32>,
    next: u32,
}
impl Order {
    fn check(&self, sequence: u32, rate: u32) -> Result<(), &'static str> {
        if sequence != self.next {
            return Err("Microphone audio arrived out of sequence.");
        }
        if !(8000..=96000).contains(&rate) || self.rate.is_some_and(|value| value != rate) {
            return Err("Microphone sample rate changed or is unsupported.");
        }
        Ok(())
    }
    fn accept(&mut self, rate: u32) {
        self.rate = Some(rate);
        self.next += 1;
    }
}

/// What a listening run hears, until it has been looked through.
#[derive(Default)]
pub(super) struct BrowserCapture {
    order: Order,
    samples: Vec<f32>,
}
impl BrowserCapture {
    pub fn push(
        &mut self,
        sequence: u32,
        rate: u32,
        samples: Vec<f32>,
    ) -> Result<(), &'static str> {
        self.order.check(sequence, rate)?;
        if samples.is_empty()
            || samples.len() > MOST
            || samples.iter().any(|v| !v.is_finite() || v.abs() > 1.0)
        {
            return Err("Invalid microphone audio chunk.");
        }
        if self.samples.len() + samples.len() > rate as usize * 2 {
            return Err("Microphone audio delivery fell behind. Listening stopped.");
        }
        self.order.accept(rate);
        self.samples.extend(samples);
        Ok(())
    }
    pub fn drain(&mut self) -> Option<(u32, Vec<f32>)> {
        self.order
            .rate
            .map(|rate| (rate, std::mem::take(&mut self.samples)))
    }
}

/// A single recording that the page makes. What it sends is only put down here. Looking at it is done beside that, so
/// that no piece of sound waits for a picture of the one before.
#[derive(Default)]
pub(super) struct PageCapture {
    order: Order,
    pcm: Vec<u8>,
    analysed: usize,
}
impl PageCapture {
    pub fn push(&mut self, sequence: u32, rate: u32, pcm: &[u8]) -> Result<(), &'static str> {
        self.order.check(sequence, rate)?;
        if pcm.is_empty() {
            return Err("Invalid microphone audio chunk.");
        }
        let longest = 2 * rate as usize * wav::LONGEST_SECONDS as usize;
        if self.pcm.len() + pcm.len() > longest {
            return Err("Recording exceeded two minutes. Please record a shorter message.");
        }
        self.order.accept(rate);
        self.pcm.extend_from_slice(pcm);
        Ok(())
    }
    /// What came since the last call. The recording keeps all of it.
    pub fn take_unanalysed(&mut self) -> Option<(u32, Vec<f32>)> {
        let rate = self.order.rate?;
        let fresh = samples(&self.pcm[self.analysed..]);
        self.analysed = self.pcm.len();
        Some((rate, fresh))
    }
    /// The whole recording, once the page has sent the last of it.
    pub fn finish(self) -> Result<Vec<u8>, &'static str> {
        let nothing = "The microphone captured no audio samples.";
        let rate = self.order.rate.ok_or(nothing)?;
        Ok(wav::around(&self.pcm, rate))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sixteen_bits_come_as_text_and_nothing_else_is_taken_for_sound() {
        let sound = [i16::MIN, -1, 0, 16384, i16::MAX];
        let pcm: Vec<u8> = sound.iter().flat_map(|value| value.to_le_bytes()).collect();
        let heard = decoded(&STANDARD.encode(&pcm)).unwrap();
        assert_eq!(heard, pcm);
        let samples = samples(&heard);
        assert_eq!((samples[0], samples[2], samples[3]), (-1.0, 0.0, 0.5));
        assert!(decoded(&STANDARD.encode(vec![0; MOST * 2])).is_ok());
        for wrong in [
            "not sound",
            &STANDARD.encode([1]),
            &STANDARD.encode(vec![0; MOST * 2 + 6]),
        ] {
            assert!(decoded(wrong).is_err());
        }
    }
    fn sound(samples: usize) -> Vec<u8> {
        16384_i16.to_le_bytes().repeat(samples)
    }
    #[test]
    fn what_the_page_sends_in_order_is_the_recording_and_is_looked_at_once() {
        let mut page = PageCapture::default();
        assert!(page.take_unanalysed().is_none());
        page.push(0, 16000, &sound(8000)).unwrap();
        assert_eq!(page.take_unanalysed(), Some((16000, vec![0.5; 8000])));
        assert!(page.push(2, 16000, &sound(800)).is_err());
        assert!(page.push(1, 8000, &sound(800)).is_err());
        assert!(page.push(1, 16000, &[]).is_err());
        page.push(1, 16000, &sound(400)).unwrap();
        page.push(2, 16000, &sound(400)).unwrap();
        assert_eq!(page.take_unanalysed(), Some((16000, vec![0.5; 800])));
        assert_eq!(page.take_unanalysed(), Some((16000, vec![])));
        // Whatever was refused is not in it.
        assert_eq!(page.finish(), Ok(wav::around(&sound(8800), 16000)));
        assert!(PageCapture::default().finish().is_err());
    }
    #[test]
    fn a_recording_that_the_page_makes_ends_after_two_minutes() {
        let mut page = PageCapture::default();
        for sequence in 0..120 {
            page.push(sequence, 8000, &sound(8000)).unwrap();
        }
        assert!(page.push(120, 8000, &sound(1)).is_err());
    }
    #[test]
    fn preserves_order_and_rejects_gaps_duplicates_rate_changes_and_overflow() {
        let mut capture = BrowserCapture::default();
        assert!(capture.drain().is_none());
        capture.push(0, 8000, vec![0.1; 8000]).unwrap();
        assert!(capture.push(0, 8000, vec![0.2]).is_err());
        assert!(capture.push(2, 8000, vec![0.2]).is_err());
        assert!(capture.push(1, 16000, vec![0.2]).is_err());
        capture.push(1, 8000, vec![0.2; 8000]).unwrap();
        assert!(capture.push(2, 8000, vec![0.3]).is_err());
        let (rate, samples) = capture.drain().unwrap();
        assert_eq!(rate, 8000);
        assert_eq!(samples.len(), 16000);
        assert_eq!(samples[7999], 0.1);
        assert_eq!(samples[8000], 0.2);
        assert!(capture.push(2, 8000, vec![f32::NAN]).is_err());
        capture.push(2, 8000, vec![0.3]).unwrap();
    }
}
