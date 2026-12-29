use aes_gcm::{
    aead::{Aead, KeyInit, OsRng},
    Aes256Gcm, Nonce,
};
use argon2::Argon2;
use rand::RngCore;
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::SecurityError;

const MAGIC_HEADER: &[u8; 4] = b"RLV1";
const NONCE_LEN: usize = 12;
const KEYRING_SERVICE: &str = "dev.runlens.vault";

#[derive(Zeroize, ZeroizeOnDrop)]
pub struct VaultKey([u8; 32]);

impl VaultKey {
    /// Derives a 256-bit key from a user passphrase and 16-byte salt using Argon2id.
    pub fn derive_from_passphrase(
        passphrase: &str,
        salt: &[u8; 16],
    ) -> Result<Self, SecurityError> {
        let mut key = [0u8; 32];
        Argon2::default()
            .hash_password_into(passphrase.as_bytes(), salt, &mut key)
            .map_err(|e| SecurityError::KeyDerivation(e.to_string()))?;
        Ok(Self(key))
    }

    pub fn from_raw(bytes: [u8; 32]) -> Self {
        Self(bytes)
    }

    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

/// Stores a workspace's 256-bit VaultKey inside the OS Keychain
/// (Windows Credential Manager, macOS Keychain, or Linux Secret Service).
pub fn store_key_in_os_keychain(workspace_id: &str, key: &VaultKey) -> Result<(), SecurityError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, workspace_id)
        .map_err(|e| SecurityError::Encryption(format!("keychain entry error: {e}")))?;
    let mut encoded = hex::encode(key.as_bytes());
    let res = entry
        .set_password(&encoded)
        .map_err(|e| SecurityError::Encryption(format!("keychain write error: {e}")));
    encoded.zeroize();
    res
}

/// Loads a workspace's VaultKey from the OS Keychain if present.
pub fn load_key_from_os_keychain(workspace_id: &str) -> Result<Option<VaultKey>, SecurityError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, workspace_id)
        .map_err(|e| SecurityError::KeyDerivation(format!("keychain entry error: {e}")))?;
    match entry.get_password() {
        Ok(mut secret) => {
            let bytes = hex::decode(secret.trim()).map_err(|_| SecurityError::Decryption);
            secret.zeroize();
            let raw_vec = bytes?;
            if raw_vec.len() != 32 {
                return Err(SecurityError::Decryption);
            }
            let mut arr = [0u8; 32];
            arr.copy_from_slice(&raw_vec);
            Ok(Some(VaultKey::from_raw(arr)))
        }
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(SecurityError::KeyDerivation(format!(
            "keychain read error: {e}"
        ))),
    }
}

/// Removes a workspace's VaultKey from the OS Keychain.
pub fn delete_key_from_os_keychain(workspace_id: &str) -> Result<(), SecurityError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, workspace_id)
        .map_err(|e| SecurityError::KeyDerivation(format!("keychain entry error: {e}")))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(SecurityError::KeyDerivation(format!(
            "keychain delete error: {e}"
        ))),
    }
}

/// Encrypts a payload using AES-256-GCM with a random 96-bit nonce.
/// Wire format: [RLV1 (4B)][Nonce (12B)][Ciphertext + 16B Tag]
pub fn encrypt_blob(key: &VaultKey, plaintext: &[u8]) -> Result<Vec<u8>, SecurityError> {
    let cipher =
        Aes256Gcm::new_from_slice(&key.0).map_err(|e| SecurityError::Encryption(e.to_string()))?;

    let mut nonce_bytes = [0u8; NONCE_LEN];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext)
        .map_err(|e| SecurityError::Encryption(e.to_string()))?;

    let mut out = Vec::with_capacity(MAGIC_HEADER.len() + NONCE_LEN + ciphertext.len());
    out.extend_from_slice(MAGIC_HEADER);
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

/// Decrypts an RLV1-formatted AES-256-GCM payload.
pub fn decrypt_blob(key: &VaultKey, data: &[u8]) -> Result<Vec<u8>, SecurityError> {
    if data.len() < MAGIC_HEADER.len() + NONCE_LEN + 16 {
        return Err(SecurityError::Decryption);
    }
    if &data[..4] != MAGIC_HEADER {
        return Err(SecurityError::Decryption);
    }

    let cipher = Aes256Gcm::new_from_slice(&key.0).map_err(|_| SecurityError::Decryption)?;
    let nonce = Nonce::from_slice(&data[4..4 + NONCE_LEN]);
    let ciphertext = &data[4 + NONCE_LEN..];

    cipher
        .decrypt(nonce, ciphertext)
        .map_err(|_| SecurityError::Decryption)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_encrypt_decrypt() {
        let salt = [7u8; 16];
        let key = VaultKey::derive_from_passphrase("correct-horse-battery-staple", &salt).unwrap();
        let secret_data = b"model_weights_and_metrics_payload";
        let enc = encrypt_blob(&key, secret_data).unwrap();
        assert_ne!(&enc[16..], secret_data);
        let dec = decrypt_blob(&key, &enc).unwrap();
        assert_eq!(dec, secret_data);
    }

    #[test]
    fn tampered_ciphertext_fails() {
        let key = VaultKey::from_raw([9u8; 32]);
        let mut enc = encrypt_blob(&key, b"sensitive").unwrap();
        let last = enc.len() - 1;
        enc[last] ^= 0xFF;
        assert!(decrypt_blob(&key, &enc).is_err());
    }
}
