pub mod audit;
pub mod path_guard;
pub mod redactor;
pub mod vault;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum SecurityError {
    #[error("path traversal or unsafe path rejected: {0}")]
    UnsafePath(String),

    #[error("encryption error: {0}")]
    Encryption(String),

    #[error("decryption failed (invalid key or tampered ciphertext)")]
    Decryption,

    #[error("key derivation error: {0}")]
    KeyDerivation(String),

    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}
