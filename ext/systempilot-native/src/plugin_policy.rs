//! Fail-closed plugin manifest verification and capability policy.
//!
//! This module does not load or execute plugin code. It verifies a detached
//! Ed25519 signature over the exact UTF-8 `signed_payload` string and returns
//! a policy decision. Runtime execution remains disabled until a separate,
//! platform-tested sandbox is available.

use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde_json::Value;
use sha2::{Digest, Sha256};

const ALLOWED_CAPABILITIES: &[&str] = &[
    "telemetry.read",
    "process.read",
    "storage.metadata",
    "network.read",
];

const MAX_MANIFEST_BYTES: usize = 64 * 1024;
const MAX_SIGNED_PAYLOAD_BYTES: usize = 16 * 1024;
const MAX_TRUST_STORE_BYTES: usize = 64 * 1024;
const MAX_REVOCATION_STORE_BYTES: usize = 32 * 1024;
const MAX_TRUSTED_KEYS: usize = 256;
const MAX_REVOKED_KEYS: usize = 256;

fn valid_key_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
}

fn decode_hex<const N: usize>(value: &str) -> Option<[u8; N]> {
    if value.len() != N * 2 { return None; }
    let mut output = [0u8; N];
    let bytes = value.as_bytes();
    for index in 0..N {
        let high = hex_digit(bytes[index * 2])?;
        let low = hex_digit(bytes[index * 2 + 1])?;
        output[index] = (high << 4) | low;
    }
    Some(output)
}

fn hex_digit(value: u8) -> Option<u8> {
    match value {
        b'0'..=b'9' => Some(value - b'0'),
        b'a'..=b'f' => Some(value - b'a' + 10),
        b'A'..=b'F' => Some(value - b'A' + 10),
        _ => None,
    }
}

/// Return a SHA-256 fingerprint for a 32-byte Ed25519 public key.
/// The digest is an identity aid, not proof of publisher identity.
pub fn plugin_key_fingerprint(public_key_hex: &str) -> String {
    let Some(public_key) = decode_hex::<32>(public_key_hex) else {
        return "Invalid Ed25519 public key".to_string();
    };
    let digest = Sha256::digest(public_key);
    let fingerprint = digest.iter().map(|byte| format!("{byte:02X}")).collect::<String>();
    format!("SHA256:{fingerprint}")
}

/// Verify a manifest against an explicitly configured trust map and revocation
/// list. Trust map shape: {"key-id":"64 hex chars"}; revocation shape: ["key-id"].
/// The signature covers the exact UTF-8 bytes in manifest.signed_payload.
pub(crate) fn evaluate_plugin_manifest(
    manifest_json: &str,
    trusted_keys_json: &str,
    revoked_keys_json: &str,
) -> Value {
    let deny = |reason: &str| serde_json::json!({
        "accepted": false,
        "signature_valid": false,
        "runtime_enabled": false,
        "reason": reason,
        "granted_capabilities": []
    });

    if manifest_json.len() > MAX_MANIFEST_BYTES
        || trusted_keys_json.len() > MAX_TRUST_STORE_BYTES
        || revoked_keys_json.len() > MAX_REVOCATION_STORE_BYTES
    {
        return deny("Policy input exceeds the configured size limit.");
    }

    let Ok(manifest) = serde_json::from_str::<Value>(manifest_json) else {
        return deny("Manifest JSON is invalid.");
    };
    let Some(plugin_id) = manifest.get("plugin_id").and_then(Value::as_str) else {
        return deny("Manifest plugin_id is missing.");
    };
    let Some(version) = manifest.get("version").and_then(Value::as_str) else {
        return deny("Manifest version is missing.");
    };
    let Some(key_id) = manifest.get("key_id").and_then(Value::as_str) else {
        return deny("Manifest key_id is missing.");
    };
    let Some(payload) = manifest.get("signed_payload").and_then(Value::as_str) else {
        return deny("Manifest signed_payload is missing.");
    };
    let Some(signature_text) = manifest.get("signature").and_then(Value::as_str) else {
        return deny("Manifest signature is missing.");
    };
    if plugin_id.is_empty() || plugin_id.len() > 128 || version.is_empty() || version.len() > 64
        || !valid_key_id(key_id) || payload.len() > MAX_SIGNED_PAYLOAD_BYTES
    {
        return deny("Manifest identity fields or signed payload size are invalid.");
    }

    let Ok(trusted) = serde_json::from_str::<Value>(trusted_keys_json) else {
        return deny("Trust store is invalid; all plugins are denied.");
    };
    let Ok(revoked) = serde_json::from_str::<Value>(revoked_keys_json) else {
        return deny("Revocation store is invalid; all plugins are denied.");
    };
    let Some(trusted_map) = trusted.as_object() else {
        return deny("Trust store must be a JSON object.");
    };
    if trusted_map.len() > MAX_TRUSTED_KEYS {
        return deny("Trust store contains too many signing keys.");
    }
    for (id, encoded_key) in trusted_map {
        let Some(encoded_key) = encoded_key.as_str() else {
            return deny("Trust store contains a non-string public key.");
        };
        let Some(key_bytes) = decode_hex::<32>(encoded_key) else {
            return deny("Trust store contains an invalid public key encoding.");
        };
        if !valid_key_id(id) || VerifyingKey::from_bytes(&key_bytes).is_err() {
            return deny("Trust store contains an invalid key ID or public key.");
        }
    }
    let Some(revoked_ids) = revoked.as_array() else {
        return deny("Revocation store must be a JSON array.");
    };
    if revoked_ids.len() > MAX_REVOKED_KEYS
        || revoked_ids.iter().any(|id| id.as_str().is_none_or(|value| !valid_key_id(value)))
    {
        return deny("Revocation store contains invalid or excessive key IDs.");
    }
    if revoked_ids.iter().any(|key| key.as_str() == Some(key_id)) {
        return deny("Signing key is revoked.");
    }
    let Some(public_key_text) = trusted.get(key_id).and_then(Value::as_str) else {
        return deny("Signing key is not trusted.");
    };
    let Some(public_key_bytes) = decode_hex::<32>(public_key_text) else {
        return deny("Trusted public key encoding is invalid.");
    };
    let Some(signature_bytes) = decode_hex::<64>(signature_text) else {
        return deny("Signature encoding is invalid.");
    };
    let Ok(public_key) = VerifyingKey::from_bytes(&public_key_bytes) else {
        return deny("Trusted public key is invalid.");
    };
    let signature = Signature::from_bytes(&signature_bytes);
    if public_key.verify_strict(payload.as_bytes(), &signature).is_err() {
        return deny("Manifest signature verification failed.");
    }

    let deny_verified = |reason: &str| serde_json::json!({
        "accepted": false,
        "signature_valid": true,
        "runtime_enabled": false,
        "reason": reason,
        "plugin_id": plugin_id,
        "version": version,
        "key_id": key_id,
        "granted_capabilities": []
    });

    let Ok(signed_fields) = serde_json::from_str::<Value>(payload) else {
        return deny_verified("Signed payload must be a JSON object.");
    };
    if !signed_fields.is_object()
        || signed_fields.get("plugin_id").and_then(Value::as_str) != Some(plugin_id)
        || signed_fields.get("version").and_then(Value::as_str) != Some(version)
        || signed_fields.get("capabilities") != manifest.get("capabilities")
    {
        return deny_verified("Manifest identity or capabilities do not match the signed payload.");
    }
    let Some(requested) = manifest.get("capabilities").and_then(Value::as_array) else {
        return deny_verified("Manifest capabilities must be an array.");
    };
    if requested.len() > 32 {
        return deny_verified("Manifest requests too many capabilities.");
    }
    let mut granted = Vec::new();
    for capability in requested {
        let Some(name) = capability.as_str() else {
            return deny_verified("Capability identifiers must be strings.");
        };
        if !ALLOWED_CAPABILITIES.contains(&name) {
            return deny_verified("Manifest requests an unsupported or privileged capability.");
        }
        if !granted.iter().any(|existing: &String| existing == name) {
            granted.push(name.to_owned());
        }
    }

    serde_json::json!({
        "accepted": true,
        "signature_valid": true,
        "runtime_enabled": false,
        "reason": "Signature and capability policy accepted. Plugin execution remains disabled pending sandbox validation.",
        "plugin_id": plugin_id,
        "version": version,
        "key_id": key_id,
        "granted_capabilities": granted
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|byte| format!("{byte:02x}")).collect()
    }

    fn signed_manifest(capabilities: &str) -> (String, String) {
        let signing = SigningKey::from_bytes(&[7u8; 32]);
        let payload = format!(r#"{{"plugin_id":"sample.metrics","version":"1.0.0","capabilities":{}}}"#, capabilities);
        let signature = signing.sign(payload.as_bytes());
        let manifest = format!(
            r#"{{"plugin_id":"sample.metrics","version":"1.0.0","key_id":"test-root","signed_payload":{},"signature":"{}","capabilities":{}}}"#,
            serde_json::to_string(&payload).unwrap(), hex(&signature.to_bytes()), capabilities
        );
        let trust = format!(r#"{{"test-root":"{}"}}"#, hex(signing.verifying_key().as_bytes()));
        (manifest, trust)
    }

    #[test]
    fn valid_signature_accepts_only_allowlisted_capabilities_but_never_enables_runtime() {
        let (manifest, trust) = signed_manifest(r#"["telemetry.read","storage.metadata"]"#);
        let result = evaluate_plugin_manifest(&manifest, &trust, "[]");
        assert_eq!(result["accepted"], true);
        assert_eq!(result["signature_valid"], true);
        assert_eq!(result["runtime_enabled"], false);
        assert_eq!(result["granted_capabilities"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn revoked_signing_key_is_denied_even_when_signature_is_valid() {
        let (manifest, trust) = signed_manifest(r#"["telemetry.read"]"#);
        let result = evaluate_plugin_manifest(&manifest, &trust, r#"["test-root"]"#);
        assert_eq!(result["accepted"], false);
        assert_eq!(result["reason"], "Signing key is revoked.");
    }

    #[test]
    fn tampered_payload_is_rejected() {
        let (manifest, trust) = signed_manifest(r#"["telemetry.read"]"#);
        let changed = manifest.replace("sample.metrics", "tampered.metrics");
        let result = evaluate_plugin_manifest(&changed, &trust, "[]");
        assert_eq!(result["accepted"], false);
    }

    #[test]
    fn capability_tampering_is_rejected_even_when_outer_manifest_is_changed() {
        let (manifest, trust) = signed_manifest(r#"["telemetry.read"]"#);
        let tampered = manifest.replace(r#"["telemetry.read"]"#, r#"["telemetry.read","process.read"]"#);
        let result = evaluate_plugin_manifest(&tampered, &trust, "[]");
        assert_eq!(result["accepted"], false);
        assert_eq!(result["signature_valid"], true);
        assert_eq!(result["reason"], "Manifest identity or capabilities do not match the signed payload.");
    }

    #[test]
    fn unknown_capabilities_are_rejected_after_signature_validation() {
        let (manifest, trust) = signed_manifest(r#"["process.terminate"]"#);
        let result = evaluate_plugin_manifest(&manifest, &trust, "[]");
        assert_eq!(result["accepted"], false);
        assert_eq!(result["signature_valid"], true);
    }

    #[test]
    #[test]
    fn public_key_fingerprint_is_stable_and_rejects_invalid_keys() {
        let fingerprint = plugin_key_fingerprint(&"00".repeat(32));
        assert!(fingerprint.starts_with("SHA256:"));
        assert_eq!(fingerprint.len(), 71);
        assert_eq!(plugin_key_fingerprint(&"0g".repeat(32)), "Invalid Ed25519 public key");
        assert_eq!(plugin_key_fingerprint("abcd"), "Invalid Ed25519 public key");
    }

    fn malformed_trust_and_revocation_stores_fail_closed() {
        let (manifest, _) = signed_manifest(r#"["telemetry.read"]"#);
        assert_eq!(evaluate_plugin_manifest(&manifest, "invalid", "[]")["accepted"], false);
        assert_eq!(evaluate_plugin_manifest(&manifest, r#"{"test-root":"bad"}"#, "invalid")["accepted"], false);
    }

    #[test]
    fn malformed_manifest_and_signature_are_denied() {
        assert_eq!(evaluate_plugin_manifest("{}", "{}", "[]")["accepted"], false);
        let (manifest, trust) = signed_manifest(r#"["telemetry.read"]"#);
        assert_eq!(evaluate_plugin_manifest(&manifest.replace("signature", "sig"), &trust, "[]")["accepted"], false);
    }

    #[test]
    fn duplicate_allowlisted_capabilities_are_deduplicated() {
        let (manifest, trust) = signed_manifest(r#"["telemetry.read","telemetry.read"]"#);
        let result = evaluate_plugin_manifest(&manifest, &trust, "[]");
        assert_eq!(result["accepted"], true);
        assert_eq!(result["granted_capabilities"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn trust_and_revocation_stores_enforce_entry_limits() {
        let (manifest, _) = signed_manifest(r#"["telemetry.read"]"#);
        let oversized_trust = format!(
            "{{{}}}",
            (0..=MAX_TRUSTED_KEYS)
                .map(|index| format!(r#""key-{index}":"{}""#, "00".repeat(32)))
                .collect::<Vec<_>>()
                .join(",")
        );
        let oversized_revocations = format!(
            "[{}]",
            (0..=MAX_REVOKED_KEYS)
                .map(|index| format!(r#""key-{index}""#))
                .collect::<Vec<_>>()
                .join(",")
        );
        assert_eq!(evaluate_plugin_manifest(&manifest, &oversized_trust, "[]")["accepted"], false);
        assert_eq!(evaluate_plugin_manifest(&manifest, "{}", &oversized_revocations)["accepted"], false);
    }

    #[test]
    fn trust_store_requires_an_object_and_valid_key_ids() {
        let (manifest, _) = signed_manifest(r#"["telemetry.read"]"#);
        assert_eq!(evaluate_plugin_manifest(&manifest, "[]", "[]")["accepted"], false);
        assert_eq!(evaluate_plugin_manifest(&manifest, r#"{"bad key":"0000000000000000000000000000000000000000000000000000000000000000"}"#, "[]")["accepted"], false);
    }

    #[test]
    fn oversized_policy_inputs_are_rejected_before_json_parsing() {
        let oversized = " ".repeat(MAX_MANIFEST_BYTES + 1);
        assert_eq!(evaluate_plugin_manifest(&oversized, "{}", "[]")["accepted"], false);
    }
}
