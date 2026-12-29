use std::fs;
use std::path::{Path, PathBuf};
use ulid::Ulid;

use runlens_security::vault::{decrypt_blob, encrypt_blob, VaultKey};

use crate::CoreError;

#[derive(Debug, Clone)]
pub struct StoredBlob {
    pub blake3_hash: String,
    pub raw_size: u64,
    pub compressed_size: u64,
}

/// Content-Addressable Store (CAS) using BLAKE3 hashing and Zstd compression.
/// Guarantees deduplication and atomic crash-safe writes.
pub struct CasStore {
    objects_dir: PathBuf,
    zstd_level: i32,
}

impl CasStore {
    pub fn new(objects_dir: PathBuf) -> Self {
        Self {
            objects_dir,
            zstd_level: 3,
        }
    }

    fn object_path(&self, hash: &str) -> PathBuf {
        let prefix = &hash[..2.min(hash.len())];
        self.objects_dir.join(prefix).join(format!("{hash}.zst"))
    }

    /// Stores raw bytes into CAS (with optional AES-256-GCM vault encryption).
    pub fn put_bytes(
        &self,
        data: &[u8],
        vault_key: Option<&VaultKey>,
    ) -> Result<StoredBlob, CoreError> {
        let hash = blake3::hash(data).to_hex().to_string();
        let raw_size = data.len() as u64;
        let dest = self.object_path(&hash);

        if dest.exists() {
            let compressed_size = fs::metadata(&dest)?.len();
            return Ok(StoredBlob {
                blake3_hash: hash,
                raw_size,
                compressed_size,
            });
        }

        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)?;
        }

        let compressed = zstd::encode_all(data, self.zstd_level)?;
        let payload = match vault_key {
            Some(key) => encrypt_blob(key, &compressed)?,
            None => compressed,
        };
        let compressed_size = payload.len() as u64;

        // Atomic write: temp file in same directory -> rename
        let tmp_path = dest.with_extension(format!("tmp.{}", Ulid::new()));
        fs::write(&tmp_path, &payload)?;
        fs::rename(&tmp_path, &dest)?;

        Ok(StoredBlob {
            blake3_hash: hash,
            raw_size,
            compressed_size,
        })
    }

    pub fn put_file(
        &self,
        path: &Path,
        vault_key: Option<&VaultKey>,
    ) -> Result<StoredBlob, CoreError> {
        let bytes = fs::read(path)?;
        self.put_bytes(&bytes, vault_key)
    }

    pub fn get_bytes(
        &self,
        hash: &str,
        vault_key: Option<&VaultKey>,
    ) -> Result<Vec<u8>, CoreError> {
        let path = self.object_path(hash);
        let disk_bytes = fs::read(&path)?;
        let compressed = if disk_bytes.starts_with(b"RLV1") {
            let key = vault_key.ok_or_else(|| {
                CoreError::InvalidState("object is encrypted; vault key required".to_string())
            })?;
            decrypt_blob(key, &disk_bytes)?
        } else {
            disk_bytes
        };
        let raw = zstd::decode_all(compressed.as_slice())?;
        Ok(raw)
    }

    pub fn get_text(&self, hash: &str, vault_key: Option<&VaultKey>) -> Result<String, CoreError> {
        let bytes = self.get_bytes(hash, vault_key)?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    pub fn exists(&self, hash: &str) -> bool {
        self.object_path(hash).exists()
    }

    pub fn list_all_hashes(&self) -> Result<Vec<(String, u64)>, CoreError> {
        let mut out = Vec::new();
        if !self.objects_dir.exists() {
            return Ok(out);
        }
        for shard in fs::read_dir(&self.objects_dir)? {
            let shard = shard?;
            if !shard.file_type()?.is_dir() {
                continue;
            }
            for entry in fs::read_dir(shard.path())? {
                let entry = entry?;
                let path = entry.path();
                if path.extension().and_then(|s| s.to_str()) == Some("zst") {
                    if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                        out.push((stem.to_string(), entry.metadata()?.len()));
                    }
                }
            }
        }
        Ok(out)
    }

    pub fn delete_object(&self, hash: &str) -> Result<u64, CoreError> {
        let path = self.object_path(hash);
        if path.exists() {
            let len = fs::metadata(&path)?.len();
            fs::remove_file(path)?;
            return Ok(len);
        }
        Ok(0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cas_deduplicates_and_roundtrips() {
        let tmp = std::env::temp_dir().join(format!("runlens-cas-test-{}", Ulid::new()));
        let cas = CasStore::new(tmp.clone());

        let b1 = cas.put_bytes(b"hello world hello world", None).unwrap();
        let b2 = cas.put_bytes(b"hello world hello world", None).unwrap();
        assert_eq!(b1.blake3_hash, b2.blake3_hash);
        assert_eq!(
            cas.get_text(&b1.blake3_hash, None).unwrap(),
            "hello world hello world"
        );

        let _ = fs::remove_dir_all(tmp);
    }
}
