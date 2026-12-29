use git2::{DiffOptions, Repository};
use ignore::WalkBuilder;
use std::collections::BTreeMap;
use std::path::Path;
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Default)]
pub struct GitSnapshot {
    pub commit: Option<String>,
    pub branch: Option<String>,
    pub dirty: bool,
    pub diff_text: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileFingerPrint {
    pub size: u64,
    pub modified_ns: u128,
}

pub fn capture_git_snapshot(workdir: &Path) -> GitSnapshot {
    let Ok(repo) = Repository::discover(workdir) else {
        return GitSnapshot::default();
    };

    let head = repo.head().ok();
    let commit = head
        .as_ref()
        .and_then(|h| h.peel_to_commit().ok())
        .map(|c| c.id().to_string());
    let branch = head
        .as_ref()
        .and_then(|h| h.shorthand().map(|s| s.to_string()));

    let mut diff_opts = DiffOptions::new();
    diff_opts.include_untracked(false);

    let mut diff_buf = Vec::new();
    if let Ok(diff) = repo.diff_index_to_workdir(None, Some(&mut diff_opts)) {
        let _ = diff.print(git2::DiffFormat::Patch, |_delta, _hunk, line| {
            let origin = line.origin();
            if matches!(origin, '+' | '-' | ' ') {
                diff_buf.push(origin as u8);
            }
            diff_buf.extend_from_slice(line.content());
            true
        });
    }

    let diff_text = String::from_utf8_lossy(&diff_buf).into_owned();
    let dirty = !diff_text.is_empty();

    GitSnapshot {
        commit,
        branch,
        dirty,
        diff_text,
    }
}

/// Computes a unified Git diff patch between two commits in the repository.
pub fn diff_git_commits(workdir: &Path, commit_a: &str, commit_b: &str) -> String {
    let Ok(repo) = Repository::discover(workdir) else {
        return String::new();
    };
    let Ok(oid_a) = git2::Oid::from_str(commit_a) else {
        return String::new();
    };
    let Ok(oid_b) = git2::Oid::from_str(commit_b) else {
        return String::new();
    };
    let (Ok(ca), Ok(cb)) = (repo.find_commit(oid_a), repo.find_commit(oid_b)) else {
        return String::new();
    };
    let (Ok(ta), Ok(tb)) = (ca.tree(), cb.tree()) else {
        return String::new();
    };
    let Ok(diff) = repo.diff_tree_to_tree(Some(&ta), Some(&tb), None) else {
        return String::new();
    };
    let mut buf = Vec::new();
    let _ = diff.print(git2::DiffFormat::Patch, |_delta, _hunk, line| {
        let origin = line.origin();
        if matches!(origin, '+' | '-' | ' ') {
            buf.push(origin as u8);
        }
        buf.extend_from_slice(line.content());
        true
    });
    String::from_utf8_lossy(&buf).into_owned()
}

/// Safely restores the workspace to a previous run's Git commit and applies its uncommitted patch.
pub fn checkout_run_state(
    workdir: &Path,
    git_commit: Option<&str>,
    code_diff: &str,
    force: bool,
) -> Result<String, crate::CoreError> {
    let repo = Repository::discover(workdir)
        .map_err(|e| crate::CoreError::InvalidState(format!("no git repository found: {e}")))?;

    if !force {
        let statuses = repo
            .statuses(None)
            .map_err(|e| crate::CoreError::InvalidState(e.to_string()))?;
        let dirty = statuses.iter().any(|s| {
            let st = s.status();
            !st.is_ignored()
                && (st.is_wt_modified()
                    || st.is_index_modified()
                    || st.is_wt_deleted()
                    || st.is_index_new())
        });
        if dirty {
            return Err(crate::CoreError::InvalidState(
                "working tree has uncommitted changes (commit/stash first, or pass --force)"
                    .to_string(),
            ));
        }
    }

    if let Some(hash) = git_commit {
        let oid = git2::Oid::from_str(hash)
            .map_err(|e| crate::CoreError::InvalidState(format!("invalid commit {hash}: {e}")))?;
        let obj = repo
            .find_object(oid, None)
            .map_err(|e| crate::CoreError::InvalidState(e.to_string()))?;
        let mut co_opts = git2::build::CheckoutBuilder::new();
        if force {
            co_opts.force();
        } else {
            co_opts.safe();
        }
        repo.checkout_tree(&obj, Some(&mut co_opts))
            .map_err(|e| crate::CoreError::InvalidState(format!("checkout failed: {e}")))?;
        repo.set_head_detached(oid)
            .map_err(|e| crate::CoreError::InvalidState(e.to_string()))?;
    }

    if !code_diff.trim().is_empty() {
        let patch = git2::Diff::from_buffer(code_diff.as_bytes())
            .map_err(|e| crate::CoreError::InvalidState(format!("invalid saved diff: {e}")))?;
        repo.apply(&patch, git2::ApplyLocation::WorkDir, None)
            .map_err(|e| crate::CoreError::InvalidState(format!("failed applying diff: {e}")))?;
    }

    Ok(format!(
        "Restored commit {}{}",
        git_commit.unwrap_or("working-dir"),
        if code_diff.trim().is_empty() {
            ""
        } else {
            " + uncommitted patch"
        }
    ))
}

pub fn snapshot_workspace_files(
    workdir: &Path,
    max_file_bytes: u64,
) -> BTreeMap<String, FileFingerPrint> {
    let mut map = BTreeMap::new();
    let mut builder = WalkBuilder::new(workdir);
    builder
        .hidden(true)
        .git_ignore(true)
        .add_custom_ignore_filename(".runlensignore");

    for entry in builder.build().flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let size = meta.len();
        if size > max_file_bytes {
            continue;
        }
        let modified_ns = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_nanos())
            .unwrap_or(0);

        if let Ok(rel) = path.strip_prefix(workdir) {
            let rel_str = rel.to_string_lossy().replace('\\', "/");
            if !rel_str.starts_with(".runlens/") && !rel_str.starts_with(".git/") {
                map.insert(rel_str, FileFingerPrint { size, modified_ns });
            }
        }
    }
    map
}

pub fn classify_media_type(rel_path: &str) -> &'static str {
    let lower = rel_path.to_ascii_lowercase();
    if lower.ends_with(".png")
        || lower.ends_with(".jpg")
        || lower.ends_with(".jpeg")
        || lower.ends_with(".svg")
        || lower.ends_with(".webp")
    {
        "image"
    } else if lower.ends_with(".csv") || lower.ends_with(".parquet") || lower.ends_with(".tsv") {
        "table"
    } else if lower.ends_with(".pt")
        || lower.ends_with(".pth")
        || lower.ends_with(".onnx")
        || lower.ends_with(".safetensors")
        || lower.ends_with(".bin")
    {
        "model"
    } else if lower.ends_with(".json")
        || lower.ends_with(".txt")
        || lower.ends_with(".log")
        || lower.ends_with(".md")
        || lower.ends_with(".yaml")
        || lower.ends_with(".yml")
    {
        "text"
    } else {
        "binary"
    }
}
