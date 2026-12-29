use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RedactionEvent {
    pub rule_name: String,
    pub count: usize,
}

#[derive(Debug, Clone)]
pub struct RedactionResult {
    pub sanitized: String,
    pub events: Vec<RedactionEvent>,
}

struct SecretRule {
    name: &'static str,
    regex: Regex,
}

/// High-speed, in-memory secret scanner and redactor.
/// Scrubs credentials before anything touches SQLite or CAS storage.
pub struct SecretRedactor {
    rules: Vec<SecretRule>,
    sensitive_env_keys: Regex,
}

impl Default for SecretRedactor {
    fn default() -> Self {
        Self::new()
    }
}

impl SecretRedactor {
    pub fn new() -> Self {
        let raw_rules: &[(&str, &str)] = &[
            (
                "PRIVATE_KEY_PEM",
                r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----",
            ),
            ("AWS_ACCESS_KEY", r"\b(?:AKIA|ASIA|AROA|AIDA)[0-9A-Z]{16}\b"),
            (
                "GITHUB_PAT",
                r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b",
            ),
            (
                "GITHUB_FINE_GRAINED_PAT",
                r"\bgithub_pat_[A-Za-z0-9_]{22,}\b",
            ),
            (
                "OPENAI_KEY",
                r"\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b",
            ),
            ("ANTHROPIC_KEY", r"\bsk-ant-[A-Za-z0-9_-]{20,}\b"),
            ("GOOGLE_API_KEY", r"\bAIza[0-9A-Za-z_-]{35}\b"),
            ("STRIPE_LIVE_KEY", r"\b(?:sk|rk)_live_[0-9a-zA-Z]{24,}\b"),
            ("SLACK_TOKEN", r"\bxox[baprs]-[0-9a-zA-Z-]{10,}\b"),
            (
                "JWT_TOKEN",
                r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b",
            ),
            (
                "DB_URI_PASSWORD",
                r"(?i)\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis|amqp)://[^:\s]+:([^@\s]+)@",
            ),
            ("BEARER_HEADER", r"(?i)(Bearer\s+)[A-Za-z0-9\-._~+/]+=*"),
        ];

        let rules = raw_rules
            .iter()
            .map(|(name, pat)| SecretRule {
                name,
                regex: Regex::new(pat).expect("built-in secret regex must compile"),
            })
            .collect();

        let sensitive_env_keys = Regex::new(
            r"(?i)(SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY|AUTH_KEY|CREDENTIAL|DSN|DATABASE_URL|CONN_STR)",
        )
        .expect("env key regex must compile");

        Self {
            rules,
            sensitive_env_keys,
        }
    }

    fn short_fingerprint(raw: &str) -> String {
        let hash = blake3::hash(raw.as_bytes());
        hex::encode(&hash.as_bytes()[..2])
    }

    /// Scans and redacts secrets from arbitrary text (stdout, stderr, diffs, CLI args).
    pub fn redact_text(&self, input: &str) -> RedactionResult {
        let mut current = input.to_string();
        let mut counts: BTreeMap<String, usize> = BTreeMap::new();

        for rule in &self.rules {
            if !rule.regex.is_match(&current) {
                continue;
            }
            let mut hit_count = 0usize;
            current = rule
                .regex
                .replace_all(&current, |caps: &regex::Captures| {
                    hit_count += 1;
                    let matched = caps.get(0).map(|m| m.as_str()).unwrap_or("");
                    let fp = Self::short_fingerprint(matched);
                    if rule.name == "BEARER_HEADER" {
                        let prefix = caps.get(1).map(|m| m.as_str()).unwrap_or("Bearer ");
                        format!("{prefix}[REDACTED:BEARER:{fp}]")
                    } else {
                        format!("[REDACTED:{}:{fp}]", rule.name)
                    }
                })
                .into_owned();

            if hit_count > 0 {
                *counts.entry(rule.name.to_string()).or_insert(0) += hit_count;
            }
        }

        let events = counts
            .into_iter()
            .map(|(rule_name, count)| RedactionEvent { rule_name, count })
            .collect();

        RedactionResult {
            sanitized: current,
            events,
        }
    }

    /// Redacts sensitive environment variable values by key name AND value pattern.
    pub fn redact_env(
        &self,
        env: &BTreeMap<String, String>,
    ) -> (BTreeMap<String, String>, Vec<RedactionEvent>) {
        let mut sanitized = BTreeMap::new();
        let mut counts: BTreeMap<String, usize> = BTreeMap::new();

        for (k, v) in env {
            if self.sensitive_env_keys.is_match(k) && !v.is_empty() {
                let fp = Self::short_fingerprint(v);
                sanitized.insert(k.clone(), format!("[REDACTED:ENV_KEY:{fp}]"));
                *counts.entry("SENSITIVE_ENV_KEY".to_string()).or_insert(0) += 1;
            } else {
                let res = self.redact_text(v);
                for ev in res.events {
                    *counts.entry(ev.rule_name).or_insert(0) += ev.count;
                }
                sanitized.insert(k.clone(), res.sanitized);
            }
        }

        let events = counts
            .into_iter()
            .map(|(rule_name, count)| RedactionEvent { rule_name, count })
            .collect();

        (sanitized, events)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_tokens_and_preserves_determinism() {
        let redactor = SecretRedactor::new();
        let input = "Connecting with ghp_1234567890abcdefghijklmnop and AIzaSyA12345678901234567890123456789012";
        let res1 = redactor.redact_text(input);
        let res2 = redactor.redact_text(input);

        assert_eq!(res1.sanitized, res2.sanitized);
        assert!(!res1.sanitized.contains("ghp_123456"));
        assert!(!res1.sanitized.contains("AIzaSy"));
        assert_eq!(res1.events.len(), 2);
    }

    #[test]
    fn redacts_sensitive_env_keys() {
        let redactor = SecretRedactor::new();
        let mut env = BTreeMap::new();
        env.insert("PATH".into(), "/usr/bin".into());
        env.insert("MY_API_KEY".into(), "super-secret-value".into());

        let (clean, events) = redactor.redact_env(&env);
        assert_eq!(clean.get("PATH").unwrap(), "/usr/bin");
        assert!(clean
            .get("MY_API_KEY")
            .unwrap()
            .starts_with("[REDACTED:ENV_KEY:"));
        assert_eq!(events[0].count, 1);
    }
}
