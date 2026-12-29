/// Longest recording accepted, in seconds. A held button or a stuck auto-stop would otherwise fill memory with audio
/// that nobody is going to transcribe. Reaching it is an error, not a silent truncation.
pub(super) const LONGEST_SECONDS: u32 = 120;

/// Around sound that has been in sixteen bits all along.
pub(super) fn around(pcm: &[u8], sample_rate: u32) -> Vec<u8> {
    let size = pcm.len() as u32;
    let mut wav = Vec::with_capacity(44 + pcm.len());
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + size).to_le_bytes());
    wav.extend_from_slice(b"WAVEfmt ");
    wav.extend_from_slice(&16_u32.to_le_bytes());
    // PCM, one channel.
    wav.extend_from_slice(&1_u16.to_le_bytes());
    wav.extend_from_slice(&1_u16.to_le_bytes());
    wav.extend_from_slice(&sample_rate.to_le_bytes());
    wav.extend_from_slice(&(sample_rate * 2).to_le_bytes());
    wav.extend_from_slice(&2_u16.to_le_bytes());
    wav.extend_from_slice(&16_u16.to_le_bytes());
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&size.to_le_bytes());
    wav.extend_from_slice(pcm);
    wav
}

/// Mono 16-bit PCM WAV, which is what the transcription endpoints accept.
pub(super) fn encode_wav(samples: &[f32], sample_rate: u32) -> Result<Vec<u8>, String> {
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut cursor = std::io::Cursor::new(Vec::new());
    {
        let mut writer = hound::WavWriter::new(&mut cursor, spec)
            .map_err(|e| format!("The recording could not be encoded: {e}"))?;
        for s in samples {
            let clamped = s.clamp(-1.0, 1.0);
            writer
                .write_sample((clamped * i16::MAX as f32) as i16)
                .map_err(|e| format!("The recording could not be encoded: {e}"))?;
        }
        writer
            .finalize()
            .map_err(|e| format!("The recording could not be encoded: {e}"))?;
    }
    Ok(cursor.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sound_that_was_in_sixteen_bits_all_along_makes_the_same_file() {
        let samples = [-1.0, -0.25, 0.0, 0.5, 1.0];
        let pcm = |sample: &f32| ((sample * i16::MAX as f32) as i16).to_le_bytes();
        let pcm: Vec<u8> = samples.iter().flat_map(pcm).collect();
        assert_eq!(around(&pcm, 48000), encode_wav(&samples, 48000).unwrap());
    }
}
