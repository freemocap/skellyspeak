//! Steps and records are JSON in which the same names stand hundreds of times. They are kept in about a sixth of the
//! room. What is not packed is JSON, and begins like it, so both can be read.
use super::{Result, fault};
use flate2::{Compression, read::ZlibDecoder, write::ZlibEncoder};
use std::io::{Read, Write};

/// Below this it takes longer than it saves.
const SMALL: usize = 512;

pub fn pack(bytes: &[u8]) -> Vec<u8> {
    if bytes.len() < SMALL || bytes.first() != Some(&b'{') {
        return bytes.to_vec();
    }
    let mut encoder = ZlibEncoder::new(Vec::with_capacity(bytes.len() / 4), Compression::fast());
    match encoder.write_all(bytes).and_then(|()| encoder.finish()) {
        Ok(packed) if packed.len() < bytes.len() => packed,
        _ => bytes.to_vec(),
    }
}

pub fn is_packed(bytes: &[u8]) -> bool {
    // The first byte of every zlib stream with a window of 32 KB. No JSON begins with an x.
    bytes.first() == Some(&0x78)
}

/// The limit is for what comes out, so that a small file cannot become a large surprise.
pub fn unpack(bytes: Vec<u8>, limit: usize) -> Result<Vec<u8>> {
    if !is_packed(&bytes) {
        return Ok(bytes);
    }
    let mut plain = Vec::with_capacity(bytes.len().saturating_mul(6).min(limit));
    let most = u64::try_from(limit).unwrap_or(u64::MAX).saturating_add(1);
    ZlibDecoder::new(bytes.as_slice())
        .take(most)
        .read_to_end(&mut plain)
        .map_err(|_| fault("record_mismatch", "packed"))?;
    if plain.len() > limit {
        return Err(fault("record_byte_limit", "packed"));
    }
    Ok(plain)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_comes_back_byte_for_byte_and_never_larger_than_allowed() {
        let text = format!(
            "{{\"steps\":[{}]}}",
            vec!["{\"node\":\"reply\"}"; 500].join(",")
        );
        let packed = pack(text.as_bytes());
        assert!(is_packed(&packed) && packed.len() * 10 < text.len());
        assert_eq!(unpack(packed.clone(), text.len()).unwrap(), text.as_bytes());
        assert_eq!(
            unpack(packed.clone(), text.len() - 1).unwrap_err().code,
            "record_byte_limit"
        );
        assert_eq!(
            unpack(packed[..packed.len() / 2].to_vec(), text.len())
                .unwrap_err()
                .code,
            "record_mismatch"
        );
        for small in [b"{}".as_slice(), b"[1,2]", b""] {
            assert_eq!(pack(small), small);
            assert_eq!(unpack(small.to_vec(), 10).unwrap(), small);
        }
    }
}
