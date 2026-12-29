use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::Serialize;
use std::path::PathBuf;

use runlens_core::cas::CasStore;
use runlens_core::db::RunDatabase;
use runlens_core::diff::{compare_runs, get_run_details};
use runlens_core::models::{
    RedactionLogEntry, RunDetails, RunDiff, RunRecord, StorageStats, VerifyReport,
};
use runlens_core::vault_mgr::{
    disable_vault, enable_vault, get_vault_status, load_active_vault_key, VaultStatus,
};
use runlens_core::{find_workspace_root, DB_FILE, OBJECTS_DIR, RUNLENS_DIR};

#[derive(Serialize)]
struct ArtifactPreview {
    mime: String,
    data_url: Option<String>,
    text_preview: Option<String>,
}

fn resolve_root_and_store(workspace_path: Option<String>) -> Result<(PathBuf, PathBuf), String> {
    let start = match workspace_path {
        Some(p) if !p.trim().is_empty() => PathBuf::from(p),
        _ => std::env::current_dir().map_err(|e| e.to_string())?,
    };
    let root = find_workspace_root(&start).map_err(|e| e.to_string())?;
    let rl = root.join(RUNLENS_DIR);
    Ok((root, rl))
}

#[tauri::command]
fn list_runs(
    workspace_path: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<RunRecord>, String> {
    let (_, rl) = resolve_root_and_store(workspace_path)?;
    let db = RunDatabase::open(&rl.join(DB_FILE)).map_err(|e| e.to_string())?;
    db.list_runs(limit.unwrap_or(200))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_run_detail(workspace_path: Option<String>, run_ref: String) -> Result<RunDetails, String> {
    let (root, rl) = resolve_root_and_store(workspace_path)?;
    let db = RunDatabase::open(&rl.join(DB_FILE)).map_err(|e| e.to_string())?;
    let cas = CasStore::new(rl.join(OBJECTS_DIR));
    let vkey = load_active_vault_key(&root, None).map_err(|e| e.to_string())?;
    get_run_details(&db, &cas, &run_ref, vkey.as_ref()).map_err(|e| e.to_string())
}

#[tauri::command]
fn diff_runs(
    workspace_path: Option<String>,
    run_a: String,
    run_b: String,
) -> Result<RunDiff, String> {
    let (root, rl) = resolve_root_and_store(workspace_path)?;
    let db = RunDatabase::open(&rl.join(DB_FILE)).map_err(|e| e.to_string())?;
    let cas = CasStore::new(rl.join(OBJECTS_DIR));
    let vkey = load_active_vault_key(&root, None).map_err(|e| e.to_string())?;
    compare_runs(&db, &cas, &run_a, &run_b, vkey.as_ref()).map_err(|e| e.to_string())
}

#[tauri::command]
fn verify_audit(workspace_path: Option<String>) -> Result<VerifyReport, String> {
    let (_, rl) = resolve_root_and_store(workspace_path)?;
    let db = RunDatabase::open(&rl.join(DB_FILE)).map_err(|e| e.to_string())?;
    db.verify_audit_chain().map_err(|e| e.to_string())
}

#[tauri::command]
fn list_redactions(workspace_path: Option<String>) -> Result<Vec<RedactionLogEntry>, String> {
    let (_, rl) = resolve_root_and_store(workspace_path)?;
    let db = RunDatabase::open(&rl.join(DB_FILE)).map_err(|e| e.to_string())?;
    db.list_redactions(100).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_storage_stats(workspace_path: Option<String>) -> Result<StorageStats, String> {
    let (_, rl) = resolve_root_and_store(workspace_path)?;
    let db_path = rl.join(DB_FILE);
    let db = RunDatabase::open(&db_path).map_err(|e| e.to_string())?;
    let cas = CasStore::new(rl.join(OBJECTS_DIR));
    db.get_storage_stats(&cas, &db_path)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_artifact_preview(
    workspace_path: Option<String>,
    blake3_hash: String,
    rel_path: String,
) -> Result<ArtifactPreview, String> {
    let (root, rl) = resolve_root_and_store(workspace_path)?;
    let cas = CasStore::new(rl.join(OBJECTS_DIR));
    let vkey = load_active_vault_key(&root, None).map_err(|e| e.to_string())?;
    let bytes = cas
        .get_bytes(&blake3_hash, vkey.as_ref())
        .map_err(|e| e.to_string())?;
    let lower = rel_path.to_ascii_lowercase();

    if lower.ends_with(".png") {
        let b64 = BASE64.encode(bytes);
        return Ok(ArtifactPreview {
            mime: "image/png".into(),
            data_url: Some(format!("data:image/png;base64,{b64}")),
            text_preview: None,
        });
    }
    if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        let b64 = BASE64.encode(bytes);
        return Ok(ArtifactPreview {
            mime: "image/jpeg".into(),
            data_url: Some(format!("data:image/jpeg;base64,{b64}")),
            text_preview: None,
        });
    }
    if lower.ends_with(".svg") {
        let b64 = BASE64.encode(bytes);
        return Ok(ArtifactPreview {
            mime: "image/svg+xml".into(),
            data_url: Some(format!("data:image/svg+xml;base64,{b64}")),
            text_preview: None,
        });
    }

    if lower.ends_with(".csv")
        || lower.ends_with(".json")
        || lower.ends_with(".txt")
        || lower.ends_with(".log")
        || lower.ends_with(".md")
        || lower.ends_with(".yaml")
        || lower.ends_with(".yml")
        || lower.ends_with(".tsv")
    {
        let max_len = bytes.len().min(128 * 1024);
        let text = String::from_utf8_lossy(&bytes[..max_len]).into_owned();
        return Ok(ArtifactPreview {
            mime: "text/plain".into(),
            data_url: None,
            text_preview: Some(text),
        });
    }

    Ok(ArtifactPreview {
        mime: "application/octet-stream".into(),
        data_url: None,
        text_preview: None,
    })
}

#[tauri::command]
fn get_artifact_base64(
    workspace_path: Option<String>,
    blake3_hash: String,
) -> Result<String, String> {
    let (root, rl) = resolve_root_and_store(workspace_path)?;
    let cas = CasStore::new(rl.join(OBJECTS_DIR));
    let vkey = load_active_vault_key(&root, None).map_err(|e| e.to_string())?;
    let bytes = cas
        .get_bytes(&blake3_hash, vkey.as_ref())
        .map_err(|e| e.to_string())?;
    Ok(BASE64.encode(bytes))
}

#[tauri::command]
fn add_run_tag(workspace_path: Option<String>, run_ref: String, tag: String) -> Result<(), String> {
    let (_, rl) = resolve_root_and_store(workspace_path)?;
    let mut db = RunDatabase::open(&rl.join(DB_FILE)).map_err(|e| e.to_string())?;
    db.add_tag(&run_ref, &tag).map_err(|e| e.to_string())
}

#[tauri::command]
fn export_run_bundle(workspace_path: Option<String>, run_ref: String) -> Result<String, String> {
    let (root, rl) = resolve_root_and_store(workspace_path)?;
    let db = RunDatabase::open(&rl.join(DB_FILE)).map_err(|e| e.to_string())?;
    let cas = CasStore::new(rl.join(OBJECTS_DIR));
    let vkey = load_active_vault_key(&root, None).map_err(|e| e.to_string())?;
    let out = root.join(format!("{}.runlens", run_ref.replace('#', "")));
    runlens_core::bundle::export_bundle(&db, &cas, &run_ref, &out, vkey.as_ref())
        .map_err(|e| e.to_string())?;
    Ok(out.to_string_lossy().into_owned())
}

#[tauri::command]
fn fetch_vault_status(workspace_path: Option<String>) -> Result<VaultStatus, String> {
    let (root, _) = resolve_root_and_store(workspace_path)?;
    Ok(get_vault_status(&root))
}

#[tauri::command]
fn toggle_vault(
    workspace_path: Option<String>,
    enable: bool,
    passphrase: Option<String>,
) -> Result<VaultStatus, String> {
    let (root, _) = resolve_root_and_store(workspace_path)?;
    if enable {
        let pass = passphrase.unwrap_or_else(|| "runlens-enterprise-vault".to_string());
        enable_vault(&root, &pass).map_err(|e| e.to_string())
    } else {
        disable_vault(&root).map_err(|e| e.to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            list_runs,
            get_run_detail,
            diff_runs,
            verify_audit,
            list_redactions,
            get_storage_stats,
            get_artifact_preview,
            get_artifact_base64,
            add_run_tag,
            export_run_bundle,
            fetch_vault_status,
            toggle_vault
        ])
        .run(tauri::generate_context!())
        .expect("error while running RunLens Desktop");
}
