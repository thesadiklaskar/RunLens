use std::path::{Component, Path, PathBuf};

use crate::SecurityError;

/// Safely resolves a relative path inside `base_dir`, blocking Zip-Slip,
/// absolute paths, parent traversal (`..`), Windows prefixes, and null bytes.
pub fn safe_join_within(base_dir: &Path, untrusted_rel: &str) -> Result<PathBuf, SecurityError> {
    if untrusted_rel.contains('\0') || untrusted_rel.is_empty() {
        return Err(SecurityError::UnsafePath(untrusted_rel.to_string()));
    }

    let rel_path = Path::new(untrusted_rel);
    let mut clean_rel = PathBuf::new();

    for comp in rel_path.components() {
        match comp {
            Component::Normal(part) => clean_rel.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(SecurityError::UnsafePath(untrusted_rel.to_string()));
            }
        }
    }

    if clean_rel.as_os_str().is_empty() {
        return Err(SecurityError::UnsafePath(untrusted_rel.to_string()));
    }

    Ok(base_dir.join(clean_rel))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_traversal_and_absolute_paths() {
        let base = Path::new("/tmp/project");
        assert!(safe_join_within(base, "../../etc/passwd").is_err());
        assert!(safe_join_within(base, "/etc/passwd").is_err());
        assert!(safe_join_within(base, "outputs/plot.png").is_ok());
    }
}
