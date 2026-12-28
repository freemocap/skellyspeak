//! Recordings and speech in about half the room, without losing anything: every sample is guessed from the ones before
//! it, and only by how much the guess is off is written down, in as few bits as such numbers take. This is what FLAC
//! does in its simplest form. Only WAV with 16 bits a sample is packed, and only if it comes back byte for byte.

const MARK: &[u8; 4] = b"SKW1";
const BLOCK: usize = 2048;
/// A number that would take more ones than this is written out.
const LONG: u32 = 20;

pub(crate) fn is_packed(bytes: &[u8]) -> bool {
    bytes.starts_with(MARK)
}

/// Where the samples are, and how many channels take turns in them.
fn samples(wav: &[u8]) -> Option<(std::ops::Range<usize>, usize)> {
    if wav.len() < 44 || &wav[..4] != b"RIFF" || &wav[8..12] != b"WAVE" {
        return None;
    }
    let number = |at: usize, count: usize| -> usize {
        let bytes = &wav[at..at + count];
        bytes
            .iter()
            .rev()
            .fold(0, |sum, byte| sum << 8 | usize::from(*byte))
    };
    let mut at = 12;
    let mut channels = 0;
    while at + 8 <= wav.len() {
        let size = number(at + 4, 4);
        let body = at + 8;
        match &wav[at..at + 4] {
            b"fmt " if size >= 16 && body + 16 <= wav.len() => {
                if number(body, 2) != 1 || number(body + 14, 2) != 16 {
                    return None;
                }
                channels = number(body + 2, 2);
            }
            b"data" => {
                let end = body.checked_add(size)?.min(wav.len());
                let whole = (end - body) / 2 * 2;
                return ((1..=2).contains(&channels) && whole > 0)
                    .then_some((body..body + whole, channels));
            }
            _ => {}
        }
        at = body.checked_add(size)?.checked_add(size % 2)?;
    }
    None
}

#[derive(Default)]
struct Writer {
    bytes: Vec<u8>,
    held: u64,
    count: u32,
}

impl Writer {
    /// Up to 32 bits at once.
    fn put(&mut self, value: u32, bits: u32) {
        self.held = self.held << bits | u64::from(value);
        self.count += bits;
        while self.count >= 8 {
            self.count -= 8;
            self.bytes.push((self.held >> self.count) as u8);
        }
    }
    fn end(mut self) -> Vec<u8> {
        if self.count > 0 {
            self.put(0, 8 - self.count);
        }
        self.bytes
    }
}

struct Reader<'a> {
    bytes: &'a [u8],
    at: usize,
    held: u64,
    count: u32,
}

impl Reader<'_> {
    fn take(&mut self, bits: u32) -> Option<u32> {
        while self.count < bits {
            self.held = self.held << 8 | u64::from(*self.bytes.get(self.at)?);
            self.at += 1;
            self.count += 8;
        }
        self.count -= bits;
        Some((self.held >> self.count & ((1_u64 << bits) - 1)) as u32)
    }
}

/// What the next sample would be if the line went on: standing still, straight on, or in the same curve.
fn guess(order: u32, before: [i32; 3]) -> i32 {
    let [a, b, c] = before;
    match order {
        0 => 0,
        1 => a,
        2 => 2 * a - b,
        _ => 3 * a - 3 * b + c,
    }
}

pub(crate) fn pack(wav: &[u8]) -> Option<Vec<u8>> {
    let (range, channels) = samples(wav)?;
    let values: Vec<i32> = wav[range.clone()]
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| i32::from(i16::from_le_bytes(*pair)))
        .collect();
    let mut packed = MARK.to_vec();
    packed.push(channels as u8);
    for part in [&wav[..range.start], &wav[range.end..]] {
        packed.extend_from_slice(&(part.len() as u32).to_le_bytes());
        packed.extend_from_slice(part);
    }
    packed.extend_from_slice(&(values.len() as u32).to_le_bytes());
    let mut writer = Writer::default();
    let mut before = [[0_i32; 3]; 2];
    let mut off = vec![0_u32; BLOCK];
    for (nth, block) in values.chunks(BLOCK).enumerate() {
        let first = nth * BLOCK;
        // Whichever guess was closest all in all. The differences are small against the sums.
        let mut sums = [0_u64; 4];
        let mut trying = before;
        for (index, value) in block.iter().enumerate() {
            let last = &mut trying[(first + index) % channels];
            for (order, sum) in sums.iter_mut().enumerate() {
                *sum += u64::from((value - guess(order as u32, *last)).unsigned_abs());
            }
            *last = [*value, last[0], last[1]];
        }
        let order = (0..4).min_by_key(|order| sums[*order]).unwrap_or(0) as u32;
        for (index, value) in block.iter().enumerate() {
            let last = &mut before[(first + index) % channels];
            let miss = value - guess(order, *last);
            *last = [*value, last[0], last[1]];
            // Small in either direction becomes small: 0, -1, 1, -2, 2 are 0, 1, 2, 3, 4.
            off[index] = (miss << 1 ^ miss >> 31) as u32;
        }
        let mean = off[..block.len()]
            .iter()
            .map(|n| u64::from(*n))
            .sum::<u64>()
            / block.len() as u64;
        let low = (64 - mean.leading_zeros()).saturating_sub(1).min(20);
        writer.put(order, 2);
        writer.put(low, 5);
        for miss in &off[..block.len()] {
            let high = miss >> low;
            if high < LONG {
                // So many ones and a zero, then the lower bits as they are.
                writer.put(((1 << high) - 1) << 1, high + 1);
                writer.put(miss & ((1 << low) - 1), low);
            } else {
                writer.put((1 << LONG) - 1, LONG);
                writer.put(*miss, 32);
            }
        }
    }
    packed.extend(writer.end());
    // Whatever would not come back the way it was stays the way it is.
    (packed.len() < wav.len() && unpack(&packed, wav.len()).as_deref() == Some(wav))
        .then_some(packed)
}

fn number(rest: &mut &[u8]) -> Option<usize> {
    let (number, more) = rest.split_first_chunk::<4>()?;
    *rest = more;
    Some(u32::from_le_bytes(*number) as usize)
}

pub(crate) fn unpack(packed: &[u8], limit: usize) -> Option<Vec<u8>> {
    let mut rest = packed.strip_prefix(MARK)?;
    let channels = usize::from(*rest.first()?);
    if !(1..=2).contains(&channels) {
        return None;
    }
    rest = &rest[1..];
    let length = number(&mut rest)?;
    let (head, more) = rest.split_at_checked(length)?;
    rest = more;
    let length = number(&mut rest)?;
    let (tail, more) = rest.split_at_checked(length)?;
    rest = more;
    let count = number(&mut rest)?;
    let whole = head
        .len()
        .checked_add(count.checked_mul(2)?)?
        .checked_add(tail.len())?;
    if whole > limit {
        return None;
    }
    let mut wav = Vec::with_capacity(whole);
    wav.extend_from_slice(head);
    let mut reader = Reader {
        bytes: rest,
        at: 0,
        held: 0,
        count: 0,
    };
    let mut before = [[0_i32; 3]; 2];
    let (mut order, mut low) = (0, 0);
    for index in 0..count {
        if index % BLOCK == 0 {
            order = reader.take(2)?;
            low = reader.take(5)?;
        }
        let mut high = 0;
        while high < LONG && reader.take(1)? == 1 {
            high += 1;
        }
        let miss = if high == LONG {
            reader.take(32)?
        } else {
            high << low | reader.take(low)?
        };
        let miss = (miss >> 1) as i32 ^ -((miss & 1) as i32);
        let last = &mut before[index % channels];
        let value = guess(order, *last).wrapping_add(miss);
        *last = [value, last[0], last[1]];
        wav.extend_from_slice(&i16::try_from(value).ok()?.to_le_bytes());
    }
    wav.extend_from_slice(tail);
    Some(wav)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wav(channels: u16, bits: u16, samples: &[i16]) -> Vec<u8> {
        let mut bytes = std::io::Cursor::new(Vec::new());
        let mut writer = hound::WavWriter::new(
            &mut bytes,
            hound::WavSpec {
                channels,
                sample_rate: 24_000,
                bits_per_sample: bits,
                sample_format: hound::SampleFormat::Int,
            },
        )
        .unwrap();
        for sample in samples {
            writer.write_sample(*sample).unwrap();
        }
        writer.finalize().unwrap();
        bytes.into_inner()
    }

    fn voice(count: usize) -> Vec<i16> {
        let mut noise = 7_u32;
        (0..count)
            .map(|n| {
                noise = noise.wrapping_mul(1_103_515_245).wrapping_add(12_345);
                let time = n as f64 / 24_000.0;
                let loud = (time * 3.0).sin().abs() * 9_000.0;
                let tone = (time * 900.0).sin() + (time * 2_300.0).sin() * 0.4;
                (tone * loud) as i16 + (noise >> 26) as i16
            })
            .collect()
    }

    #[test]
    fn every_sound_comes_back_byte_for_byte() {
        let whole = voice(50_000);
        let packed = pack(&wav(1, 16, &whole)).unwrap();
        assert!(
            packed.len() * 3 < 100_000 * 2,
            "only {} of 100000",
            packed.len()
        );
        let steps: Vec<i16> = (0..6_000)
            .map(|n| if n % 97 < 48 { i16::MAX } else { i16::MIN })
            .collect();
        for (channels, samples) in [
            (1, &whole[..]),
            (2, &whole[..4_000]),
            (1, &steps[..]),
            (1, &[0; 9_000][..]),
            (1, &whole[..2_049]),
        ] {
            let mut original = wav(channels, 16, samples);
            // Whatever stands after the samples stays as well.
            original.extend_from_slice(b"LIST\x04\0\0\0abcd");
            if let Some(packed) = pack(&original) {
                assert_eq!(unpack(&packed, original.len()).unwrap(), original);
                assert!(unpack(&packed, original.len() - 1).is_none());
            }
        }
        assert!(
            pack(&wav(1, 16, &whole)).is_some() && pack(&wav(2, 16, &whole[..4_000])).is_some()
        );
    }

    #[test]
    fn nothing_else_is_touched_and_damage_is_noticed() {
        assert!(pack(b"RIFF").is_none());
        assert!(pack(&wav(1, 24, &voice(3_000))).is_none());
        assert!(pack(&[7; 5_000]).is_none());
        let packed = pack(&wav(1, 16, &voice(9_000))).unwrap();
        assert!(unpack(&packed[..packed.len() / 2], usize::MAX).is_none());
        assert!(!is_packed(b"RIFF") && is_packed(&packed));
    }
}
