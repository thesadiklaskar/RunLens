use serde::Serialize;

pub const GENESIS_HASH: &str = "0000000000000000000000000000000000000000000000000000000000000000";

#[derive(Debug, Serialize)]
pub struct RunChainPayload<'a> {
    pub run_id: &'a str,
    pub seq_num: i64,
    pub command: &'a str,
    pub status: &'a str,
    pub git_commit: Option<&'a str>,
    pub code_diff_hash: Option<&'a str>,
    pub env_hash: Option<&'a str>,
    pub started_at: &'a str,
    pub exit_code: Option<i32>,
}

/// Computes a tamper-evident BLAKE3 chain hash linking the previous run's hash
/// with the canonical JSON representation of the current run.
pub fn compute_chain_hash(prev_hash: &str, payload: &RunChainPayload<'_>) -> String {
    let serialized =
        serde_json::to_vec(payload).expect("RunChainPayload serialization cannot fail");
    let mut hasher = blake3::Hasher::new();
    hasher.update(prev_hash.as_bytes());
    hasher.update(b"|");
    hasher.update(&serialized);
    hasher.finalize().to_hex().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chain_hash_detects_tampering() {
        let payload = RunChainPayload {
            run_id: "01J00000000000000000000001",
            seq_num: 1,
            command: "python train.py",
            status: "success",
            git_commit: Some("abc123"),
            code_diff_hash: None,
            env_hash: Some("def456"),
            started_at: "2026-12-29T12:00:00Z",
            exit_code: Some(0),
        };
        let h1 = compute_chain_hash(GENESIS_HASH, &payload);

        let tampered = RunChainPayload {
            exit_code: Some(1),
            ..payload
        };
        let h2 = compute_chain_hash(GENESIS_HASH, &tampered);
        assert_ne!(h1, h2);
    }
}
