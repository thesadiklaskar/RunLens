use rand::RngCore;
use serde::{Deserialize, Serialize};
use std::path::Path;

use runlens_security::vault::{
    decrypt_blob, delete_key_from_os_keychain, encrypt_blob, load_key_from_os_keychain,
    store_key_in_os_keychain, VaultKey,
};

use crate::{CoreError, RUNLENS_DIR};

const VAULT_FILE: &str = "vault.json";
const CANARY_PLAINTEXT: &[u8] = b"RUNLENS_VAULT_CANARY_V1";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultConfig {
    pub workspace_id: String,
    pub enabled: bool,
    pub cipher: String,
    pub kdf: String,
    pub salt_hex: String,
    pub canary_hex: String,
    pub keychain_backed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultStatus {
    pub enabled: bool,
    pub cipher: String,
    pub kdf: String,
    pub keychain_backed: bool,
    pub unlocked: bool,
}

fn workspace_id_for(root: &Path) -> String {
    let canonical = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    blake3::hash(canonical.to_string_lossy().as_bytes())
        .to_hex()
        .to_string()[..16]
        .to_string()
}

pub fn enable_vault(workspace_root: &Path, passphrase: &str) -> Result<VaultStatus, CoreError> {
    let rl_dir = workspace_root.join(RUNLENS_DIR);
    let ws_id = workspace_id_for(workspace_root);

    let mut salt = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut salt);

    let key = VaultKey::derive_from_passphrase(passphrase, &salt)?;
    let canary = encrypt_blob(&key, CANARY_PLAINTEXT)?;

    let keychain_backed = store_key_in_os_keychain(&ws_id, &key).is_ok();

    let cfg = VaultConfig {
        workspace_id: ws_id,
        enabled: true,
        cipher: "AES-256-GCM".to_string(),
        kdf: "Argon2id".to_string(),
        salt_hex: hex::encode(salt),
        canary_hex: hex::encode(canary),
        keychain_backed,
    };

    std::fs::write(rl_dir.join(VAULT_FILE), serde_json::to_string_pretty(&cfg)?)?;

    Ok(VaultStatus {
        enabled: true,
        cipher: cfg.cipher,
        kdf: cfg.kdf,
        keychain_backed,
        unlocked: keychain_backed,
    })
}

pub fn disable_vault(workspace_root: &Path) -> Result<VaultStatus, CoreError> {
    let vault_path = workspace_root.join(RUNLENS_DIR).join(VAULT_FILE);
    if vault_path.exists() {
        if let Ok(raw) = std::fs::read_to_string(&vault_path) {
            if let Ok(cfg) = serde_json::from_str::<VaultConfig>(&raw) {
                let _ = delete_key_from_os_keychain(&cfg.workspace_id);
            }
        }
        std::fs::remove_file(&vault_path)?;
    }

    Ok(VaultStatus {
        enabled: false,
        cipher: "None (Zstd CAS)".to_string(),
        kdf: "None".to_string(),
        keychain_backed: false,
        unlocked: true,
    })
}

pub fn get_vault_status(workspace_root: &Path) -> VaultStatus {
    let vault_path = workspace_root.join(RUNLENS_DIR).join(VAULT_FILE);
    let Ok(raw) = std::fs::read_to_string(&vault_path) else {
        return VaultStatus {
            enabled: false,
            cipher: "None (Zstd CAS)".to_string(),
            kdf: "None".to_string(),
            keychain_backed: false,
            unlocked: true,
        };
    };

    let Ok(cfg) = serde_json::from_str::<VaultConfig>(&raw) else {
        return VaultStatus {
            enabled: false,
            cipher: "Unknown".to_string(),
            kdf: "Unknown".to_string(),
            keychain_backed: false,
            unlocked: false,
        };
    };

    let unlocked = load_active_vault_key(workspace_root, None)
        .map(|opt| opt.is_some())
        .unwrap_or(false);

    VaultStatus {
        enabled: cfg.enabled,
        cipher: cfg.cipher,
        kdf: cfg.kdf,
        keychain_backed: cfg.keychain_backed,
        unlocked,
    }
}

/// Loads the active `VaultKey` if Vault mode is enabled, using `passphrase`
/// or automatically unlocking via OS Keychain.
pub fn load_active_vault_key(
    workspace_root: &Path,
    passphrase: Option<&str>,
) -> Result<Option<VaultKey>, CoreError> {
    let vault_path = workspace_root.join(RUNLENS_DIR).join(VAULT_FILE);
    if !vault_path.exists() {
        return Ok(None);
    }

    let raw = std::fs::read_to_string(&vault_path)?;
    let cfg: VaultConfig = serde_json::from_str(&raw)?;
    if !cfg.enabled {
        return Ok(None);
    }

    let canary = hex::decode(&cfg.canary_hex)
        .map_err(|_| CoreError::InvalidState("corrupted vault canary".to_string()))?;

    let key = if let Some(pass) = passphrase {
        let salt_vec = hex::decode(&cfg.salt_hex)
            .map_err(|_| CoreError::InvalidState("corrupted vault salt".to_string()))?;
        if salt_vec.len() != 16 {
            return Err(CoreError::InvalidState("invalid salt length".to_string()));
        }
        let mut salt = [0u8; 16];
        salt.copy_from_slice(&salt_vec);
        let k = VaultKey::derive_from_passphrase(pass, &salt)?;
        let _ = store_key_in_os_keychain(&cfg.workspace_id, &k);
        k
    } else if let Ok(Some(k)) = load_key_from_os_keychain(&cfg.workspace_id) {
        k
    } else {
        return Err(CoreError::InvalidState(
            "vault is locked (run `runlens vault unlock --passphrase ...`)".to_string(),
        ));
    };

    let dec = decrypt_blob(&key, &canary)?;
    if dec.as_slice() != CANARY_PLAINTEXT {
        return Err(CoreError::InvalidState("invalid vault key".to_string()));
    }

    Ok(Some(key))
}
