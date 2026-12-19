#![recursion_limit = "256"]

mod plugin_policy;
use nsh_core::prelude::*;

#[native_module("systempilot-native")]
fn native(registry: &mut Registry) {
    registry.module::<SystemInfo>();
}

/// Read-only operating-system telemetry.
#[module]
pub struct SystemInfo;

#[module]
impl SystemInfo {
    /// Evaluate a signed plugin manifest against caller-supplied trust and revocation data.
    /// This returns a policy decision only; plugin code is never loaded or executed.
    pub fn evaluate_plugin_manifest(manifest_json: String, trusted_keys_json: String, revoked_keys_json: String) -> String {
        plugin_policy::evaluate_plugin_manifest(&manifest_json, &trusted_keys_json, &revoked_keys_json).to_string()
    }

    /// Compute a SHA-256 fingerprint for a supplied Ed25519 public key.
    pub fn plugin_key_fingerprint(public_key_hex: String) -> String {
        plugin_policy::plugin_key_fingerprint(&public_key_hex)
    }

    /// Collect a snapshot using explicit user grants. Missing or invalid grants deny access.
    pub fn snapshot_with_permissions(permissions_json: String) -> String {
        snapshot_json(&PermissionSet::from_json(&permissions_json))
    }

    /// Safe compatibility entry point: all optional capabilities denied.
    pub fn snapshot() -> String { snapshot_json(&PermissionSet::default()) }

    /// Directory scans require an explicit grant on every native call.
    pub fn directory_usage(path: String, allowed: bool) -> String {
        directory_usage_with_permission(path, allowed)
    }

    /// Open Android's system folder picker and persist a read-only SAF grant.
    pub async fn pick_folder() -> Result<String, String> {
        #[cfg(target_os = "android")]
        {
            pick_android_folder().await
        }
        #[cfg(not(target_os = "android"))]
        {
            Err("The Android Storage Access Framework is available only on Android.".to_owned())
        }
    }

    /// List direct children of a user-selected directory without reading file contents.
    pub fn directory_entries(path: String, allowed: bool) -> String {
        directory_entries_with_permission(path, allowed)
    }

    /// Enumerate one level of the persisted Android document tree (metadata only).
    pub fn android_folder_entries(document_id: String, allowed: bool) -> String {
        #[cfg(target_os = "android")]
        {
            if !allowed {
                return serde_json::json!({"supported":true,"entries":[],"error":"Directory analysis permission is denied."}).to_string();
            }
            match read_android_folder_entries(&document_id) {
                Ok(value) => value.to_string(),
                Err(error) => serde_json::json!({"supported":true,"entries":[],"error":error}).to_string(),
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = (document_id, allowed);
            serde_json::json!({"supported":false,"entries":[],"error":"Android Storage Access Framework is available only on Android."}).to_string()
        }
    }

    /// Release the persisted Android read grant and remove its local record.
    pub fn revoke_android_folder() -> String {
        #[cfg(target_os = "android")]
        {
            match revoke_android_folder_grant() {
                Ok(()) => serde_json::json!({"success":true}).to_string(),
                Err(error) => serde_json::json!({"success":false,"error":error}).to_string(),
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            serde_json::json!({"success":false,"error":"Android Storage Access Framework is available only on Android."}).to_string()
        }
    }
}



#[cfg(target_os = "android")]
async fn pick_android_folder() -> Result<String, String> {
    use nsh::jni::objects::{JObject, JString, JValue};
    use nsh::{activity, with_env};

    let data_dir = nsh_core::data_dir()
        .ok_or_else(|| "SystemPilot app storage is unavailable on this thread.".to_owned())?;

    let started = with_env(|env| -> nsh::jni::errors::Result<std::pin::Pin<Box<dyn std::future::Future<Output = Result<activity::ActivityResult, activity::ActivityError>> + Send + 'static>>> {
        let action = env.new_string("android.intent.action.OPEN_DOCUMENT_TREE")?;
        let intent = env.new_object(
            "android/content/Intent",
            "(Ljava/lang/String;)V",
            &[JValue::Object(&action)],
        )?;
        // READ + PERSISTABLE; write access is deliberately never requested.
        env.call_method(
            &intent,
            "addFlags",
            "(I)Landroid/content/Intent;",
            &[JValue::Int(1 | 64)],
        )?;
        let future = activity::start_for_result(env, &intent);
        Ok(Box::pin(future))
    })
    .map_err(|error| format!("Could not launch Android folder picker: {error}"))?;

    let result = started
        .await
        .map_err(|error| format!("Android folder picker failed: {error}"))?;
    if result.code != activity::RESULT_OK {
        return Err("Folder selection was cancelled.".to_owned());
    }
    let intent = result
        .data
        .ok_or_else(|| "Android returned no folder selection.".to_owned())?;

    let selected_uri = with_env(|env| {
        let uri = env
            .call_method(intent.as_obj(), "getData", "()Landroid/net/Uri;", &[])?
            .l()?;
        if uri.is_null() {
            return Ok(None);
        }
        let flags = env.call_method(intent.as_obj(), "getFlags", "()I", &[])?.i()?;
        let read_flag = flags & 1;
        let persistable_flag = flags & 64;
        if read_flag == 0 || persistable_flag == 0 {
            return Ok(None);
        }

        // NSH initializes ndk-context before invoking app native modules.
        let raw_context = ndk_context::android_context().context();
        let context = unsafe { JObject::from_raw(raw_context as nsh::jni::sys::jobject) };
        let resolver = env
            .call_method(
                &context,
                "getContentResolver",
                "()Landroid/content/ContentResolver;",
                &[],
            )?
            .l()?;
        env.call_method(
            &resolver,
            "takePersistableUriPermission",
            "(Landroid/net/Uri;I)V",
            &[JValue::Object(&uri), JValue::Int(read_flag)],
        )?;

        let value = env.call_method(&uri, "toString", "()Ljava/lang/String;", &[])?.l()?;
        let value = JString::from(value);
        let java_value = env.get_string(&value)?;
        let owned_value = String::from(java_value);
        Ok(Some(owned_value))
    })
    .map_err(|error| format!("Could not persist Android folder access: {error}"))?
    .ok_or_else(|| "The selected provider did not return a persistable read grant.".to_owned())?;

    std::fs::create_dir_all(&data_dir)
        .map_err(|error| format!("Could not prepare SystemPilot storage: {error}"))?;
    let record = serde_json::json!({
        "schema": "systempilot.android-saf.v1",
        "uri": selected_uri,
        "access": "read_only",
        "persisted_at": std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs()
    });
    let path = data_dir.join("android-storage-tree.json");
    let temp = data_dir.join("android-storage-tree.json.tmp");
    let bytes = serde_json::to_vec_pretty(&record)
        .map_err(|error| format!("Could not encode folder grant: {error}"))?;
    std::fs::write(&temp, bytes)
        .map_err(|error| format!("Could not save folder grant: {error}"))?;
    std::fs::rename(&temp, &path)
        .map_err(|error| format!("Could not finalize folder grant: {error}"))?;
    Ok(selected_uri)
}


#[cfg(target_os = "android")]
fn android_grant_file() -> Result<std::path::PathBuf, String> {
    let dir = nsh_core::data_dir().ok_or_else(|| "SystemPilot app storage is unavailable.".to_owned())?;
    Ok(dir.join("android-storage-tree.json"))
}

fn parse_android_tree_record(bytes: &[u8]) -> Result<String, String> {
    let value: serde_json::Value = serde_json::from_slice(bytes)
        .map_err(|_| "Saved Android folder grant is invalid JSON. Choose the folder again.".to_owned())?;
    if value.get("schema").and_then(|v| v.as_str()) != Some("systempilot.android-saf.v1") {
        return Err("Saved Android folder grant has an unsupported schema.".to_owned());
    }
    if value.get("access").and_then(|v| v.as_str()) != Some("read_only") {
        return Err("Saved Android folder grant is not read-only.".to_owned());
    }
    let uri = value.get("uri").and_then(|v| v.as_str())
        .ok_or_else(|| "Saved Android folder grant has no URI.".to_owned())?;
    if !uri.starts_with("content://") || uri.trim() != uri || uri.len() > 8192 {
        return Err("Saved Android folder URI is invalid. Choose the folder again.".to_owned());
    }
    Ok(uri.to_owned())
}

#[cfg(target_os = "android")]
fn read_android_tree_uri() -> Result<String, String> {
    let path = android_grant_file()?;
    let bytes = std::fs::read(&path).map_err(|_| "No saved Android folder grant. Choose a folder first.".to_owned())?;
    parse_android_tree_record(&bytes)
}

#[cfg(target_os = "android")]
fn read_android_folder_entries(document_id: &str) -> Result<serde_json::Value, String> {
    use nsh::{jni::objects::{JObject, JString, JValue}, with_env};

    let tree_uri = read_android_tree_uri()?;
    let result = with_env(|env| -> nsh::jni::errors::Result<serde_json::Value> {
        let uri_class = env.find_class("android/net/Uri")?;
        let tree_string = env.new_string(&tree_uri)?;
        let tree_uri_obj = env.call_static_method(
            uri_class, "parse", "(Ljava/lang/String;)Landroid/net/Uri;",
            &[JValue::Object(&tree_string)],
        )?.l()?;

        let documents = env.find_class("android/provider/DocumentsContract")?;
        let root_id = env.call_static_method(
            &documents, "getTreeDocumentId", "(Landroid/net/Uri;)Ljava/lang/String;",
            &[JValue::Object(&tree_uri_obj)],
        )?.l()?;
        let root_id = JString::from(root_id);
        let root_id_value = env.get_string(&root_id)?;
        let root_id = String::from(root_id_value);
        let current_id = if document_id.is_empty() { root_id } else { document_id.to_owned() };
        if current_id.len() > 4096 || current_id.contains('\0') {
            return Err(nsh::jni::errors::Error::JavaException);
        }

        let current = env.new_string(&current_id)?;
        let children_uri = env.call_static_method(
            &documents,
            "buildChildDocumentsUriUsingTree",
            "(Landroid/net/Uri;Ljava/lang/String;)Landroid/net/Uri;",
            &[JValue::Object(&tree_uri_obj), JValue::Object(&current)],
        )?.l()?;

        let projection = env.new_object_array(4, "java/lang/String", JObject::null())?;
        for (index, column) in ["document_id", "_display_name", "mime_type", "_size"].iter().enumerate() {
            let value = env.new_string(column)?;
            env.set_object_array_element(&projection, index as i32, value)?;
        }
        let resolver_context = ndk_context::android_context().context();
        let context = unsafe { JObject::from_raw(resolver_context as nsh::jni::sys::jobject) };
        let resolver = env.call_method(
            &context, "getContentResolver", "()Landroid/content/ContentResolver;", &[]
        )?.l()?;

        // A saved JSON record is not proof that Android still holds this grant.
        let grants = env.call_method(
            &resolver, "getPersistedUriPermissions", "()Ljava/util/List;", &[]
        )?.l()?;
        let grant_count = env.call_method(&grants, "size", "()I", &[])?.i()?;
        let mut has_read_grant = false;
        for index in 0..grant_count {
            let grant = env.call_method(
                &grants, "get", "(I)Ljava/lang/Object;", &[JValue::Int(index)]
            )?.l()?;
            if !env.call_method(&grant, "isReadPermission", "()Z", &[])?.z()? {
                continue;
            }
            let granted_uri = env.call_method(
                &grant, "getUri", "()Landroid/net/Uri;", &[]
            )?.l()?;
            let granted_text = env.call_method(
                &granted_uri, "toString", "()Ljava/lang/String;", &[]
            )?.l()?;
            let granted_text = JString::from(granted_text);
            let granted_value = env.get_string(&granted_text)?;
            if String::from(granted_value) == tree_uri {
                has_read_grant = true;
                break;
            }
        }
        if !has_read_grant {
            return Err(nsh::jni::errors::Error::JavaException);
        }

        let cursor = env.call_method(
            &resolver,
            "query",
            "(Landroid/net/Uri;[Ljava/lang/String;Ljava/lang/String;[Ljava/lang/String;Ljava/lang/String;)Landroid/database/Cursor;",
            &[
                JValue::Object(&children_uri),
                JValue::Object(&projection),
                JValue::Object(&JObject::null()),
                JValue::Object(&JObject::null()),
                JValue::Object(&JObject::null()),
            ],
        )?.l()?;
        if cursor.is_null() {
            return Err(nsh::jni::errors::Error::JavaException);
        }

        let listing = (|| -> nsh::jni::errors::Result<serde_json::Value> {
            let mut entries = Vec::new();
            let mut truncated = false;
            while env.call_method(&cursor, "moveToNext", "()Z", &[])?.z()? {
                if entries.len() >= 200 {
                    truncated = true;
                    break;
                }
                let read_string = |env: &mut nsh::jni::JNIEnv<'_>, column: &str| -> nsh::jni::errors::Result<String> {
                    let name = env.new_string(column)?;
                    let index = env.call_method(
                        &cursor, "getColumnIndex", "(Ljava/lang/String;)I", &[JValue::Object(&name)]
                    )?.i()?;
                    if index < 0 { return Ok(String::new()); }
                    let value = env.call_method(&cursor, "getString", "(I)Ljava/lang/String;", &[JValue::Int(index)])?.l()?;
                    if value.is_null() { return Ok(String::new()); }
                    let value = JString::from(value);
                    let java_value = env.get_string(&value)?;
                    let owned_value = String::from(java_value);
                    Ok(owned_value)
                };
                let child_id = read_string(env, "document_id")?;
                let name = read_string(env, "_display_name")?;
                let mime = read_string(env, "mime_type")?;
                let size_index_name = env.new_string("_size")?;
                let size_index = env.call_method(
                    &cursor, "getColumnIndex", "(Ljava/lang/String;)I", &[JValue::Object(&size_index_name)]
                )?.i()?;
                let size = if size_index >= 0 {
                    env.call_method(&cursor, "getLong", "(I)J", &[JValue::Int(size_index)])?.j()?
                } else { -1 };
                let directory = mime == "vnd.android.document/directory";
                entries.push(serde_json::json!({
                    "name": name,
                    "path": child_id,
                    "kind": if directory { "directory" } else { "file" },
                    "size_bytes": if directory || size < 0 { serde_json::Value::Null } else { serde_json::json!(size as u64) }
                }));
            }
            Ok(serde_json::json!({
                "supported": true,
                "path": current_id,
                "parent_path": null,
                "entries": entries,
                "truncated": truncated
            }))
        })();
        // Always close the provider cursor, including when a column read fails.
        let close_result = env.call_method(&cursor, "close", "()V", &[]);
        let listing = listing?;
        close_result?;
        Ok(listing)
    }).map_err(|error| format!("Android document provider could not list this folder. The saved grant may have been revoked: {error}"))?;
    Ok(result)
}

#[cfg(target_os = "android")]
fn revoke_android_folder_grant() -> Result<(), String> {
    use nsh::{jni::objects::{JObject, JValue}, with_env};
    let path = android_grant_file()?;
    if path.exists() {
        if let Ok(uri_string) = read_android_tree_uri() {
            let _ = with_env(|env| -> nsh::jni::errors::Result<()> {
                let uri_class = env.find_class("android/net/Uri")?;
                let value = env.new_string(&uri_string)?;
                let uri = env.call_static_method(
                    uri_class, "parse", "(Ljava/lang/String;)Landroid/net/Uri;",
                    &[JValue::Object(&value)],
                )?.l()?;
                let raw_context = ndk_context::android_context().context();
                let context = unsafe { JObject::from_raw(raw_context as nsh::jni::sys::jobject) };
                let resolver = env.call_method(
                    &context, "getContentResolver", "()Landroid/content/ContentResolver;", &[]
                )?.l()?;
                env.call_method(
                    &resolver, "releasePersistableUriPermission", "(Landroid/net/Uri;I)V",
                    &[JValue::Object(&uri), JValue::Int(1)],
                )?;
                Ok(())
            });
        }
        std::fs::remove_file(&path).map_err(|error| format!("Could not remove saved folder grant: {error}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod android_saf_record_tests {
    use super::*;

    fn record(uri: &str) -> Vec<u8> {
        serde_json::json!({
            "schema": "systempilot.android-saf.v1",
            "uri": uri,
            "access": "read_only",
            "persisted_at": 1
        }).to_string().into_bytes()
    }

    fn record_with_access(access: &str) -> Vec<u8> {
        serde_json::json!({
            "schema": "systempilot.android-saf.v1",
            "uri": "content://provider/tree/1",
            "access": access
        }).to_string().into_bytes()
    }

    #[test]
    fn accepts_valid_persisted_read_only_content_uris() {
        let uri = "content://com.android.externalstorage.documents/tree/primary%3ADocuments";
        assert_eq!(parse_android_tree_record(&record(uri)).unwrap(), uri);
    }

    #[test]
    fn rejects_malformed_missing_and_unsupported_records() {
        assert!(parse_android_tree_record(b"not-json").is_err());
        assert!(parse_android_tree_record(b"{}").is_err());
        assert!(parse_android_tree_record(br#"{"schema":"systempilot.android-saf.v2","uri":"content://provider/tree/1","access":"read_only"}"#).is_err());
    }

    #[test]
    fn rejects_non_read_only_or_missing_access() {
        assert!(parse_android_tree_record(&record_with_access("read_write")).is_err());
        assert!(parse_android_tree_record(&record_with_access("")).is_err());
    }

    #[test]
    fn rejects_empty_non_content_and_untrimmed_uris() {
        for uri in ["", "file:///storage/emulated/0", " content://provider/tree/1", "content://provider/tree/1 "] {
            assert!(parse_android_tree_record(&record(uri)).is_err(), "accepted URI: {uri}");
        }
    }
}

#[cfg(not(target_arch = "wasm32"))]
#[derive(Clone, Copy, Default)]
struct PermissionSet {
    system_metrics: bool, process_inventory: bool, cpu_core_inventory: bool,
    disk_inventory: bool, network_inventory: bool, network_connection_inventory: bool,
    temperature_sensors: bool, battery_inventory: bool, gpu_inventory: bool,
    service_inventory: bool, startup_inventory: bool,
}
#[cfg(not(target_arch = "wasm32"))]
impl PermissionSet {
    fn from_json(raw: &str) -> Self {
        let Ok(v) = serde_json::from_str::<serde_json::Value>(raw) else { return Self::default(); };
        let grant = |key: &str| v.get(key).and_then(|v| v.as_bool()).unwrap_or(false);
        Self {
            system_metrics: grant("system_metrics"), process_inventory: grant("process_inventory"),
            cpu_core_inventory: grant("cpu_core_inventory"), disk_inventory: grant("disk_inventory"),
            network_inventory: grant("network_inventory"), network_connection_inventory: grant("network_connection_inventory"),
            temperature_sensors: grant("temperature_sensors"), battery_inventory: grant("battery_inventory"),
            gpu_inventory: grant("gpu_inventory"), service_inventory: grant("service_inventory"),
            startup_inventory: grant("startup_inventory"),
        }
    }
}


#[cfg(target_os = "linux")]
fn permission_diagnostics_json() -> serde_json::Value {
    use std::fs;
    let procfs = fs::read_to_string("/proc/self/status");
    let proc_status = if procfs.is_ok() { "granted" } else { "denied" };
    let (uid, effective_capabilities) = procfs.as_ref().map(|raw| {
        let uid = raw.lines().find(|line| line.starts_with("Uid:")).and_then(|line| line.split_whitespace().nth(2)).unwrap_or("unknown").to_owned();
        let caps = raw.lines().find(|line| line.starts_with("CapEff:")).and_then(|line| line.split_whitespace().nth(1)).unwrap_or("unknown").to_owned();
        (uid, caps)
    }).unwrap_or_else(|_| ("unknown".to_owned(), "unknown".to_owned()));
    let sysfs = if fs::read_dir("/sys").is_ok() { "granted" } else { "denied" };
    let is_root = uid == "0";
    serde_json::json!({"schema":"systempilot.permission-diagnostics.v1","platform":"linux","account":{"effective_uid":uid,"is_root":is_root,"effective_capabilities_hex":effective_capabilities},"checks":{"procfs":{"status":proc_status,"detail":"Read-only access to /proc/self/status"},"sysfs":{"status":sysfs,"detail":"Read-only access to /sys"},"directory_access":{"status":"not_checked","detail":"Checked only after the user selects a directory"},"runtime_permissions":{"status":"not_required","detail":"Linux process access is governed by UID, capabilities, namespaces and filesystem permissions"}},"limitations":["These checks do not enumerate every path-specific ACL or mount restriction.","No privileged access is requested."]})
}

#[cfg(target_os = "windows")]
fn permission_diagnostics_json() -> serde_json::Value {
    use std::process::Command;
    let groups = Command::new("whoami.exe").args(["/groups"]).output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).into_owned());
    let integrity = groups.as_ref().map(|s| if s.contains("S-1-16-16384") {"system"} else if s.contains("S-1-16-12288") {"high"} else if s.contains("S-1-16-8192") {"medium"} else if s.contains("S-1-16-4096") {"low"} else {"unknown"}).unwrap_or("unknown");
    serde_json::json!({"schema":"systempilot.permission-diagnostics.v1","platform":"windows","account":{"token_integrity":integrity,"elevated":integrity=="high"||integrity=="system"},"checks":{"token_inspection":{"status":if integrity=="unknown" {"error"} else {"granted"},"detail":"Read-only whoami token-group inspection"},"registry_access":{"status":"not_checked","detail":"Each registry hive and key must be checked independently"},"uac":{"status":"not_checked","detail":"Token integrity is reported; no UAC prompt or elevation is attempted"},"directory_access":{"status":"not_checked","detail":"Checked only after the user selects a directory"}},"limitations":["Token integrity does not guarantee access to every resource.","No administrator elevation is requested."]})
}

#[cfg(target_os = "macos")]
fn permission_diagnostics_json() -> serde_json::Value {
    use std::process::Command;
    let uid = Command::new("id").arg("-u").output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned()).unwrap_or_else(|| "unknown".to_owned());
    let is_root = uid == "0";
    serde_json::json!({"schema":"systempilot.permission-diagnostics.v1","platform":"macos","account":{"effective_uid":uid,"is_root":is_root},"checks":{"tcc":{"status":"not_checked","detail":"TCC authorization requires app-specific public API integration"},"filesystem_access":{"status":"not_checked","detail":"Access depends on selected path and sandbox/bookmark scope"},"directory_access":{"status":"not_checked","detail":"Checked only after the user selects a directory"}},"limitations":["TCC database contents are not queried.","No privacy prompt or privilege escalation is triggered."]})
}

#[cfg(target_os = "android")]
fn permission_diagnostics_json() -> serde_json::Value {
    serde_json::json!({"schema":"systempilot.permission-diagnostics.v1","platform":"android","account":{"sandboxed":true},"checks":{"runtime_permissions":{"status":"not_required","detail":"Current read-only inventory uses the Android app sandbox and user-selected SAF grants; no additional runtime permission is required"},"storage_access_framework":{"status":"not_checked","detail":"Android folder picker, persisted read-only URI grants, direct-child metadata enumeration, nested navigation and grant revocation are implemented; physical-device validation remains pending"},"app_sandbox":{"status":"granted","detail":"Android application sandbox is enforced by the OS"}},"limitations":["A persisted SAF grant can be revoked by Android or its document provider; access is revalidated when a folder is listed.","No runtime permissions are requested by this diagnostic."]})
}

#[cfg(target_os = "ios")]
fn permission_diagnostics_json() -> serde_json::Value {
    serde_json::json!({"schema":"systempilot.permission-diagnostics.v1","platform":"ios","account":{"sandboxed":true},"checks":{"privacy_authorizations":{"status":"not_checked","detail":"Requires iOS native framework authorization APIs"},"file_access":{"status":"not_checked","detail":"Requires document picker and security-scoped resource integration"},"app_sandbox":{"status":"granted","detail":"iOS application sandbox is enforced by the OS"}},"limitations":["The Rust adapter cannot request iOS privacy permissions by itself.","No permissions are requested by this diagnostic."]})
}

#[cfg(target_arch = "wasm32")]
fn permission_diagnostics_json() -> serde_json::Value {
    serde_json::json!({"schema":"systempilot.permission-diagnostics.v1","platform":"web","checks":{"host_permissions":{"status":"unsupported","detail":"Browser sandbox does not expose arbitrary host OS permissions"}},"limitations":["Browser APIs cannot inspect native process, service, registry or TCC permissions."]})
}

#[cfg(all(not(target_arch = "wasm32"), not(any(target_os="linux",target_os="windows",target_os="macos",target_os="android",target_os="ios"))))]
fn permission_diagnostics_json() -> serde_json::Value {
    serde_json::json!({"schema":"systempilot.permission-diagnostics.v1","platform":std::env::consts::OS,"checks":{"host_permissions":{"status":"unsupported","detail":"No platform-specific permission diagnostic adapter is available"}}})
}

#[cfg(target_arch = "wasm32")]
#[derive(Clone, Copy, Default)]
struct PermissionSet;

#[cfg(target_arch = "wasm32")]
impl PermissionSet {
    fn from_json(_raw: &str) -> Self { Self }
}

fn collect_if_granted<T>(allowed: bool, collect: impl FnOnce() -> T) -> Option<T> {
    if allowed { Some(collect()) } else { None }
}

fn run_if_granted(allowed: bool, collect: impl FnOnce()) {
    if allowed { collect(); }
}

fn capacity_percent(total: u64, part: u64) -> f64 {
    if total == 0 { 0.0 } else { ((part as f64 / total as f64) * 100.0).clamp(0.0, 100.0) }
}

#[cfg(all(not(target_arch = "wasm32"), not(target_os = "ios")))]
fn snapshot_json(grants: &PermissionSet) -> String {
    use serde_json::json;
    use sysinfo::{Components, Disks, Networks, ProcessesToUpdate, System};
    let permission_diagnostics = permission_diagnostics_json();
    // Avoid refresh_all: each native data source is initialized only after its grant.
    let mut system = System::new();
    run_if_granted(grants.system_metrics || grants.cpu_core_inventory, || system.refresh_cpu_all());
    run_if_granted(grants.system_metrics, || system.refresh_memory());
    run_if_granted(grants.process_inventory, || { system.refresh_processes(ProcessesToUpdate::All, true); });
    let cpu_percent = if grants.system_metrics { system.global_cpu_usage().clamp(0.0, 100.0) } else { 0.0 };
    let memory_total_bytes = if grants.system_metrics { system.total_memory() } else { 0 };
    let memory_used_bytes = if grants.system_metrics { system.used_memory() } else { 0 };
    let memory_available_bytes = if grants.system_metrics { system.available_memory() } else { 0 };
    let swap_total_bytes = if grants.system_metrics { system.total_swap() } else { 0 };
    let swap_used_bytes = if grants.system_metrics { system.used_swap() } else { 0 };
    let virtual_memory_backing_total_bytes = memory_total_bytes.saturating_add(swap_total_bytes);
    let virtual_memory_backing_used_bytes = memory_used_bytes.saturating_add(swap_used_bytes);
    #[cfg(target_os = "linux")]
    let (memory_cached_bytes, memory_buffers_bytes, memory_committed_bytes, memory_commit_limit_bytes) = if grants.system_metrics { linux_memory_breakdown() } else { (None, None, None, None) };
    #[cfg(not(target_os = "linux"))]
    let (memory_cached_bytes, memory_buffers_bytes, memory_committed_bytes, memory_commit_limit_bytes): (Option<u64>, Option<u64>, Option<u64>, Option<u64>) = (None, None, None, None);
    #[cfg(target_os = "linux")]
    let swap_devices = if grants.system_metrics { linux_swap_devices() } else { Vec::new() };
    #[cfg(not(target_os = "linux"))]
    let swap_devices: Vec<serde_json::Value> = Vec::new();
    #[cfg(target_os = "linux")]
    let memory_pressure = if grants.system_metrics { linux_memory_pressure() } else { (None, None, None, None) };
    #[cfg(not(target_os = "linux"))]
    let memory_pressure: (Option<f64>, Option<f64>, Option<f64>, Option<u64>) = (None, None, None, None);
    let cpu_cores: Vec<_> = if grants.cpu_core_inventory { system.cpus().iter().enumerate().map(|(i,c)| json!({"index":i,"name":c.name(),"usage_percent":c.cpu_usage().clamp(0.0,100.0),"frequency_mhz":c.frequency()})).collect() } else { Vec::new() };

    let disks = collect_if_granted(grants.disk_inventory, Disks::new_with_refreshed_list);
    let disk_details: Vec<_> = disks.as_ref().map(|ds| ds.iter().map(|d| { let total=d.total_space(); let available=d.available_space(); let used=total.saturating_sub(available); json!({"name":d.name().to_string_lossy(),"mount_point":d.mount_point().to_string_lossy(),"file_system":d.file_system().to_string_lossy(),"kind":format!("{:?}",d.kind()),"is_removable":d.is_removable(),"total_bytes":total,"available_bytes":available,"used_bytes":used,"used_percent":capacity_percent(total,used),"available_percent":capacity_percent(total,available)}) }).collect()).unwrap_or_default();
    let storage_total_bytes: u64 = disks.as_ref().map(|ds| ds.iter().map(|d|d.total_space()).sum()).unwrap_or(0);
    let storage_available_bytes: u64 = disks.as_ref().map(|ds| ds.iter().map(|d|d.available_space()).sum()).unwrap_or(0);
    let storage_used_bytes=storage_total_bytes.saturating_sub(storage_available_bytes);

    let networks=collect_if_granted(grants.network_inventory, Networks::new_with_refreshed_list);
    let network_interfaces: Vec<_>=networks.as_ref().map(|ns|ns.iter().map(|(n,v)|json!({"name":n.to_owned(),"received_total_bytes":v.total_received(),"transmitted_total_bytes":v.total_transmitted()})).collect()).unwrap_or_default();
    let sensors: Vec<_>=collect_if_granted(grants.temperature_sensors, || Components::new_with_refreshed_list().iter().map(|c|json!({"label":c.label(),"temperature_celsius":c.temperature(),"max_temperature_celsius":c.max()})).collect()).unwrap_or_default();
    let mut processes: Vec<_>=collect_if_granted(grants.process_inventory, || system.processes().iter().map(|(pid,p)|json!({"pid":pid.as_u32(),"name":p.name().to_string_lossy().into_owned(),"cpu_percent":p.cpu_usage(),"memory_bytes":p.memory(),"status":format!("{:?}",p.status())})).collect()).unwrap_or_default();
    processes.sort_by(|a,b|b["cpu_percent"].as_f64().unwrap_or(0.0).partial_cmp(&a["cpu_percent"].as_f64().unwrap_or(0.0)).unwrap_or(std::cmp::Ordering::Equal));
    processes.truncate(40);

    #[cfg(target_os="linux")]
    let (batteries,gpu_devices,network_connections)=linux_hardware_and_sockets(grants.battery_inventory,grants.gpu_inventory,grants.network_connection_inventory);
    #[cfg(target_os="windows")]
    let (batteries,gpu_devices)=windows_hardware_inventory(grants.battery_inventory,grants.gpu_inventory);
    #[cfg(target_os="windows")]
    let network_connections: Vec<serde_json::Value> = Vec::new();
    #[cfg(target_os="macos")]
    let (batteries,gpu_devices)=macos_hardware_inventory(grants.battery_inventory,grants.gpu_inventory);
    #[cfg(target_os="macos")]
    let network_connections: Vec<serde_json::Value> = Vec::new();
    #[cfg(not(any(target_os="linux",target_os="windows",target_os="macos")))]
    let (batteries,gpu_devices,network_connections):(Vec<serde_json::Value>,Vec<serde_json::Value>,Vec<serde_json::Value>)=(Vec::new(),Vec::new(),Vec::new());
    #[cfg(target_os="linux")]
    let accelerator_devices = if grants.gpu_inventory { linux_accelerator_inventory() } else { Vec::new() };
    #[cfg(target_os="windows")]
    let accelerator_devices = if grants.gpu_inventory { windows_accelerator_inventory() } else { Vec::new() };
    #[cfg(target_os="macos")]
    let accelerator_devices = if grants.gpu_inventory { macos_accelerator_inventory() } else { Vec::new() };
    #[cfg(target_os="android")]
    let accelerator_devices = if grants.gpu_inventory { android_accelerator_inventory() } else { Vec::new() };
    #[cfg(not(any(target_os="linux", target_os="windows", target_os="macos", target_os="android")))]
    let accelerator_devices: Vec<serde_json::Value> = Vec::new();
    let accelerator_inventory_status = if !grants.gpu_inventory { "denied" } else if cfg!(any(target_os="linux", target_os="windows", target_os="macos", target_os="android")) { if accelerator_devices.is_empty() { "not_detected" } else { "detected" } } else { "unsupported" };
    #[cfg(target_os="linux")]
    let (services,startup_entries)=linux_services_and_startup(grants.service_inventory,grants.startup_inventory);
    #[cfg(target_os="macos")]
    let (services,startup_entries)=macos_services_and_startup(grants.service_inventory,grants.startup_inventory);
    #[cfg(target_os="windows")]
    let (services,startup_entries)=windows_services_and_startup(grants.service_inventory,grants.startup_inventory);
    #[cfg(not(any(target_os="linux",target_os="macos",target_os="windows")))]
    let (services,startup_entries):(Vec<serde_json::Value>,Vec<serde_json::Value>)=(Vec::new(),Vec::new());

    json!({"platform":std::env::consts::OS,"hostname":if grants.system_metrics {System::host_name().unwrap_or_else(||"unknown-device".to_owned())} else {"permission denied".to_owned()},
      "uptime_seconds":if grants.system_metrics {System::uptime()} else {0},"cpu_percent":cpu_percent,
      "memory_total_bytes":memory_total_bytes,"memory_used_bytes":memory_used_bytes,"memory_available_bytes":memory_available_bytes,
      "swap_total_bytes":swap_total_bytes,"swap_used_bytes":swap_used_bytes,
      "virtual_memory_backing_total_bytes":virtual_memory_backing_total_bytes,"virtual_memory_backing_used_bytes":virtual_memory_backing_used_bytes,
      "memory_cached_bytes":memory_cached_bytes,"memory_buffers_bytes":memory_buffers_bytes,
      "memory_committed_bytes":memory_committed_bytes,"memory_commit_limit_bytes":memory_commit_limit_bytes,"swap_devices":swap_devices,
      "memory_pressure_avg10_percent":memory_pressure.0,"memory_pressure_avg60_percent":memory_pressure.1,"memory_pressure_avg300_percent":memory_pressure.2,"memory_pressure_total_us":memory_pressure.3,
      "storage_total_bytes":storage_total_bytes,"storage_used_bytes":storage_used_bytes,
      "cpu_cores":cpu_cores,"disks":disk_details,"network_interfaces":network_interfaces,
      "temperature_sensors":sensors,"batteries":batteries,"gpu_devices":gpu_devices,"accelerator_devices":accelerator_devices,"accelerator_inventory_status":accelerator_inventory_status,
      "network_connections":network_connections,"services":services,"startup_entries":startup_entries,"processes":processes,"permission_diagnostics":permission_diagnostics,
      "capabilities":{"system_metrics":grants.system_metrics,"process_inventory":grants.process_inventory&&!processes.is_empty(),
      "cpu_core_inventory":grants.cpu_core_inventory&&!cpu_cores.is_empty(),"disk_inventory":grants.disk_inventory&&!disk_details.is_empty(),
      "network_inventory":grants.network_inventory&&!network_interfaces.is_empty(),"temperature_sensors":grants.temperature_sensors&&sensors.iter().any(|s|s["temperature_celsius"].is_number()),
      "battery_inventory":grants.battery_inventory&&!batteries.is_empty(),"gpu_inventory":grants.gpu_inventory&&!gpu_devices.is_empty(),"accelerator_inventory":grants.gpu_inventory && accelerator_inventory_status=="detected",
      "network_connection_inventory":grants.network_connection_inventory&&!network_connections.is_empty(),
      "service_inventory":grants.service_inventory&&!services.is_empty(),"startup_inventory":grants.startup_inventory&&!startup_entries.is_empty(),
      "process_termination":false,"service_control":false}}).to_string()
}


#[cfg(any(target_os = "android", test))]
fn android_soc_vendor(identity: &str) -> &'static str {
    let value = identity.to_ascii_lowercase();
    if (value.contains("google") && value.contains("tensor")) {
        "Google"
    } else if value.contains("qualcomm") || value.contains("snapdragon")
        || value.contains("ro.soc.manufacturer=qti") || value.contains("manufacturer=qti") {
        "Qualcomm"
    } else if value.contains("mediatek") || value.contains("dimensity") || value.contains("helio")
        || value.contains("ro.soc.manufacturer=mtk") || value.contains("manufacturer=mtk") {
        "MediaTek"
    } else if value.contains("exynos") {
        "Samsung"
    } else if value.contains("kirin") || value.contains("huawei") {
        "Huawei"
    } else {
        "Unknown"
    }
}

#[cfg(any(target_os = "android", test))]
fn classify_android_soc_accelerator(identity: &str) -> Option<(&'static str, &'static str)> {
    let value = identity.to_ascii_lowercase();
    match android_soc_vendor(identity) {
        "Google" => Some(("TPU", "Google Tensor integrated TPU capability inferred from SoC identity")),
        "Qualcomm" => Some(("DSP", "Qualcomm Hexagon DSP/AI capability inferred from SoC identity")),
        "MediaTek" => Some(("NPU", "MediaTek APU capability inferred from SoC identity")),
        "Samsung" => Some(("NPU", "Samsung Exynos NPU capability inferred from SoC identity")),
        "Huawei" => Some(("NPU", "Kirin integrated NPU capability inferred from SoC identity")),
        _ => {
            let _ = value;
            None
        }
    }
}
#[cfg(target_os = "android")]
fn android_accelerator_inventory() -> Vec<serde_json::Value> {
    use serde_json::json;
    use std::process::Command;
    let mut properties = Vec::new();
    for key in ["ro.soc.manufacturer", "ro.soc.model", "ro.board.platform", "ro.hardware"] {
        if let Ok(output) = Command::new("/system/bin/getprop").arg(key).output() {
            if output.status.success() {
                let value = String::from_utf8_lossy(&output.stdout).trim().to_owned();
                if !value.is_empty() { properties.push(format!("{key}={value}")); }
            }
        }
    }
    let identity = properties.join(" ");
    let Some((kind, detail)) = classify_android_soc_accelerator(&identity) else { return Vec::new(); };
    let vendor = android_soc_vendor(&identity);
    vec![json!({
        "kind": kind,
        "name": format!("{vendor} integrated AI accelerator (inferred from SoC identity)"),
        "vendor": vendor,
        "vendor_id": "",
        "device_id": "",
        "driver": "SoC-integrated; not enumerated",
        "interface": "Android system properties",
        "runtime_status": "not_checked",
        "runtime_detail": format!("{detail}; this query does not verify NNAPI/vendor runtime availability or actual device execution."),
        "utilization_status": "not_exposed",
        "detection_basis": "system_property_soc_inference",
        "source": identity
    })]
}

#[cfg(target_os = "macos")]
fn apple_silicon_has_integrated_neural_engine(chip_identity: &str) -> bool {
    let chip = chip_identity.to_ascii_lowercase();
    chip.contains("apple m1") || chip.contains("apple m2") || chip.contains("apple m3")
        || chip.contains("apple m4") || chip.contains("apple m5")
}

#[cfg(target_os = "macos")]
fn macos_accelerator_inventory() -> Vec<serde_json::Value> {
    use serde_json::{json, Value};
    use std::process::Command;
    let output = match Command::new("/usr/sbin/system_profiler").args(["SPHardwareDataType", "-json"]).output() {
        Ok(output) if output.status.success() => output,
        _ => return Vec::new(),
    };
    let parsed: Value = match serde_json::from_slice(&output.stdout) {
        Ok(value) => value,
        Err(_) => return Vec::new(),
    };
    fn find_chip_identity(value: &Value) -> Option<&str> {
        match value {
            Value::Object(map) => {
                for key in ["chip_type", "cpu_type", "processor_name"] {
                    if let Some(chip) = map.get(key).and_then(Value::as_str) {
                        if chip.to_ascii_lowercase().contains("apple m") { return Some(chip); }
                    }
                }
                map.values().find_map(find_chip_identity)
            }
            Value::Array(items) => items.iter().find_map(find_chip_identity),
            _ => None,
        }
    }
    let Some(chip) = find_chip_identity(&parsed) else { return Vec::new(); };
    if !apple_silicon_has_integrated_neural_engine(chip) { return Vec::new(); }
    vec![json!({
        "kind": "NPU",
        "name": "Apple Neural Engine (integrated; inferred from chip identity)",
        "vendor": "Apple",
        "vendor_id": "",
        "device_id": "",
        "driver": "integrated",
        "interface": "macOS System Profiler",
        "runtime_status": "not_checked",
        "runtime_detail": "Apple Silicon chip identity indicates an integrated Neural Engine; this query does not validate Core ML execution or expose Neural Engine utilization.",
        "utilization_status": "not_exposed",
        "detection_basis": "integrated_chip_identity_inference",
        "source": chip
    })]
}

#[cfg(any(target_os = "windows", test))]
fn classify_windows_accelerator(name: &str, driver: &str, class: &str, vendor: &str) -> Option<&'static str> {
    let haystack = format!("{name} {driver} {class} {vendor}").to_ascii_lowercase();
    if haystack.contains("edgetpu") || haystack.contains("coral") || haystack.contains("tpu") {
        Some("TPU")
    } else if haystack.contains("hexagon") || haystack.contains("dsp") {
        Some("DSP")
    } else if haystack.contains("fpga") || haystack.contains("xilinx") || haystack.contains("altera") {
        Some("FPGA")
    } else if haystack.contains("hailo") || haystack.contains("npu") || haystack.contains("neural processing")
        || haystack.contains("amdxdna") || haystack.contains("ivpu") || haystack.contains("computeaccelerator") {
        Some("NPU")
    } else if haystack.contains("vpu") || haystack.contains("movidius") {
        Some("VPU")
    } else if haystack.contains("ai accelerator") || haystack.contains("accelerator") {
        Some("AI accelerator")
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
fn windows_accelerator_inventory() -> Vec<serde_json::Value> {
    use serde_json::{json, Value};
    use std::process::Command;

    // Static PowerShell only: no user input is interpolated into this read-only PnP query.
    let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$items = Get-CimInstance -ClassName Win32_PnPEntity | Where-Object {
  $_.PNPClass -eq 'ComputeAccelerator' -or
  $_.Name -match '(?i)NPU|Neural Processing|AI Accelerator|TPU|Hailo|Coral|Hexagon|VPU|FPGA' -or
  $_.Service -match '(?i)ivpu|amdxdna|hailo|edgetpu|apex'
}
$items | Select-Object @{n='name';e={$_.Name}}, @{n='vendor';e={$_.Manufacturer}},
  @{n='device_id';e={$_.PNPDeviceID}}, @{n='driver';e={$_.Service}},
  @{n='class';e={$_.PNPClass}} | ConvertTo-Json -Compress
"#;
    let output = match Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output() {
            Ok(output) if output.status.success() => output,
            _ => return Vec::new(),
        };
    let parsed: Value = match serde_json::from_slice(&output.stdout) {
        Ok(value) => value,
        Err(_) => return Vec::new(),
    };
    let entries: Vec<Value> = match parsed {
        Value::Array(items) => items,
        object @ Value::Object(_) => vec![object],
        _ => Vec::new(),
    };
    let mut devices = Vec::new();
    for item in entries {
        let name = item["name"].as_str().unwrap_or("Unknown accelerator").trim();
        let vendor = item["vendor"].as_str().unwrap_or("Unknown vendor").trim();
        let device_id = item["device_id"].as_str().unwrap_or("").trim();
        let driver = item["driver"].as_str().unwrap_or("unknown").trim();
        let class = item["class"].as_str().unwrap_or("").trim();
        let Some(kind) = classify_windows_accelerator(name, driver, class, vendor) else { continue; };
        let extract_id = |needle: &str| -> String {
            let upper = device_id.to_ascii_uppercase();
            upper.split_once(needle).map(|(_, tail)| tail.chars().take(4).collect()).unwrap_or_default()
        };
        devices.push(json!({
            "kind": kind, "name": name, "vendor": vendor,
            "vendor_id": extract_id("VEN_"), "device_id": extract_id("DEV_"),
            "driver": if driver.is_empty() { "unknown" } else { driver },
            "interface": "Windows PnP",
            "runtime_status": "not_checked",
            "runtime_detail": "PnP discovery does not verify a compatible vendor runtime or driver stack.",
            "detection_basis": "windows_pnp_metadata",
            "utilization_status": "not_exposed",
            "source": device_id
        }));
    }
    devices
}

#[cfg(target_os = "linux")]
fn classify_linux_accelerator(vendor_id: &str, class_id: &str, driver: &str) -> Option<&'static str> {
    let vendor = vendor_id.trim().trim_start_matches("0x").to_ascii_lowercase();
    let class = class_id.trim().trim_start_matches("0x").to_ascii_lowercase();
    let driver = driver.to_ascii_lowercase();
    if vendor == "1ac1" || driver.contains("apex") || driver.contains("edgetpu") { return Some("TPU"); }
    if vendor == "1e60" || driver.contains("hailo") || driver.contains("amdxdna")
        || driver.contains("ivpu") || (class == "120000" && (vendor == "8086" || vendor == "1022")) {
        return Some("NPU");
    }
    if vendor == "17cb" || driver.contains("q6") || driver.contains("dsp") { return Some("DSP"); }
    if vendor == "10ee" || vendor == "1172" { return Some("FPGA"); }
    if class == "120000" || class.starts_with("0b") { return Some("AI accelerator"); }
    None
}

#[cfg(target_os = "linux")]
fn linux_accelerator_inventory() -> Vec<serde_json::Value> {
    use serde_json::json;
    use std::{collections::BTreeSet, fs, path::PathBuf};
    let mut devices = Vec::new();
    let mut seen = BTreeSet::new();

    let mut candidates: Vec<(PathBuf, String)> = Vec::new();
    if let Ok(entries) = fs::read_dir("/sys/bus/pci/devices") {
        for entry in entries.flatten() { candidates.push((entry.path(), "PCI".to_owned())); }
    }
    if let Ok(entries) = fs::read_dir("/sys/class/accel") {
        for entry in entries.flatten() {
            let path = entry.path();
            let device = path.join("device");
            candidates.push((if device.exists() { device } else { path }, "Linux accel class".to_owned()));
        }
    }

    for (path, interface) in candidates {
        let canonical = fs::canonicalize(&path).unwrap_or_else(|_| path.clone());
        let identity = canonical.to_string_lossy().into_owned();
        if !seen.insert(identity) { continue; }
        let vendor_id = fs::read_to_string(canonical.join("vendor")).unwrap_or_default().trim().to_owned();
        let device_id = fs::read_to_string(canonical.join("device")).unwrap_or_default().trim().to_owned();
        let class_id = fs::read_to_string(canonical.join("class")).unwrap_or_default().trim().to_owned();
        let driver = fs::read_link(canonical.join("driver")).ok()
            .and_then(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
            .unwrap_or_else(|| "unknown".to_owned());
        let Some(kind) = classify_linux_accelerator(&vendor_id, &class_id, &driver) else { continue; };
        let vendor = match vendor_id.trim_start_matches("0x").to_ascii_lowercase().as_str() {
            "1ac1" => "Google Coral",
            "1e60" => "Hailo",
            "8086" => "Intel",
            "1022" => "AMD",
            "17cb" => "Qualcomm",
            "10ee" => "AMD Xilinx",
            "1172" => "Intel FPGA",
            _ => "Unknown vendor",
        };
        let name = format!("{} {} ({})", vendor, kind, canonical.file_name().unwrap_or_default().to_string_lossy());
        devices.push(json!({
            "kind": kind, "name": name, "vendor": vendor,
            "vendor_id": vendor_id, "device_id": device_id,
            "driver": driver, "interface": interface,
            "runtime_status": "not_checked",
            "runtime_detail": "Device discovery does not verify a compatible vendor runtime or driver stack.",
            "detection_basis": "os_device_inventory",
            "utilization_status": "not_exposed",
            "source": canonical.to_string_lossy()
        }));
    }
    devices
}



#[cfg(any(target_os = "windows", test))]
fn windows_hardware_query_script(allow_battery: bool, allow_gpu: bool) -> String {
    let battery_query = if allow_battery {
        r#"$batteries = @(Get-CimInstance -ClassName Win32_Battery | ForEach-Object {
  [pscustomobject]@{ name=$_.Name; capacity_percent=$_.EstimatedChargeRemaining; status=$(if ($_.BatteryStatus -eq 3) {'Fully charged'} elseif ($_.BatteryStatus -ge 6 -and $_.BatteryStatus -le 9) {'Charging'} else {'Unknown'}) }
})"#
    } else { "$batteries = @()" };
    let gpu_query = if allow_gpu {
        r#"$gpus = @(Get-CimInstance -ClassName Win32_VideoController | ForEach-Object {
  [pscustomobject]@{ name=$_.Name; vendor=$_.AdapterCompatibility; pnp_id=$_.PNPDeviceID; vram_bytes=$_.AdapterRAM; driver_version=$_.DriverVersion }
})"#
    } else { "$gpus = @()" };
    format!(r#"
$ErrorActionPreference = 'SilentlyContinue'
{battery_query}
{gpu_query}
[pscustomobject]@{{ batteries=$batteries; gpus=$gpus }} | ConvertTo-Json -Depth 4 -Compress
"#)
}

#[cfg(target_os = "windows")]
fn windows_hardware_inventory(allow_battery: bool, allow_gpu: bool) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::Value;
    use std::process::Command;
    if !allow_battery && !allow_gpu { return (Vec::new(), Vec::new()); }
    let script = windows_hardware_query_script(allow_battery, allow_gpu);
    let output = match Command::new("powershell.exe").arg("-NoProfile").arg("-NonInteractive").arg("-Command").arg(script).output() {
        Ok(output) if output.status.success() => output,
        _ => return (Vec::new(), Vec::new()),
    };
    let parsed: Value = match serde_json::from_slice(&output.stdout) { Ok(value) => value, Err(_) => return (Vec::new(), Vec::new()) };
    parse_windows_hardware_payload(&parsed, allow_battery, allow_gpu)
}

#[cfg(any(target_os = "windows", test))]
fn parse_windows_hardware_payload(parsed: &serde_json::Value, allow_battery: bool, allow_gpu: bool) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::json;
    let mut batteries = Vec::new();
    let mut gpus = Vec::new();
    if allow_battery {
        if let Some(items) = parsed.get("batteries").and_then(serde_json::Value::as_array) {
            for item in items {
                let name = item["name"].as_str().unwrap_or("Battery").trim();
                let capacity = item["capacity_percent"].as_u64().filter(|v| *v <= 100);
                let status = item["status"].as_str().unwrap_or("Unknown");
                batteries.push(json!({"name":name,"capacity_percent":capacity,"status":status}));
            }
        }
    }
    if allow_gpu {
        if let Some(items) = parsed.get("gpus").and_then(serde_json::Value::as_array) {
            for item in items {
                let name = item["name"].as_str().unwrap_or("Unknown GPU").trim();
                let vendor = item["vendor"].as_str().unwrap_or("Unknown").trim();
                let pnp = item["pnp_id"].as_str().unwrap_or("");
                let upper = pnp.to_ascii_uppercase();
                let extract = |needle: &str| upper.split_once(needle).map(|(_, tail)| tail.chars().take(4).collect::<String>()).unwrap_or_default();
                let vram = item["vram_bytes"].as_u64().filter(|v| *v > 0);
                gpus.push(json!({"name":name,"vendor_id":extract("VEN_"),"device_id":extract("DEV_"),"vram_bytes":vram,"vram_used_bytes":null,"vram_free_bytes":null,"shared_memory_total_bytes":null,"shared_memory_used_bytes":null,"memory_type":if vram.is_some() {"reported_adapter_memory"} else {"not_exposed"},"memory_usage_status":"not_exposed","vendor":vendor,"driver_version":item["driver_version"].as_str().unwrap_or("unknown")}));
            }
        }
    }
    (batteries, gpus)
}

#[cfg(target_os = "macos")]
fn macos_hardware_inventory(allow_battery: bool, allow_gpu: bool) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use std::process::Command;
    let batteries = if allow_battery {
        let output = Command::new("/usr/bin/pmset").args(["-g", "batt"]).output().ok().filter(|o| o.status.success());
        output.map(|o| parse_macos_battery_output(&String::from_utf8_lossy(&o.stdout))).unwrap_or_default()
    } else { Vec::new() };
    let gpus = if allow_gpu {
        let output = Command::new("/usr/sbin/system_profiler").args(["SPDisplaysDataType", "-json"]).output().ok().filter(|o| o.status.success());
        output.and_then(|o| serde_json::from_slice::<serde_json::Value>(&o.stdout).ok()).map(|v| parse_macos_gpu_payload(&v)).unwrap_or_default()
    } else { Vec::new() };
    (batteries, gpus)
}

#[cfg(any(target_os = "macos", test))]
fn parse_macos_battery_output(raw: &str) -> Vec<serde_json::Value> {
    use serde_json::json;
    raw.lines().filter(|line| line.contains('%')).filter_map(|line| {
        let percent_text = line.split('%').next()?.rsplit(|c: char| !c.is_ascii_digit()).next()?;
        let capacity = percent_text.parse::<u8>().ok().filter(|v| *v <= 100)?;
        let lower = line.to_ascii_lowercase();
        let status = if lower.contains("discharging") { "Discharging" } else if lower.contains("charging") { "Charging" } else if lower.contains("charged") { "Fully charged" } else { "Unknown" };
        let name = line.split_whitespace().next().unwrap_or("Internal battery");
        Some(json!({"name":name,"capacity_percent":capacity,"status":status}))
    }).collect()
}

#[cfg(any(target_os = "macos", test))]
fn parse_macos_gpu_payload(value: &serde_json::Value) -> Vec<serde_json::Value> {
    use serde_json::{json, Value};
    fn parse_memory_size(raw: &str) -> Option<u64> {
        let lower = raw.to_ascii_lowercase();
        let number = lower.split_whitespace().next()?.parse::<f64>().ok()?;
        let multiplier = if lower.contains("tb") { 1024_f64.powi(4) } else if lower.contains("gb") { 1024_f64.powi(3) } else if lower.contains("mb") { 1024_f64.powi(2) } else { return None; };
        Some((number * multiplier) as u64)
    }
    fn visit(value: &Value, output: &mut Vec<Value>) {
        match value {
            Value::Object(map) => {
                let model = map.get("sppci_model").or_else(|| map.get("spdisplays_name")).and_then(Value::as_str);
                if let Some(name) = model {
                    let vendor = map.get("spdisplays_vendor").and_then(Value::as_str).unwrap_or("Apple/Unknown");
                    let vram_text = map.get("spdisplays_vram").and_then(Value::as_str).unwrap_or("");
                    let vram = parse_memory_size(vram_text);
                    let lower_vram = vram_text.to_ascii_lowercase();
                    let memory_type = if lower_vram.contains("dynamic") || lower_vram.contains("shared") { "shared_or_dynamic" } else if vram.is_some() { "reported_adapter_memory" } else { "not_exposed" };
                    output.push(json!({"name":name,"vendor_id":vendor,"device_id":"","vram_bytes":vram,"vram_used_bytes":null,"vram_free_bytes":null,"shared_memory_total_bytes":null,"shared_memory_used_bytes":null,"memory_type":memory_type,"memory_usage_status":"not_exposed"}));
                }
                for child in map.values() { visit(child, output); }
            }
            Value::Array(items) => for child in items { visit(child, output); },
            _ => {}
        }
    }
    let mut output = Vec::new();
    visit(value, &mut output);
    output.sort_by(|a,b| a["name"].as_str().cmp(&b["name"].as_str()));
    output.dedup_by(|a,b| a["name"] == b["name"]);
    output
}

#[cfg(target_os = "linux")]
fn linux_memory_breakdown() -> (Option<u64>, Option<u64>, Option<u64>, Option<u64>) {
    let Ok(raw) = std::fs::read_to_string("/proc/meminfo") else { return (None, None, None, None); };
    parse_linux_memory_breakdown(&raw)
}

#[cfg(any(target_os = "linux", test))]
fn parse_linux_memory_breakdown(raw: &str) -> (Option<u64>, Option<u64>, Option<u64>, Option<u64>) {
    let mut cached_kib = None;
    let mut buffers_kib = None;
    let mut committed_kib = None;
    let mut commit_limit_kib = None;
    for line in raw.lines() {
        let mut fields = line.split_whitespace();
        let Some(key) = fields.next() else { continue; };
        let Some(value) = fields.next().and_then(|v| v.parse::<u64>().ok()) else { continue; };
        match key {
            "Cached:" => cached_kib = Some(value),
            "Buffers:" => buffers_kib = Some(value),
            "Committed_AS:" => committed_kib = Some(value),
            "CommitLimit:" => commit_limit_kib = Some(value),
            _ => {}
        }
    }
    let to_bytes = |value: Option<u64>| value.map(|v| v.saturating_mul(1024));
    (to_bytes(cached_kib), to_bytes(buffers_kib), to_bytes(committed_kib), to_bytes(commit_limit_kib))
}

#[cfg(target_os = "linux")]
fn linux_memory_pressure() -> (Option<f64>, Option<f64>, Option<f64>, Option<u64>) {
    let Ok(raw) = std::fs::read_to_string("/proc/pressure/memory") else { return (None, None, None, None); };
    parse_linux_memory_pressure(&raw)
}

#[cfg(any(target_os = "linux", test))]
fn parse_linux_memory_pressure(raw: &str) -> (Option<f64>, Option<f64>, Option<f64>, Option<u64>) {
    let Some(line) = raw.lines().find(|line| line.starts_with("some ")) else { return (None, None, None, None); };
    let mut avg10 = None;
    let mut avg60 = None;
    let mut avg300 = None;
    let mut total = None;
    for field in line.split_whitespace().skip(1) {
        let Some((key, value)) = field.split_once('=') else { continue; };
        match key {
            "avg10" => avg10 = value.parse::<f64>().ok().filter(|v| v.is_finite() && (0.0..=100.0).contains(v)),
            "avg60" => avg60 = value.parse::<f64>().ok().filter(|v| v.is_finite() && (0.0..=100.0).contains(v)),
            "avg300" => avg300 = value.parse::<f64>().ok().filter(|v| v.is_finite() && (0.0..=100.0).contains(v)),
            "total" => total = value.parse::<u64>().ok(),
            _ => {}
        }
    }
    (avg10, avg60, avg300, total)
}

#[cfg(target_os = "linux")]
fn linux_swap_devices() -> Vec<serde_json::Value> {
    use serde_json::json;
    let Ok(raw) = std::fs::read_to_string("/proc/swaps") else { return Vec::new(); };
    raw.lines().skip(1).take(32).filter_map(|line| {
        let fields: Vec<_> = line.split_whitespace().collect();
        if fields.len() < 5 { return None; }
        let size_kib = fields[2].parse::<u64>().ok()?;
        let used_kib = fields[3].parse::<u64>().ok()?;
        Some(json!({
            "name": fields[0], "kind": fields[1],
            "total_bytes": size_kib.saturating_mul(1024),
            "used_bytes": used_kib.saturating_mul(1024),
            "priority": fields[4].parse::<i32>().ok()
        }))
    }).collect()
}

#[cfg(target_os = "linux")]
fn linux_hardware_and_sockets(allow_battery: bool, allow_gpu: bool, allow_connections: bool) -> (Vec<serde_json::Value>, Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::json;
    use std::{fs, path::Path};
    let mut batteries = Vec::new();
    if allow_battery {
        if let Ok(entries) = fs::read_dir("/sys/class/power_supply") {
            for entry in entries.flatten() {
                let path = entry.path();
                if fs::read_to_string(path.join("type")).unwrap_or_default().trim() != "Battery" { continue; }
                let capacity = fs::read_to_string(path.join("capacity")).ok().and_then(|v| v.trim().parse::<u8>().ok()).filter(|v| *v <= 100);
                let status = fs::read_to_string(path.join("status")).unwrap_or_else(|_| "Unknown".into());
                batteries.push(json!({"name":entry.file_name().to_string_lossy(),"capacity_percent":capacity,"status":status.trim()}));
            }
        }
    }
    let mut gpu_devices = Vec::new();
    if allow_gpu {
        if let Ok(entries) = fs::read_dir("/sys/class/drm") {
            for entry in entries.flatten() {
                let name=entry.file_name().to_string_lossy().into_owned();
                if !name.starts_with("card") || name.contains('-') || !name[4..].chars().all(|c|c.is_ascii_digit()) {continue;}
                let device=entry.path().join("device");
                if !Path::new(&device).exists(){continue;}
                let vendor=fs::read_to_string(device.join("vendor")).unwrap_or_default();
                let id=fs::read_to_string(device.join("device")).unwrap_or_default();
                let vram=fs::read_to_string(device.join("mem_info_vram_total")).ok().and_then(|v|v.trim().parse::<u64>().ok()).filter(|v| *v > 0);
                let vram_used=fs::read_to_string(device.join("mem_info_vram_used")).ok().and_then(|v|v.trim().parse::<u64>().ok()).filter(|v| *v > 0);
                let vram_free=match (vram, vram_used) { (Some(total), Some(used)) => Some(total.saturating_sub(used)), _ => None };
                gpu_devices.push(json!({"name":name,"vendor_id":vendor.trim(),"device_id":id.trim(),"vram_bytes":vram,"vram_used_bytes":vram_used,"vram_free_bytes":vram_free,
                    "shared_memory_total_bytes":fs::read_to_string(device.join("mem_info_gtt_total")).ok().and_then(|v|v.trim().parse::<u64>().ok()),
                    "shared_memory_used_bytes":fs::read_to_string(device.join("mem_info_gtt_used")).ok().and_then(|v|v.trim().parse::<u64>().ok()),
                    "memory_type":if vram.is_some() {"dedicated"} else {"shared_or_not_exposed"},"memory_usage_status":if vram_used.is_some() {"reported"} else {"not_exposed"}}));
            }
        }
    }
    fn endpoint(value:&str,ipv6:bool)->String {
        let mut parts=value.split(':');let address=parts.next().unwrap_or("");let port=parts.next().unwrap_or("");
        let port=u16::from_str_radix(port,16).map(|p|p.to_string()).unwrap_or_else(|_|port.to_owned());
        if ipv6{return format!("{}:{}",address,port);}
        let ip=u32::from_str_radix(address,16).map(u32::from_le).map(std::net::Ipv4Addr::from).map(|ip|ip.to_string()).unwrap_or_else(|_|address.to_owned());
        format!("{}:{}",ip,port)
    }
    let mut connections=Vec::new();
    if allow_connections {
        for (file,protocol,ipv6) in [("/proc/net/tcp","tcp",false),("/proc/net/tcp6","tcp",true),("/proc/net/udp","udp",false),("/proc/net/udp6","udp",true)] {
            let Ok(contents)=fs::read_to_string(file) else {continue;};
            for line in contents.lines().skip(1).take(200usize.saturating_sub(connections.len())) {
                let fields:Vec<&str>=line.split_whitespace().collect();if fields.len()<4{continue;}
                let state=match fields[3]{"01"=>"ESTABLISHED","02"=>"SYN_SENT","03"=>"SYN_RECV","06"=>"TIME_WAIT","07"=>"CLOSE","0A"=>"LISTEN",_=>"OTHER"};
                connections.push(json!({"protocol":protocol,"local_address":endpoint(fields[1],ipv6),"remote_address":endpoint(fields[2],ipv6),"state":state}));
            }
        }
    }
    (batteries,gpu_devices,connections)
}

#[cfg(target_os = "linux")]
fn linux_services_and_startup(allow_services: bool, allow_startup: bool) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::json;
    use std::{collections::BTreeSet,fs,path::PathBuf};
    let mut services=Vec::new();
    if allow_services {
        let mut paths=BTreeSet::new();
        for root in ["/etc/systemd/system","/usr/lib/systemd/system","/lib/systemd/system","/run/systemd/system"] {
            if let Ok(entries)=fs::read_dir(root){for entry in entries.flatten().take(1000){let path=entry.path();if path.extension().and_then(|v|v.to_str())==Some("service"){paths.insert(path);}}}
        }
        services=paths.iter().take(250).map(|path|json!({"name":path.file_name().unwrap_or_default().to_string_lossy(),"source":path.to_string_lossy(),"state":"Unit file present; runtime state not queried"})).collect();
    }
    let mut startup=Vec::new();
    if allow_startup {
        let mut roots=Vec::new();if let Some(home)=std::env::var_os("HOME"){roots.push((PathBuf::from(home).join(".config/autostart"),"user"));}
        roots.push((PathBuf::from("/etc/xdg/autostart"),"system"));
        for (root,scope) in roots {if let Ok(entries)=fs::read_dir(&root){for entry in entries.flatten().take(500usize.saturating_sub(startup.len())){
            let path=entry.path();if path.extension().and_then(|v|v.to_str())!=Some("desktop"){continue;}
            let content=fs::read_to_string(&path).unwrap_or_default();let mut name=path.file_stem().unwrap_or_default().to_string_lossy().into_owned();let mut hidden=false;
            for line in content.lines(){if let Some(value)=line.strip_prefix("Name="){name=value.trim().to_owned();}if line.trim()=="Hidden=true"{hidden=true;}}
            startup.push(json!({"name":name,"source":format!("{} · {}",scope,path.display()),"enabled":!hidden}));
        }}}
    }
    (services,startup)
}

#[cfg(target_os = "macos")]
fn macos_services_and_startup(allow_services: bool, allow_startup: bool) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::json;
    use std::{collections::HashMap,fs,path::PathBuf,process::Command};
    let mut services=Vec::new();
    if allow_services {
        let output=Command::new("launchctl").arg("list").output().ok();let mut loaded=HashMap::<String,String>::new();
        if let Some(output)=output.filter(|o|o.status.success()){for line in String::from_utf8_lossy(&output.stdout).lines().skip(1).take(2000){
            let fields:Vec<_>=line.split_whitespace().collect();if fields.len()>=3{loaded.insert(fields[2].to_owned(),format!("Loaded (PID {}, status {})",fields[0],fields[1]));}
        }}
        services=loaded.iter().take(500).map(|(label,state)|json!({"name":label,"source":"launchctl","state":state})).collect();
    }
    let mut startup=Vec::new();
    if allow_startup {
        let mut roots=vec![(PathBuf::from("/System/Library/LaunchAgents"),"system agent"),(PathBuf::from("/Library/LaunchAgents"),"shared agent"),(PathBuf::from("/Library/LaunchDaemons"),"daemon")];
        if let Some(home)=std::env::var_os("HOME"){roots.push((PathBuf::from(home).join("Library/LaunchAgents"),"user agent"));}
        for (root,scope) in roots {if let Ok(entries)=fs::read_dir(&root){for entry in entries.flatten().take(500usize.saturating_sub(startup.len())){
            let path=entry.path();if path.extension().and_then(|v|v.to_str())!=Some("plist"){continue;}
            let content=fs::read_to_string(&path).unwrap_or_default();let label=content.split("<key>Label</key>").nth(1).and_then(|tail|tail.split("<string>").nth(1)).and_then(|tail|tail.split("</string>").next()).map(str::trim).filter(|v|!v.is_empty()).unwrap_or_else(||path.file_stem().and_then(|v|v.to_str()).unwrap_or("Unknown"));
            startup.push(json!({"name":label,"source":format!("{} · {}",scope,path.display()),"enabled":true}));
        }}}
    }
    (services,startup)
}

#[cfg(target_os = "windows")]
fn windows_services_and_startup(allow_services: bool, allow_startup: bool) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::json;
    use std::process::Command;
    let mut services=Vec::new();
    if allow_services {
        if let Ok(output)=Command::new("sc.exe").args(["query","type=","service","state=","all"]).output(){if output.status.success(){
            let mut name:Option<String>=None;let mut state=String::from("State unavailable");
            for line in String::from_utf8_lossy(&output.stdout).lines(){let Some((key,value))=line.split_once(':')else{continue;};match key.trim(){
                "SERVICE_NAME"=>{if let Some(previous)=name.replace(value.trim().to_owned()){services.push(json!({"name":previous,"source":"Windows Service Control Manager","state":state}));}state=String::from("State unavailable");}
                "STATE"=>state=value.trim().to_owned(),_=>{}
            }}
            if let Some(last)=name{services.push(json!({"name":last,"source":"Windows Service Control Manager","state":state}));}
        }}
        services.truncate(500);
    }
    let mut startup=Vec::new();
    if allow_startup {
        for key in ["HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run","HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run","HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run"] {
            if let Ok(output)=Command::new("reg.exe").args(["query",key]).output(){if !output.status.success(){continue;}
                for line in String::from_utf8_lossy(&output.stdout).lines().skip(1){let fields:Vec<_>=line.split_whitespace().collect();if fields.len()>=3&&startup.len()<500{startup.push(json!({"name":fields[0],"source":format!("{} ({})",key,fields[1]),"enabled":true}));}}
            }
        }
    }
    (services,startup)
}



fn directory_entries_with_permission(path: String, allowed: bool) -> String {
    if !allowed {
        return serde_json::json!({
            "supported": true, "path": path, "parent_path": null,
            "entries": [], "truncated": false,
            "error": "Permission denied: directory_analysis"
        }).to_string();
    }
    directory_entries_json(path)
}

#[cfg(not(target_arch = "wasm32"))]
fn directory_entries_json(raw_path: String) -> String {
    use serde_json::json;
    use std::{fs, path::PathBuf};
    const MAX_CHILDREN: usize = 200;
    let requested = raw_path.trim();
    if requested.is_empty() {
        return json!({"supported":true,"path":"","parent_path":null,"entries":[],"truncated":false,"error":"A directory path is required"}).to_string();
    }
    let root = match fs::canonicalize(requested) {
        Ok(path) => path,
        Err(error) => return json!({"supported":true,"path":requested,"parent_path":null,"entries":[],"truncated":false,"error":format!("Cannot open directory: {error}")}).to_string(),
    };
    if !root.is_dir() {
        return json!({"supported":true,"path":root.to_string_lossy(),"parent_path":null,"entries":[],"truncated":false,"error":"The selected path is not a directory"}).to_string();
    }
    let mut entries = Vec::new();
    let mut truncated = false;
    let iterator = match fs::read_dir(&root) {
        Ok(iterator) => iterator,
        Err(error) => return json!({"supported":true,"path":root.to_string_lossy(),"parent_path":root.parent().map(|p|p.to_string_lossy().to_string()),"entries":[],"truncated":false,"error":format!("Cannot list directory: {error}")}).to_string(),
    };
    for item in iterator {
        let entry = match item { Ok(entry) => entry, Err(_) => continue };
        let path: PathBuf = entry.path();
        let kind = match entry.file_type() { Ok(kind) => kind, Err(_) => continue };
        if kind.is_symlink() { continue; }
        let metadata = match fs::symlink_metadata(&path) { Ok(metadata) => metadata, Err(_) => continue };
        let (kind_name, size) = if kind.is_dir() {
            ("directory", None)
        } else if kind.is_file() {
            ("file", Some(metadata.len()))
        } else {
            ("other", None)
        };
        entries.push(json!({
            "name": entry.file_name().to_string_lossy(),
            "path": path.to_string_lossy(),
            "kind": kind_name,
            "size_bytes": size
        }));
        if entries.len() > MAX_CHILDREN {
            entries.pop();
            truncated = true;
            break;
        }
    }
    entries.sort_by(|a,b| {
        let a_dir = a["kind"] == "directory";
        let b_dir = b["kind"] == "directory";
        b_dir.cmp(&a_dir).then_with(|| a["name"].as_str().unwrap_or("").to_lowercase().cmp(&b["name"].as_str().unwrap_or("").to_lowercase()))
    });
    let parent = root.parent().filter(|p| *p != root).map(|p| p.to_string_lossy().to_string());
    json!({"supported":true,"path":root.to_string_lossy(),"parent_path":parent,"entries":entries,"truncated":truncated,"max_children":MAX_CHILDREN,"follows_symlinks":false,"reads_file_contents":false}).to_string()
}

#[cfg(target_arch = "wasm32")]
fn directory_entries_json(path: String) -> String {
    serde_json::json!({"supported":false,"path":path,"parent_path":null,"entries":[],"truncated":false,"error":"Native file listing is unavailable in browser/WASM mode"}).to_string()
}

fn directory_usage_with_permission(path: String, allowed: bool) -> String {
    if !allowed {
        return serde_json::json!({
            "supported": true, "path": path, "total_bytes": 0,
            "file_count": 0, "directory_count": 0, "truncated": false,
            "error": "Permission denied: directory_analysis"
        }).to_string();
    }
    directory_usage_json(path)
}

#[cfg(not(target_arch = "wasm32"))]
fn directory_usage_json(raw_path: String) -> String {
    use serde_json::json;
    use std::{fs, path::PathBuf};
    let requested = raw_path.trim();
    if requested.is_empty() {
        return json!({"supported": true, "path": "", "total_bytes": 0, "file_count": 0, "directory_count": 0, "truncated": false, "error": "A directory path is required"}).to_string();
    }
    let root = match fs::canonicalize(requested) {
        Ok(path) => path,
        Err(error) => return json!({"supported": true, "path": requested, "total_bytes": 0, "file_count": 0, "directory_count": 0, "truncated": false, "error": format!("Cannot open directory: {error}")}).to_string(),
    };
    if !root.is_dir() {
        return json!({"supported": true, "path": root.to_string_lossy(), "total_bytes": 0, "file_count": 0, "directory_count": 0, "truncated": false, "error": "The selected path is not a directory"}).to_string();
    }
    let mut stack: Vec<(PathBuf, usize)> = vec![(root.clone(), 0)];
    let mut total_bytes: u64 = 0;
    let mut file_count: u64 = 0;
    let mut directory_count: u64 = 0;
    let mut visited: usize = 0;
    let mut truncated = false;
    const MAX_ENTRIES: usize = 5000;
    const MAX_DEPTH: usize = 5;
    while let Some((directory, depth)) = stack.pop() {
        let entries = match fs::read_dir(&directory) { Ok(entries) => entries, Err(_) => continue };
        for entry in entries.flatten() {
            visited += 1;
            if visited > MAX_ENTRIES { truncated = true; break; }
            let path = entry.path();
            let kind = match entry.file_type() { Ok(kind) => kind, Err(_) => continue };
            if kind.is_symlink() { continue; }
            if kind.is_dir() {
                directory_count += 1;
                if depth < MAX_DEPTH { stack.push((path, depth + 1)); } else { truncated = true; }
            } else if kind.is_file() {
                file_count += 1;
                if let Ok(metadata) = entry.metadata() { total_bytes = total_bytes.saturating_add(metadata.len()); }
            }
        }
        if truncated { break; }
    }
    json!({"supported": true, "path": root.to_string_lossy(), "total_bytes": total_bytes,
        "file_count": file_count, "directory_count": directory_count, "truncated": truncated,
        "max_entries": MAX_ENTRIES, "max_depth": MAX_DEPTH, "follows_symlinks": false}).to_string()
}

#[cfg(target_arch = "wasm32")]
fn directory_usage_json(path: String) -> String {
    serde_json::json!({"supported": false, "path": path, "total_bytes": 0, "file_count": 0,
        "directory_count": 0, "truncated": false, "error": "Directory analysis is currently implemented only for Linux"}).to_string()
}


#[cfg(target_os = "ios")]
fn snapshot_json(_grants: &PermissionSet) -> String {
    serde_json::json!({
        "platform": "ios", "hostname": "permission denied", "uptime_seconds": 0,
        "cpu_percent": 0, "memory_total_bytes": 0, "memory_used_bytes": 0,
        "storage_total_bytes": 0, "storage_used_bytes": 0, "cpu_cores": [], "disks": [],
        "network_interfaces": [], "temperature_sensors": [], "batteries": [],
        "gpu_devices": [], "accelerator_devices": [], "accelerator_inventory_status": "unsupported",
        "network_connections": [], "services": [], "startup_entries": [], "processes": [],
        "permission_diagnostics": permission_diagnostics_json(),
        "capabilities": {"system_metrics": false, "process_inventory": false, "process_termination": false,
            "service_control": false, "cpu_core_inventory": false, "disk_inventory": false,
            "network_inventory": false, "temperature_sensors": false, "battery_inventory": false,
            "gpu_inventory": false, "accelerator_inventory": false, "network_connection_inventory": false,
            "service_inventory": false, "startup_inventory": false}
    }).to_string()
}

#[cfg(target_arch = "wasm32")]
fn snapshot_json(_grants: &PermissionSet) -> String {
    serde_json::json!({
        "platform": "web", "hostname": "browser-sandbox", "uptime_seconds": 0,
        "cpu_percent": 0, "memory_total_bytes": 0, "memory_used_bytes": 0,
        "storage_total_bytes": 0, "storage_used_bytes": 0, "cpu_cores": [], "disks": [],
        "network_interfaces": [], "temperature_sensors": [], "batteries": [],
        "gpu_devices": [], "accelerator_devices": [], "accelerator_inventory_status": "unsupported", "network_connections": [], "services": [], "startup_entries": [], "processes": [], "permission_diagnostics":permission_diagnostics_json(),
        "capabilities": {"system_metrics": false, "process_inventory": false, "cpu_core_inventory": false,
            "disk_inventory": false, "network_inventory": false, "temperature_sensors": false,
            "battery_inventory": false, "gpu_inventory": false, "accelerator_inventory": false, "network_connection_inventory": false,
            "service_inventory": false, "startup_inventory": false,
            "process_termination": false, "service_control": false}
    }).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn disk_capacity_percent_handles_zero_and_bounds_values() {
        assert_eq!(capacity_percent(0, 0), 0.0);
        assert_eq!(capacity_percent(100, 25), 25.0);
        assert_eq!(capacity_percent(100, 125), 100.0);
    }

    #[test]
    fn snapshot_is_valid_json_and_declares_read_only_capabilities() {
        let value: serde_json::Value = serde_json::from_str(&snapshot_json(&PermissionSet::default())).expect("valid JSON");
        assert!(value.get("platform").is_some());
        assert!(value.get("permission_diagnostics").is_some());
        assert_eq!(value["capabilities"]["process_termination"], false);
        assert_eq!(value["capabilities"]["service_control"], false);
        for field in ["batteries", "gpu_devices", "accelerator_devices", "accelerator_inventory_status", "network_connections", "services", "startup_entries"] {
            assert!(value.get(field).is_some(), "missing {field}");
        }
    }


    #[test]
    fn windows_hardware_queries_are_individually_permission_gated() {
        let neither = windows_hardware_query_script(false, false);
        assert!(!neither.contains("Win32_Battery"));
        assert!(!neither.contains("Win32_VideoController"));
        let battery_only = windows_hardware_query_script(true, false);
        assert!(battery_only.contains("Win32_Battery"));
        assert!(!battery_only.contains("Win32_VideoController"));
        let gpu_only = windows_hardware_query_script(false, true);
        assert!(!gpu_only.contains("Win32_Battery"));
        assert!(gpu_only.contains("Win32_VideoController"));
    }

    #[test]
    fn windows_hardware_parser_respects_each_permission_grant() {
        let fixture = serde_json::json!({
            "batteries":[{"name":"Battery","capacity_percent":87,"status":"Charging"}],
            "gpus":[{"name":"Example GPU","vendor":"Example","pnp_id":"PCI\\\\VEN_1234&DEV_ABCD","vram_bytes":4096,"driver_version":"1.2"}]
        });
        let (batteries, gpus) = parse_windows_hardware_payload(&fixture, true, true);
        assert_eq!(batteries.len(), 1);
        assert_eq!(batteries[0]["capacity_percent"], 87);
        assert_eq!(gpus.len(), 1);
        assert_eq!(gpus[0]["vendor_id"], "1234");
        assert_eq!(gpus[0]["device_id"], "ABCD");
        let (denied_batteries, denied_gpus) = parse_windows_hardware_payload(&fixture, false, false);
        assert!(denied_batteries.is_empty());
        assert!(denied_gpus.is_empty());
    }

    #[test]
    fn macos_battery_parser_extracts_capacity_and_state() {
        let rows = parse_macos_battery_output("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1) 83%; discharging; 4:21 remaining");
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["capacity_percent"], 83);
        assert_eq!(rows[0]["status"], "Discharging");
    }

    #[test]
    fn macos_gpu_parser_handles_system_profiler_inventory() {
        let fixture = serde_json::json!({"SPDisplaysDataType":[{"sppci_model":"Example Integrated GPU","spdisplays_vendor":"Example","spdisplays_vram":"8 GB"}]});
        let rows = parse_macos_gpu_payload(&fixture);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["name"], "Example Integrated GPU");
        assert!(rows[0]["vram_bytes"].as_u64().unwrap() > 0);
    }

    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn native_snapshot_has_resource_and_inventory_fields() {
        let value: serde_json::Value = serde_json::from_str(&snapshot_json(&PermissionSet::default())).expect("valid JSON");
        for field in ["cpu_percent", "memory_total_bytes", "processes", "cpu_cores", "disks",
            "network_interfaces", "temperature_sensors", "batteries", "gpu_devices", "accelerator_devices", "network_connections", "services", "startup_entries"] {
            assert!(value.get(field).is_some(), "missing {field}");
        }
        assert!(value["processes"].is_array());
        assert!(value["disks"].is_array());
        assert!(value["network_interfaces"].is_array());
    }
}

#[cfg(test)]
mod directory_tests {
    use super::*;

    #[test]
    fn directory_scan_denies_access_before_resolving_the_requested_path() {
        let value: serde_json::Value = serde_json::from_str(
            &directory_usage_with_permission("/a/path/that/must/not/be/read".into(), false)
        ).unwrap();
        assert_eq!(value["supported"], true);
        assert_eq!(value["error"], "Permission denied: directory_analysis");
        assert_eq!(value["total_bytes"], 0);
        assert_eq!(value["file_count"], 0);
    }


    #[test]
    fn file_listing_denies_before_resolving_the_requested_path() {
        let value: serde_json::Value = serde_json::from_str(
            &directory_entries_with_permission("/must/not/be/resolved".into(), false)
        ).unwrap();
        assert_eq!(value["error"], "Permission denied: directory_analysis");
        assert_eq!(value["entries"].as_array().unwrap().len(), 0);
    }

    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn file_listing_returns_direct_children_and_skips_symlinks() {
        use std::{fs, path::PathBuf};
        let root: PathBuf = std::env::temp_dir().join(format!("systempilot-listing-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("Folder")).unwrap();
        fs::write(root.join("note.txt"), b"hello").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(root.join("note.txt"), root.join("linked-note")).unwrap();
        let value: serde_json::Value = serde_json::from_str(
            &directory_entries_with_permission(root.to_string_lossy().to_string(), true)
        ).unwrap();
        assert_eq!(value["supported"], true);
        assert!(value["entries"].as_array().unwrap().iter().any(|entry| entry["name"] == "Folder" && entry["kind"] == "directory"));
        assert!(value["entries"].as_array().unwrap().iter().any(|entry| entry["name"] == "note.txt" && entry["size_bytes"] == 5));
        #[cfg(unix)]
        assert!(!value["entries"].as_array().unwrap().iter().any(|entry| entry["name"] == "linked-note"));
        assert_eq!(value["follows_symlinks"], false);
        assert_eq!(value["reads_file_contents"], false);
        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn file_listing_caps_direct_children_at_200_and_marks_truncation() {
        use std::{fs, path::PathBuf, time::{SystemTime, UNIX_EPOCH}};
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let root: PathBuf = std::env::temp_dir().join(format!("systempilot-listing-cap-{}-{nonce}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        for index in 0..205 {
            fs::write(root.join(format!("entry-{index:03}.txt")), b"x").unwrap();
        }

        let value: serde_json::Value = serde_json::from_str(
            &directory_entries_with_permission(root.to_string_lossy().to_string(), true)
        ).unwrap();
        assert_eq!(value["supported"], true);
        assert_eq!(value["max_children"], 200);
        assert_eq!(value["entries"].as_array().unwrap().len(), 200);
        assert_eq!(value["truncated"], true);
        assert_eq!(value["reads_file_contents"], false);
        assert_eq!(value["follows_symlinks"], false);

        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(target_arch = "wasm32")]
    #[test]
    fn file_listing_reports_unsupported_in_browser_mode() {
        let value: serde_json::Value = serde_json::from_str(&directory_entries_json("/".into())).unwrap();
        assert_eq!(value["supported"], false);
    }

    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn directory_scan_rejects_missing_paths_without_panicking() {
        let value: serde_json::Value = serde_json::from_str(&directory_usage_json("/this/path/should/not/exist/systempilot".into())).unwrap();
        assert_eq!(value["supported"], true);
        assert!(value["error"].is_string());
    }
    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn directory_scan_marks_depth_limited_results_as_partial() {
        use std::{fs, path::PathBuf, time::{SystemTime, UNIX_EPOCH}};
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let root: PathBuf = std::env::temp_dir().join(format!("systempilot-depth-{}-{nonce}", std::process::id()));
        let mut current = root.clone();
        for depth in 0..7 {
            fs::create_dir_all(&current).unwrap();
            fs::write(current.join(format!("depth-{depth}.txt")), b"depth").unwrap();
            current.push(format!("child-{depth}"));
        }

        let value: serde_json::Value = serde_json::from_str(
            &directory_usage_json(root.to_string_lossy().to_string())
        ).unwrap();
        assert_eq!(value["supported"], true);
        assert_eq!(value["max_depth"], 5);
        assert_eq!(value["truncated"], true);
        assert!(value["file_count"].as_u64().unwrap() <= 6);
        assert_eq!(value["follows_symlinks"], false);

        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn directory_scan_does_not_count_files_reached_only_through_symlinks() {
        use std::{fs, path::PathBuf, time::{SystemTime, UNIX_EPOCH}};
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let root: PathBuf = std::env::temp_dir().join(format!("systempilot-symlink-{}-{nonce}", std::process::id()));
        fs::create_dir_all(root.join("real")).unwrap();
        fs::write(root.join("real").join("inside.txt"), b"safe").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(root.join("real"), root.join("linked")).unwrap();

        let value: serde_json::Value = serde_json::from_str(
            &directory_usage_json(root.to_string_lossy().to_string())
        ).unwrap();
        assert_eq!(value["supported"], true);
        assert_eq!(value["file_count"], 1);
        assert_eq!(value["total_bytes"], 4);
        assert_eq!(value["follows_symlinks"], false);

        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(target_arch = "wasm32")]
    #[test]
    fn directory_scan_reports_unsupported() {
        let value: serde_json::Value = serde_json::from_str(&directory_usage_json("C:/".into())).unwrap();
        assert_eq!(value["supported"], false);
    }
}

#[cfg(test)]
mod permission_tests {
    use super::*;

    #[test]
    fn denied_collector_grant_never_invokes_the_source_closure() {
        let mut invoked = false;
        let result = collect_if_granted(false, || {
            invoked = true;
            vec![1, 2, 3]
        });
        assert!(result.is_none());
        assert!(!invoked);
    }

    #[test]
    fn granted_collector_invokes_the_source_closure_once() {
        let mut invocations = 0;
        let result = collect_if_granted(true, || {
            invocations += 1;
            "collected"
        });
        assert_eq!(result, Some("collected"));
        assert_eq!(invocations, 1);
    }

    #[test]
    fn denied_refresh_never_invokes_the_source_closure() {
        let mut invoked = false;
        run_if_granted(false, || invoked = true);
        assert!(!invoked);
    }

    #[test]
    fn missing_or_invalid_grants_default_to_deny() {
        let missing = PermissionSet::from_json("{}");
        let malformed = PermissionSet::from_json("not-json");
        assert!(!missing.system_metrics && !missing.process_inventory && !missing.disk_inventory);
        assert!(!malformed.network_inventory && !malformed.service_inventory && !malformed.startup_inventory);
    }


    #[test]
    fn every_inventory_grant_is_independent_and_defaults_to_false() {
        let all = PermissionSet::from_json(r#"{"system_metrics":true,"process_inventory":true,"cpu_core_inventory":true,"disk_inventory":true,"network_inventory":true,"network_connection_inventory":true,"temperature_sensors":true,"battery_inventory":true,"gpu_inventory":true,"service_inventory":true,"startup_inventory":true}"#);
        assert!(all.system_metrics && all.process_inventory && all.cpu_core_inventory);
        assert!(all.disk_inventory && all.network_inventory && all.network_connection_inventory);
        assert!(all.temperature_sensors && all.battery_inventory && all.gpu_inventory);
        assert!(all.service_inventory && all.startup_inventory);
        let partial = PermissionSet::from_json(r#"{"disk_inventory":true}"#);
        assert!(partial.disk_inventory);
        assert!(!partial.system_metrics && !partial.process_inventory && !partial.cpu_core_inventory);
        assert!(!partial.network_inventory && !partial.network_connection_inventory);
        assert!(!partial.temperature_sensors && !partial.battery_inventory && !partial.gpu_inventory);
        assert!(!partial.service_inventory && !partial.startup_inventory);
    }

    #[test]
    fn explicit_grants_are_individual_and_not_implied() {
        let grants = PermissionSet::from_json(r#"{"system_metrics":true,"process_inventory":false,"disk_inventory":true}"#);
        assert!(grants.system_metrics);
        assert!(grants.disk_inventory);
        assert!(!grants.process_inventory);
        assert!(!grants.network_inventory);
        assert!(!grants.service_inventory);
    }

    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn native_snapshot_with_no_grants_exposes_no_inventory() {
        let value: serde_json::Value = serde_json::from_str(&snapshot_json(&PermissionSet::default())).expect("valid JSON");
        assert_eq!(value["hostname"], "permission denied");
        assert_eq!(value["processes"].as_array().unwrap().len(), 0);
        assert_eq!(value["disks"].as_array().unwrap().len(), 0);
        assert_eq!(value["network_interfaces"].as_array().unwrap().len(), 0);
        assert_eq!(value["capabilities"]["process_termination"], false);
        assert_eq!(value["capabilities"]["service_control"], false);
    }
}

#[cfg(test)]
mod diagnostics_tests {
    use super::*;
    #[cfg(target_os = "linux")]
    #[test]
    fn accelerator_classifier_identifies_common_accelerator_families() {
        assert_eq!(classify_linux_accelerator("0x1ac1", "0x000000", "apex"), Some("TPU"));
        assert_eq!(classify_linux_accelerator("0x1e60", "0x120000", "hailo_pci"), Some("NPU"));
        assert_eq!(classify_linux_accelerator("0x8086", "0x120000", "ivpu"), Some("NPU"));
        assert_eq!(classify_linux_accelerator("0x10ee", "0x000000", "xilinx"), Some("FPGA"));
        assert_eq!(classify_linux_accelerator("0xffff", "0x030000", "unknown"), None);
        let inventory = linux_accelerator_inventory();
        for device in inventory {
            assert_eq!(device["runtime_status"], "not_checked");
            assert_eq!(device["utilization_status"], "not_exposed");
            assert!(device["runtime_detail"].as_str().unwrap().contains("does not verify"));
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn apple_silicon_chip_identity_is_reported_as_integrated_not_enumerated() {
        assert!(apple_silicon_has_integrated_neural_engine("Apple M1 Pro"));
        assert!(apple_silicon_has_integrated_neural_engine("Apple M4 Max"));
        assert!(!apple_silicon_has_integrated_neural_engine("Intel Core i7"));
        assert!(!apple_silicon_has_integrated_neural_engine("Apple A15"));
    }

    #[test]
    fn android_soc_classifier_only_recognizes_known_vendor_families() {
        assert_eq!(classify_android_soc_accelerator("ro.soc.manufacturer=Google ro.soc.model=Google Tensor G4").map(|v| v.0), Some("TPU"));
        assert_eq!(classify_android_soc_accelerator("ro.soc.manufacturer=QTI ro.soc.model=SM8650").map(|v| v.0), Some("DSP"));
        assert_eq!(android_soc_vendor("ro.soc.manufacturer=QTI ro.soc.model=SM8650"), "Qualcomm");
        assert_eq!(android_soc_vendor("ro.soc.manufacturer=MTK ro.soc.model=MT6989"), "MediaTek");
        assert_eq!(android_soc_vendor("ro.soc.manufacturer=Google ro.soc.model=Google Tensor G4"), "Google");
        assert_eq!(android_soc_vendor("Unknown mobile SoC"), "Unknown");
        assert_eq!(classify_android_soc_accelerator("ro.soc.manufacturer=Qualcomm ro.soc.model=Snapdragon 8 Gen 3").map(|v| v.0), Some("DSP"));
        assert_eq!(classify_android_soc_accelerator("ro.soc.manufacturer=MTK ro.soc.model=MT6989").map(|v| v.0), Some("NPU"));
        assert_eq!(classify_android_soc_accelerator("MediaTek Dimensity 9300").map(|v| v.0), Some("NPU"));
        assert_eq!(classify_android_soc_accelerator("Samsung Exynos").map(|v| v.0), Some("NPU"));
        assert_eq!(classify_android_soc_accelerator("Huawei Kirin").map(|v| v.0), Some("NPU"));
        assert_eq!(classify_android_soc_accelerator("Tensor G4"), None);
        assert_eq!(classify_android_soc_accelerator("Unknown mobile SoC"), None);
    }

    #[test]
    fn windows_accelerator_classifier_uses_known_signatures_and_ignores_generic_devices() {
        assert_eq!(classify_windows_accelerator("Google Coral Edge TPU", "edgetpu", "System", "Google"), Some("TPU"));
        assert_eq!(classify_windows_accelerator("Qualcomm Hexagon", "q6", "System", "Qualcomm"), Some("DSP"));
        assert_eq!(classify_windows_accelerator("Hailo-8 AI Processor", "hailo", "ComputeAccelerator", "Hailo"), Some("NPU"));
        assert_eq!(classify_windows_accelerator("Intel Movidius VPU", "myriad", "System", "Intel"), Some("VPU"));
        assert_eq!(classify_windows_accelerator("Generic PCI Device", "pci", "System", "Unknown"), None);
    }

    #[test]
    fn permission_diagnostics_follow_versioned_schema() {
        let value = permission_diagnostics_json();
        assert_eq!(value["schema"], "systempilot.permission-diagnostics.v1");
        assert!(value["platform"].is_string());
        assert!(value["checks"].is_object());
    }
}


#[cfg(test)]
mod memory_telemetry_tests {
    use super::*;

    #[test]
    fn parses_linux_cache_buffers_and_commit_accounting_in_bytes() {
        let raw = "MemTotal: 8192 kB\nCached: 2048 kB\nBuffers: 128 kB\nCommitted_AS: 4096 kB\nCommitLimit: 6144 kB\n";
        assert_eq!(parse_linux_memory_breakdown(raw), (
            Some(2_097_152), Some(131_072), Some(4_194_304), Some(6_291_456)
        ));
    }

    #[test]
    fn missing_linux_memory_fields_remain_unavailable() {
        assert_eq!(parse_linux_memory_breakdown("MemTotal: 1024 kB\n"), (None, None, None, None));
    }

    #[test]
    fn parses_linux_memory_pressure_stall_metrics() {
        let raw = "some avg10=1.25 avg60=0.50 avg300=0.10 total=987654\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=123\n";
        assert_eq!(parse_linux_memory_pressure(raw), (Some(1.25), Some(0.50), Some(0.10), Some(987654)));
    }

    #[test]
    fn rejects_invalid_or_missing_linux_memory_pressure_values() {
        assert_eq!(parse_linux_memory_pressure("some avg10=NaN avg60=120.0 avg300=-1 total=nope\n"), (None, None, None, None));
        assert_eq!(parse_linux_memory_pressure("full avg10=0.1 avg60=0.1 avg300=0.1 total=1\n"), (None, None, None, None));
    }

    #[test]
    fn virtual_memory_backing_arithmetic_uses_saturating_addition() {
        let physical_total = u64::MAX - 10;
        let swap_total = 20;
        assert_eq!(physical_total.saturating_add(swap_total), u64::MAX);
        assert_eq!(8_u64.saturating_add(3), 11);
    }
}
