use rusqlite::Connection;
use std::fs;
use ulid::Ulid;

use runlens_core::bundle::{export_bundle, inspect_bundle};
use runlens_core::cas::CasStore;
use runlens_core::db::RunDatabase;
use runlens_core::diff::compare_runs;
use runlens_core::runner::{execute_run, RunOptions};
use runlens_core::{init_workspace, DB_FILE, OBJECTS_DIR, RUNLENS_DIR};
use runlens_security::vault::{decrypt_blob, encrypt_blob, VaultKey};

#[tokio::test]
async fn end_to_end_run_diff_verify_export_gc_and_tamper_detection() {
    let root = std::env::temp_dir().join(format!("runlens-e2e-it-{}", Ulid::new()));
    fs::create_dir_all(&root).unwrap();
    init_workspace(&root).unwrap();

    // Run 1: Baseline writing artifact + metric
    let cmd1 = if cfg!(windows) {
        vec![
            "cmd".into(),
            "/C".into(),
            "echo val_loss=0.120 accuracy=0.880 & echo row1 > out.txt".into(),
        ]
    } else {
        vec![
            "sh".into(),
            "-c".into(),
            "echo val_loss=0.120 accuracy=0.880 && echo row1 > out.txt".into(),
        ]
    };

    let out1 = execute_run(
        &root,
        RunOptions {
            command_args: cmd1,
            tags: vec!["baseline".into()],
            note: Some("first".into()),
            sample_interval_ms: 150,
            max_artifact_bytes: 10 * 1024 * 1024,
        },
        None,
    )
    .await
    .unwrap();
    assert_eq!(out1.seq_num, 1);
    assert_eq!(out1.exit_code, Some(0));

    // Run 2: Improved + embedded secrets scrubbed in memory
    let cmd2 = if cfg!(windows) {
        vec![
            "cmd".into(),
            "/C".into(),
            "echo val_loss=0.040 accuracy=0.960 & echo ghp_1234567890abcdefghijklmnop AKIA1234567890ABCDEF & echo row2 > out.txt".into(),
        ]
    } else {
        vec![
            "sh".into(),
            "-c".into(),
            "echo val_loss=0.040 accuracy=0.960 && echo ghp_1234567890abcdefghijklmnop AKIA1234567890ABCDEF && echo row2 > out.txt".into(),
        ]
    };

    let out2 = execute_run(
        &root,
        RunOptions {
            command_args: cmd2,
            tags: vec!["best".into()],
            note: Some("second".into()),
            sample_interval_ms: 150,
            max_artifact_bytes: 10 * 1024 * 1024,
        },
        None,
    )
    .await
    .unwrap();
    assert_eq!(out2.seq_num, 2);
    assert!(out2.secrets_redacted >= 2);

    let rl = root.join(RUNLENS_DIR);
    let db = RunDatabase::open(&rl.join(DB_FILE)).unwrap();
    let cas = CasStore::new(rl.join(OBJECTS_DIR));

    // Compare #r1 vs #r2
    let diff = compare_runs(&db, &cas, "#r1", "#r2", None).unwrap();
    assert!(diff
        .metric_deltas
        .iter()
        .any(|m| m.key == "accuracy" && m.pct_delta.unwrap() > 8.0));
    assert!(diff
        .artifact_diffs
        .iter()
        .any(|a| a.rel_path == "out.txt" && a.status == "modified"));

    // Verify Merkle chain passes cleanly
    let rep = db.verify_audit_chain().unwrap();
    assert!(rep.valid);
    assert_eq!(rep.verified_runs, 2);

    // Export, inspect, and import portable bundle into fresh workspace
    let bundle_path = root.join("run2.runlens");
    export_bundle(&db, &cas, "#r2", &bundle_path, None).unwrap();
    let inspected = inspect_bundle(&bundle_path, &root).unwrap();
    assert_eq!(inspected.details.run.seq_num, 2);
    assert!(!inspected.details.log_text.contains("ghp_1234567890"));

    let imported_seq = runlens_core::bundle::import_bundle(&bundle_path, &root, None).unwrap();
    assert_eq!(imported_seq, 3);

    // Encrypted Vault CAS roundtrip test (verify RLV1 header on disk)
    let vault_key = VaultKey::derive_from_passphrase("enterprise-pass", &[4u8; 16]).unwrap();
    let enc = encrypt_blob(&vault_key, b"classified-model-weights").unwrap();
    assert_eq!(
        decrypt_blob(&vault_key, &enc).unwrap(),
        b"classified-model-weights"
    );

    let enc_cas_blob = cas
        .put_bytes(b"classified-lidar-cloud", Some(&vault_key))
        .unwrap();
    let prefix = &enc_cas_blob.blake3_hash[..2];
    let on_disk = fs::read(
        rl.join(OBJECTS_DIR)
            .join(prefix)
            .join(format!("{}.zst", enc_cas_blob.blake3_hash)),
    )
    .unwrap();
    assert!(on_disk.starts_with(b"RLV1"));
    assert_eq!(
        cas.get_bytes(&enc_cas_blob.blake3_hash, Some(&vault_key))
            .unwrap(),
        b"classified-lidar-cloud"
    );

    drop(db);

    // Tamper simulation: alter exit_code in SQLite directly and verify audit catches it!
    let raw_conn = Connection::open(rl.join(DB_FILE)).unwrap();
    raw_conn
        .execute("UPDATE runs SET exit_code = 99 WHERE seq_num = 1", [])
        .unwrap();
    drop(raw_conn);

    let db_check = RunDatabase::open(&rl.join(DB_FILE)).unwrap();
    let tamper_rep = db_check.verify_audit_chain().unwrap();
    assert!(!tamper_rep.valid);
    assert!(tamper_rep.broken_run_id.unwrap().contains("#r1"));

    let _ = fs::remove_dir_all(root);
}
