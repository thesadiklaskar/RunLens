use regex::Regex;
use std::collections::BTreeMap;
use std::path::Path;
use std::time::SystemTime;

use crate::models::MetricEntry;

/// Extracts structured metrics from stdout lines (`loss=0.142`, `accuracy: 0.945`)
/// and fresh JSON output files (`metrics.json`, `results.json`) written during this run.
pub fn extract_metrics(stdout: &str, workdir: &Path, run_start: SystemTime) -> Vec<MetricEntry> {
    let mut map: BTreeMap<String, MetricEntry> = BTreeMap::new();

    // 1. Parse stdout key=value or key: value patterns (never backtrack across decimal points)
    let re = Regex::new(
        r"(?i)\b([a-z][a-z0-9_]{1,32})\s*[:=]\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)(?:[a-zA-Z%]{0,6})(?:\s|$|[,;\]\)])",
    )
    .expect("metric regex must compile");

    let redacted_tag_re = Regex::new(r"\[REDACTED:[^\]]+\]").expect("redacted tag regex");
    for raw_line in stdout.lines() {
        let line = redacted_tag_re.replace_all(raw_line, "");
        for cap in re.captures_iter(&line) {
            let key = cap[1].to_lowercase();
            // Skip common non-metric identifiers or hyperparameters
            if matches!(
                key.as_str(),
                "epoch"
                    | "epochs"
                    | "step"
                    | "iter"
                    | "pid"
                    | "port"
                    | "http"
                    | "lr"
                    | "seed"
                    | "batch_size"
                    | "horizon"
                    | "dt"
                    | "imu_rate"
                    | "voxel_leaf"
                    | "max_vel"
                    | "jerk_weight"
                    | "safety_margin"
            ) {
                continue;
            }
            if let Ok(val) = cap[2].parse::<f64>() {
                map.insert(
                    key.clone(),
                    MetricEntry {
                        key,
                        value_num: Some(val),
                        value_text: None,
                        unit: None,
                        source: "stdout".to_string(),
                    },
                );
            }
        }
    }

    // 2. Parse metrics.json / results.json only if modified during this run (prevents stale leaks)
    for filename in ["metrics.json", "results.json"] {
        let p = workdir.join(filename);
        let is_fresh = std::fs::metadata(&p)
            .and_then(|m| m.modified())
            .map(|mtime| mtime >= run_start)
            .unwrap_or(false);
        if !is_fresh {
            continue;
        }
        if let Ok(raw) = std::fs::read_to_string(&p) {
            if let Ok(serde_json::Value::Object(obj)) = serde_json::from_str(&raw) {
                for (k, v) in obj {
                    if let Some(num) = v.as_f64() {
                        map.insert(
                            k.clone(),
                            MetricEntry {
                                key: k,
                                value_num: Some(num),
                                value_text: None,
                                unit: None,
                                source: filename.to_string(),
                            },
                        );
                    } else if let Some(s) = v.as_str() {
                        map.insert(
                            k.clone(),
                            MetricEntry {
                                key: k,
                                value_num: None,
                                value_text: Some(s.to_string()),
                                unit: None,
                                source: filename.to_string(),
                            },
                        );
                    }
                }
            }
        }
    }

    map.into_values().collect()
}

/// Parses CLI flags like `--lr 0.001 --epochs=50` into structured ParamEntry items.
pub fn parse_cli_params(args: &[String]) -> Vec<crate::models::ParamEntry> {
    let mut params = Vec::new();
    let mut i = 0;
    while i < args.len() {
        let token = &args[i];
        if let Some(stripped) = token.strip_prefix("--") {
            if let Some((k, v)) = stripped.split_once('=') {
                params.push(crate::models::ParamEntry {
                    key: k.to_string(),
                    value: v.to_string(),
                    source: "cli".to_string(),
                });
            } else if i + 1 < args.len() && !args[i + 1].starts_with('-') {
                params.push(crate::models::ParamEntry {
                    key: stripped.to_string(),
                    value: args[i + 1].clone(),
                    source: "cli".to_string(),
                });
                i += 1;
            } else {
                params.push(crate::models::ParamEntry {
                    key: stripped.to_string(),
                    value: "true".to_string(),
                    source: "cli".to_string(),
                });
            }
        }
        i += 1;
    }
    params
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_suffixed_float_metrics_without_truncation() {
        let out = "[INFO] [SLAM] Keyframe 35/35 ate_err=1.6786m solve=10.3ms accuracy=0.9568";
        let metrics = extract_metrics(out, Path::new("."), SystemTime::now());
        let ate = metrics.iter().find(|m| m.key == "ate_err").unwrap();
        assert!((ate.value_num.unwrap() - 1.6786).abs() < 1e-6);
        let solve = metrics.iter().find(|m| m.key == "solve").unwrap();
        assert!((solve.value_num.unwrap() - 10.3).abs() < 1e-6);
    }

    #[test]
    fn ignores_redacted_token_fingerprints() {
        let out = "[WARN] secret [REDACTED:AWS_ACCESS_KEY:94b2] val_loss=0.05";
        let metrics = extract_metrics(out, Path::new("."), SystemTime::now());
        assert!(metrics.iter().all(|m| m.key != "aws_access_key"));
        assert_eq!(metrics.len(), 1);
    }
}
