use similar::{ChangeTag, TextDiff};
use std::collections::{BTreeMap, BTreeSet};

use runlens_security::vault::VaultKey;

use crate::cas::CasStore;
use crate::db::RunDatabase;
use crate::models::{ArtifactDiff, DiffLine, MetricDelta, ParamDelta, RunDetails, RunDiff};
use crate::CoreError;

pub fn get_run_details(
    db: &RunDatabase,
    cas: &CasStore,
    run_ref: &str,
    vault_key: Option<&VaultKey>,
) -> Result<RunDetails, CoreError> {
    let run = db.resolve_run(run_ref)?;
    let params = db.get_params(&run.id)?;
    let artifacts = db.get_artifacts(&run.id)?;
    let telemetry = db.get_telemetry(&run.id)?;
    let redaction_count = db.get_redaction_count_for_run(&run.id)?;

    let log_text = match &run.log_hash {
        Some(h) if cas.exists(h) => cas.get_text(h, vault_key).unwrap_or_default(),
        _ => String::new(),
    };

    let code_diff = match &run.code_diff_hash {
        Some(h) if cas.exists(h) => cas.get_text(h, vault_key).unwrap_or_default(),
        _ => String::new(),
    };

    let env_vars: BTreeMap<String, String> = match &run.env_hash {
        Some(h) if cas.exists(h) => {
            let txt = cas.get_text(h, vault_key).unwrap_or_default();
            serde_json::from_str(&txt).unwrap_or_default()
        }
        _ => BTreeMap::new(),
    };

    Ok(RunDetails {
        run,
        params,
        artifacts,
        telemetry,
        log_text,
        code_diff,
        env_vars,
        redaction_count,
    })
}

/// Computes a full side-by-side comparison between Run A and Run B.
pub fn compare_runs(
    db: &RunDatabase,
    cas: &CasStore,
    run_a_ref: &str,
    run_b_ref: &str,
    vault_key: Option<&VaultKey>,
) -> Result<RunDiff, CoreError> {
    let a = get_run_details(db, cas, run_a_ref, vault_key)?;
    let b = get_run_details(db, cas, run_b_ref, vault_key)?;

    // 1. Param deltas
    let map_a: BTreeMap<String, (String, String)> = a
        .params
        .iter()
        .map(|p| (p.key.clone(), (p.value.clone(), p.source.clone())))
        .collect();
    let map_b: BTreeMap<String, (String, String)> = b
        .params
        .iter()
        .map(|p| (p.key.clone(), (p.value.clone(), p.source.clone())))
        .collect();

    let mut all_param_keys: BTreeSet<String> = map_a.keys().cloned().collect();
    all_param_keys.extend(map_b.keys().cloned());

    let mut param_deltas = Vec::new();
    for k in all_param_keys {
        match (map_a.get(&k), map_b.get(&k)) {
            (None, Some((vb, src))) => param_deltas.push(ParamDelta {
                key: k,
                source: src.clone(),
                status: "added".into(),
                value_a: None,
                value_b: Some(vb.clone()),
            }),
            (Some((va, src)), None) => param_deltas.push(ParamDelta {
                key: k,
                source: src.clone(),
                status: "removed".into(),
                value_a: Some(va.clone()),
                value_b: None,
            }),
            (Some((va, src)), Some((vb, _))) if va != vb => param_deltas.push(ParamDelta {
                key: k,
                source: src.clone(),
                status: "modified".into(),
                value_a: Some(va.clone()),
                value_b: Some(vb.clone()),
            }),
            _ => {}
        }
    }

    // 2. Env deltas (only changed keys)
    let mut all_env_keys: BTreeSet<String> = a.env_vars.keys().cloned().collect();
    all_env_keys.extend(b.env_vars.keys().cloned());
    let mut env_deltas = Vec::new();
    for k in all_env_keys {
        match (a.env_vars.get(&k), b.env_vars.get(&k)) {
            (None, Some(vb)) => env_deltas.push(ParamDelta {
                key: k,
                source: "env".into(),
                status: "added".into(),
                value_a: None,
                value_b: Some(vb.clone()),
            }),
            (Some(va), None) => env_deltas.push(ParamDelta {
                key: k,
                source: "env".into(),
                status: "removed".into(),
                value_a: Some(va.clone()),
                value_b: None,
            }),
            (Some(va), Some(vb)) if va != vb => env_deltas.push(ParamDelta {
                key: k,
                source: "env".into(),
                status: "modified".into(),
                value_a: Some(va.clone()),
                value_b: Some(vb.clone()),
            }),
            _ => {}
        }
    }

    // 3. Metric deltas
    let met_a: BTreeMap<String, Option<f64>> = a
        .run
        .metrics
        .iter()
        .map(|m| (m.key.clone(), m.value_num))
        .collect();
    let met_b: BTreeMap<String, Option<f64>> = b
        .run
        .metrics
        .iter()
        .map(|m| (m.key.clone(), m.value_num))
        .collect();
    let mut all_met_keys: BTreeSet<String> = met_a.keys().cloned().collect();
    all_met_keys.extend(met_b.keys().cloned());

    let mut metric_deltas = Vec::new();
    for k in all_met_keys {
        let va = met_a.get(&k).copied().flatten();
        let vb = met_b.get(&k).copied().flatten();
        let abs_delta = match (va, vb) {
            (Some(x), Some(y)) => Some(y - x),
            _ => None,
        };
        let pct_delta = match (va, vb) {
            (Some(x), Some(y)) if x.abs() > f64::EPSILON => Some(((y - x) / x.abs()) * 100.0),
            _ => None,
        };
        metric_deltas.push(MetricDelta {
            key: k,
            value_a: va,
            value_b: vb,
            abs_delta,
            pct_delta,
        });
    }

    // 4. Artifact diffs
    let art_a: BTreeMap<String, &crate::models::ArtifactEntry> = a
        .artifacts
        .iter()
        .map(|x| (x.rel_path.clone(), x))
        .collect();
    let art_b: BTreeMap<String, &crate::models::ArtifactEntry> = b
        .artifacts
        .iter()
        .map(|x| (x.rel_path.clone(), x))
        .collect();
    let mut all_art_paths: BTreeSet<String> = art_a.keys().cloned().collect();
    all_art_paths.extend(art_b.keys().cloned());

    let mut artifact_diffs = Vec::new();
    for path in all_art_paths {
        match (art_a.get(&path), art_b.get(&path)) {
            (None, Some(eb)) => artifact_diffs.push(ArtifactDiff {
                rel_path: path,
                media_type: eb.media_type.clone(),
                status: "added".into(),
                hash_a: None,
                hash_b: Some(eb.blake3_hash.clone()),
                size_a: None,
                size_b: Some(eb.raw_size),
                text_diff: None,
            }),
            (Some(ea), None) => artifact_diffs.push(ArtifactDiff {
                rel_path: path,
                media_type: ea.media_type.clone(),
                status: "removed".into(),
                hash_a: Some(ea.blake3_hash.clone()),
                hash_b: None,
                size_a: Some(ea.raw_size),
                size_b: None,
                text_diff: None,
            }),
            (Some(ea), Some(eb)) => {
                let status = if ea.blake3_hash == eb.blake3_hash {
                    "unchanged"
                } else {
                    "modified"
                };
                let text_diff = if status == "modified"
                    && matches!(eb.media_type.as_str(), "text" | "table")
                    && ea.raw_size < 128 * 1024
                    && eb.raw_size < 128 * 1024
                {
                    if let (Ok(ta), Ok(tb)) = (
                        cas.get_text(&ea.blake3_hash, vault_key),
                        cas.get_text(&eb.blake3_hash, vault_key),
                    ) {
                        let td = TextDiff::from_lines(&ta, &tb);
                        Some(
                            td.iter_all_changes()
                                .take(200)
                                .map(|chg| DiffLine {
                                    tag: match chg.tag() {
                                        ChangeTag::Equal => "equal",
                                        ChangeTag::Insert => "insert",
                                        ChangeTag::Delete => "delete",
                                    }
                                    .to_string(),
                                    content: chg.value().to_string(),
                                })
                                .collect(),
                        )
                    } else {
                        None
                    }
                } else {
                    None
                };

                artifact_diffs.push(ArtifactDiff {
                    rel_path: path,
                    media_type: eb.media_type.clone(),
                    status: status.into(),
                    hash_a: Some(ea.blake3_hash.clone()),
                    hash_b: Some(eb.blake3_hash.clone()),
                    size_a: Some(ea.raw_size),
                    size_b: Some(eb.raw_size),
                    text_diff,
                });
            }
            (None, None) => {}
        }
    }

    // 5. Code diff across Git commits + uncommitted patches
    let mut code_diff_lines = Vec::new();
    let push_patch_lines = |patch: &str, out: &mut Vec<DiffLine>| {
        for raw in patch.lines() {
            let tag = if raw.starts_with('+') && !raw.starts_with("+++") {
                "insert"
            } else if raw.starts_with('-') && !raw.starts_with("---") {
                "delete"
            } else {
                "equal"
            };
            out.push(DiffLine {
                tag: tag.to_string(),
                content: raw.to_string(),
            });
        }
    };

    if let (Some(ca), Some(cb)) = (&a.run.git_commit, &b.run.git_commit) {
        if ca != cb {
            let commit_patch =
                crate::snapshot::diff_git_commits(std::path::Path::new(&b.run.working_dir), ca, cb);
            push_patch_lines(&commit_patch, &mut code_diff_lines);
        }
    }

    if !b.code_diff.is_empty() && a.code_diff != b.code_diff {
        if !code_diff_lines.is_empty() {
            code_diff_lines.push(DiffLine {
                tag: "equal".into(),
                content: "# --- Uncommitted Local Changes in Run B ---".into(),
            });
        }
        push_patch_lines(&b.code_diff, &mut code_diff_lines);
    } else if !a.code_diff.is_empty() && b.code_diff.is_empty() {
        let td = TextDiff::from_lines(&a.code_diff, &b.code_diff);
        for chg in td.iter_all_changes() {
            code_diff_lines.push(DiffLine {
                tag: match chg.tag() {
                    ChangeTag::Equal => "equal",
                    ChangeTag::Insert => "insert",
                    ChangeTag::Delete => "delete",
                }
                .to_string(),
                content: chg.value().to_string(),
            });
        }
    }

    Ok(RunDiff {
        run_a: a.run,
        run_b: b.run,
        param_deltas,
        env_deltas,
        metric_deltas,
        artifact_diffs,
        code_diff_lines,
    })
}
