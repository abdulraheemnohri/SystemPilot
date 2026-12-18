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
    /// Collect a point-in-time snapshot as JSON. This API never changes system state.
    pub fn snapshot() -> String { snapshot_json() }

    /// Scan a user-selected directory with strict depth and entry limits.
    pub fn directory_usage(path: String) -> String { directory_usage_json(path) }
}

#[cfg(not(target_arch = "wasm32"))]
fn snapshot_json() -> String {
    use serde_json::json;
    use sysinfo::{Components, Disks, Networks, System};

    let mut system = System::new_all();
    system.refresh_all();
    let cpu_percent = system.global_cpu_usage().clamp(0.0, 100.0);
    let memory_total_bytes = system.total_memory();
    let memory_used_bytes = system.used_memory();

    let cpu_cores: Vec<_> = system.cpus().iter().enumerate().map(|(index, cpu)| json!({
        "index": index, "name": cpu.name(), "usage_percent": cpu.cpu_usage().clamp(0.0, 100.0),
        "frequency_mhz": cpu.frequency()
    })).collect();

    let disks = Disks::new_with_refreshed_list();
    let disk_details: Vec<_> = disks.iter().map(|disk| {
        let total = disk.total_space();
        let available = disk.available_space();
        json!({"name": disk.name().to_string_lossy(), "mount_point": disk.mount_point().to_string_lossy(),
            "file_system": disk.file_system().to_string_lossy(), "total_bytes": total,
            "available_bytes": available, "used_bytes": total.saturating_sub(available)})
    }).collect();
    let storage_total_bytes: u64 = disks.iter().map(|d| d.total_space()).sum();
    let storage_available_bytes: u64 = disks.iter().map(|d| d.available_space()).sum();
    let storage_used_bytes = storage_total_bytes.saturating_sub(storage_available_bytes);

    let networks = Networks::new_with_refreshed_list();
    let network_interfaces: Vec<_> = networks.iter().map(|(name, network)| json!({
        "name": name.to_owned(), "received_total_bytes": network.total_received(),
        "transmitted_total_bytes": network.total_transmitted()
    })).collect();

    let components = Components::new_with_refreshed_list();
    let sensors: Vec<_> = components.iter().map(|component| json!({
        "label": component.label(), "temperature_celsius": component.temperature(),
        "max_temperature_celsius": component.max()
    })).collect();

    let mut processes: Vec<_> = system.processes().iter().map(|(pid, process)| json!({
        "pid": pid.as_u32(), "name": process.name().to_string_lossy().into_owned(),
        "cpu_percent": process.cpu_usage(), "memory_bytes": process.memory(),
        "status": format!("{:?}", process.status())
    })).collect();
    processes.sort_by(|a, b| {
        let l = a.get("cpu_percent").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let r = b.get("cpu_percent").and_then(|v| v.as_f64()).unwrap_or(0.0);
        r.partial_cmp(&l).unwrap_or(std::cmp::Ordering::Equal)
    });
    processes.truncate(40);

    #[cfg(target_os = "linux")]
    let (batteries, gpu_devices, network_connections) = linux_hardware_and_sockets();
    #[cfg(not(target_os = "linux"))]
    let (batteries, gpu_devices, network_connections): (Vec<serde_json::Value>, Vec<serde_json::Value>, Vec<serde_json::Value>) = (Vec::new(), Vec::new(), Vec::new());

    #[cfg(target_os = "linux")]
    let (services, startup_entries) = linux_services_and_startup();
    #[cfg(target_os = "macos")]
    let (services, startup_entries) = macos_services_and_startup();
    #[cfg(target_os = "windows")]
    let (services, startup_entries) = windows_services_and_startup();
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    let (services, startup_entries): (Vec<serde_json::Value>, Vec<serde_json::Value>) = (Vec::new(), Vec::new());

    json!({
        "platform": std::env::consts::OS,
        "hostname": System::host_name().unwrap_or_else(|| "unknown-device".to_owned()),
        "uptime_seconds": System::uptime(), "cpu_percent": cpu_percent,
        "memory_total_bytes": memory_total_bytes, "memory_used_bytes": memory_used_bytes,
        "storage_total_bytes": storage_total_bytes, "storage_used_bytes": storage_used_bytes,
        "cpu_cores": cpu_cores, "disks": disk_details, "network_interfaces": network_interfaces,
        "temperature_sensors": sensors, "batteries": batteries, "gpu_devices": gpu_devices,
        "network_connections": network_connections, "services": services, "startup_entries": startup_entries, "processes": processes,
        "capabilities": {
            "system_metrics": true, "process_inventory": !processes.is_empty(),
            "cpu_core_inventory": !cpu_cores.is_empty(), "disk_inventory": !disk_details.is_empty(),
            "network_inventory": !network_interfaces.is_empty(),
            "temperature_sensors": sensors.iter().any(|s| s["temperature_celsius"].is_number()),
            "battery_inventory": !batteries.is_empty(), "gpu_inventory": !gpu_devices.is_empty(),
            "network_connection_inventory": !network_connections.is_empty(),
            "service_inventory": !services.is_empty(), "startup_inventory": !startup_entries.is_empty(),
            "process_termination": false, "service_control": false
        }
    }).to_string()
}

#[cfg(target_os = "linux")]
fn linux_hardware_and_sockets() -> (Vec<serde_json::Value>, Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::json;
    use std::{fs, path::Path};

    let mut batteries = Vec::new();
    if let Ok(entries) = fs::read_dir("/sys/class/power_supply") {
        for entry in entries.flatten() {
            let path = entry.path();
            let kind = fs::read_to_string(path.join("type")).unwrap_or_default();
            if kind.trim() != "Battery" { continue; }
            let capacity = fs::read_to_string(path.join("capacity")).ok()
                .and_then(|v| v.trim().parse::<u8>().ok()).filter(|v| *v <= 100);
            let status = fs::read_to_string(path.join("status")).unwrap_or_else(|_| "Unknown".into());
            batteries.push(json!({"name": entry.file_name().to_string_lossy(), "capacity_percent": capacity, "status": status.trim()}));
        }
    }

    let mut gpu_devices = Vec::new();
    if let Ok(entries) = fs::read_dir("/sys/class/drm") {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if !name.starts_with("card") || name.contains('-') || !name[4..].chars().all(|c| c.is_ascii_digit()) { continue; }
            let device = entry.path().join("device");
            if !Path::new(&device).exists() { continue; }
            let vendor = fs::read_to_string(device.join("vendor")).unwrap_or_default();
            let id = fs::read_to_string(device.join("device")).unwrap_or_default();
            let vram = fs::read_to_string(device.join("mem_info_vram_total")).ok().and_then(|v| v.trim().parse::<u64>().ok());
            gpu_devices.push(json!({"name": name, "vendor_id": vendor.trim(), "device_id": id.trim(), "vram_bytes": vram}));
        }
    }

    fn endpoint(value: &str, ipv6: bool) -> String {
        let mut parts = value.split(':');
        let address = parts.next().unwrap_or("");
        let port = parts.next().unwrap_or("");
        let port = u16::from_str_radix(port, 16).map(|p| p.to_string()).unwrap_or_else(|_| port.to_owned());
        if ipv6 { return format!("{}:{}", address, port); }
        let ip = u32::from_str_radix(address, 16).map(u32::from_le).map(std::net::Ipv4Addr::from)
            .map(|ip| ip.to_string()).unwrap_or_else(|_| address.to_owned());
        format!("{}:{}", ip, port)
    }
    let mut connections = Vec::new();
    for (file, protocol, ipv6) in [("/proc/net/tcp", "tcp", false), ("/proc/net/tcp6", "tcp", true),
        ("/proc/net/udp", "udp", false), ("/proc/net/udp6", "udp", true)] {
        let Ok(contents) = fs::read_to_string(file) else { continue; };
        for line in contents.lines().skip(1).take(200usize.saturating_sub(connections.len())) {
            let fields: Vec<&str> = line.split_whitespace().collect();
            if fields.len() < 4 { continue; }
            let state = match fields[3] { "01" => "ESTABLISHED", "02" => "SYN_SENT", "03" => "SYN_RECV",
                "06" => "TIME_WAIT", "07" => "CLOSE", "0A" => "LISTEN", _ => "OTHER" };
            connections.push(json!({"protocol": protocol, "local_address": endpoint(fields[1], ipv6),
                "remote_address": endpoint(fields[2], ipv6), "state": state}));
        }
    }
    (batteries, gpu_devices, connections)
}


#[cfg(target_os = "linux")]
fn linux_services_and_startup() -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::json;
    use std::{collections::BTreeSet, fs, path::PathBuf};
    let mut service_paths = BTreeSet::new();
    for root in ["/etc/systemd/system", "/usr/lib/systemd/system", "/lib/systemd/system", "/run/systemd/system"] {
        if let Ok(entries) = fs::read_dir(root) {
            for entry in entries.flatten().take(1000) {
                let path = entry.path();
                if path.extension().and_then(|v| v.to_str()) == Some("service") { service_paths.insert(path); }
            }
        }
    }
    let services: Vec<_> = service_paths.iter().take(250).map(|path| json!({
        "name": path.file_name().unwrap_or_default().to_string_lossy(),
        "source": path.to_string_lossy(),
        "state": "Unit file present; runtime state not queried"
    })).collect();
    let mut startup = Vec::new();
    let mut roots = Vec::new();
    if let Some(home) = std::env::var_os("HOME") { roots.push((PathBuf::from(home).join(".config/autostart"), "user")); }
    roots.push((PathBuf::from("/etc/xdg/autostart"), "system"));
    for (root, scope) in roots {
        if let Ok(entries) = fs::read_dir(&root) {
            for entry in entries.flatten().take(500) {
                let path = entry.path();
                if path.extension().and_then(|v| v.to_str()) != Some("desktop") { continue; }
                let content = fs::read_to_string(&path).unwrap_or_default();
                let mut name = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
                let mut hidden = false;
                for line in content.lines() {
                    if let Some(value) = line.strip_prefix("Name=") { name = value.trim().to_owned(); }
                    if line.trim() == "Hidden=true" { hidden = true; }
                }
                startup.push(json!({"name": name, "source": format!("{} · {}", scope, path.display()), "enabled": !hidden}));
            }
        }
    }
    (services, startup)
}


#[cfg(target_os = "macos")]
fn macos_services_and_startup() -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::json;
    use std::{collections::HashMap, fs, path::PathBuf, process::Command};

    // launchctl list is an inspection-only query; no bootstrap/kickstart/enable calls are made.
    let output = Command::new("launchctl").arg("list").output().ok();
    let mut loaded = HashMap::<String, String>::new();
    if let Some(output) = output.filter(|o| o.status.success()) {
        for line in String::from_utf8_lossy(&output.stdout).lines().skip(1).take(2000) {
            let fields: Vec<_> = line.split_whitespace().collect();
            if fields.len() >= 3 {
                loaded.insert(fields[2].to_owned(), format!("Loaded (PID {}, status {})", fields[0], fields[1]));
            }
        }
    }
    let services: Vec<_> = loaded.iter().take(500).map(|(label, state)| json!({
        "name": label, "source": "launchctl", "state": state
    })).collect();

    let mut roots = vec![
        (PathBuf::from("/System/Library/LaunchAgents"), "system agent"),
        (PathBuf::from("/Library/LaunchAgents"), "shared agent"),
        (PathBuf::from("/Library/LaunchDaemons"), "daemon"),
    ];
    if let Some(home) = std::env::var_os("HOME") {
        roots.push((PathBuf::from(home).join("Library/LaunchAgents"), "user agent"));
    }
    let mut startup = Vec::new();
    for (root, scope) in roots {
        if let Ok(entries) = fs::read_dir(&root) {
            for entry in entries.flatten().take(500usize.saturating_sub(startup.len())) {
                let path = entry.path();
                if path.extension().and_then(|v| v.to_str()) != Some("plist") { continue; }
                let content = fs::read_to_string(&path).unwrap_or_default();
                let label = content.split("<key>Label</key>").nth(1)
                    .and_then(|tail| tail.split("<string>").nth(1))
                    .and_then(|tail| tail.split("</string>").next())
                    .map(str::trim)
                    .filter(|v| !v.is_empty())
                    .unwrap_or_else(|| path.file_stem().and_then(|v| v.to_str()).unwrap_or("Unknown"));
                startup.push(json!({
                    "name": label, "source": format!("{} · {}", scope, path.display()),
                    "enabled": true
                }));
            }
        }
    }
    (services, startup)
}

#[cfg(target_os = "windows")]
fn windows_services_and_startup() -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
    use serde_json::json;
    use std::process::Command;

    // sc query and reg query only read the service manager and Run-key configuration.
    let mut services = Vec::new();
    if let Ok(output) = Command::new("sc.exe").args(["query", "type=", "service", "state=", "all"]).output() {
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout);
            let mut name: Option<String> = None;
            let mut state = String::from("State unavailable");
            for line in text.lines() {
                let Some((key, value)) = line.split_once(':') else { continue; };
                match key.trim() {
                    "SERVICE_NAME" => {
                        if let Some(previous) = name.replace(value.trim().to_owned()) {
                            services.push(json!({"name": previous, "source": "Windows Service Control Manager", "state": state}));
                        }
                        state = String::from("State unavailable");
                    }
                    "STATE" => state = value.trim().to_owned(),
                    _ => {}
                }
            }
            if let Some(last) = name {
                services.push(json!({"name": last, "source": "Windows Service Control Manager", "state": state}));
            }
        }
    }
    services.truncate(500);

    let mut startup = Vec::new();
    for key in [
        "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
        "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
        "HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run",
    ] {
        if let Ok(output) = Command::new("reg.exe").args(["query", key]).output() {
            if !output.status.success() { continue; }
            for line in String::from_utf8_lossy(&output.stdout).lines().skip(1) {
                let fields: Vec<_> = line.split_whitespace().collect();
                if fields.len() >= 3 && startup.len() < 500 {
                    startup.push(json!({
                        "name": fields[0], "source": format!("{} ({})", key, fields[1]),
                        "enabled": true
                    }));
                }
            }
        }
    }
    (services, startup)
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

#[cfg(target_arch = "wasm32")]
fn snapshot_json() -> String {
    serde_json::json!({
        "platform": "web", "hostname": "browser-sandbox", "uptime_seconds": 0,
        "cpu_percent": 0, "memory_total_bytes": 0, "memory_used_bytes": 0,
        "storage_total_bytes": 0, "storage_used_bytes": 0, "cpu_cores": [], "disks": [],
        "network_interfaces": [], "temperature_sensors": [], "batteries": [],
        "gpu_devices": [], "network_connections": [], "services": [], "startup_entries": [], "processes": [],
        "capabilities": {"system_metrics": false, "process_inventory": false, "cpu_core_inventory": false,
            "disk_inventory": false, "network_inventory": false, "temperature_sensors": false,
            "battery_inventory": false, "gpu_inventory": false, "network_connection_inventory": false,
            "service_inventory": false, "startup_inventory": false,
            "process_termination": false, "service_control": false}
    }).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn snapshot_is_valid_json_and_declares_read_only_capabilities() {
        let value: serde_json::Value = serde_json::from_str(&snapshot_json()).expect("valid JSON");
        assert!(value.get("platform").is_some());
        assert_eq!(value["capabilities"]["process_termination"], false);
        assert_eq!(value["capabilities"]["service_control"], false);
        for field in ["batteries", "gpu_devices", "network_connections", "services", "startup_entries"] {
            assert!(value.get(field).is_some(), "missing {field}");
        }
    }
    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn native_snapshot_has_resource_and_inventory_fields() {
        let value: serde_json::Value = serde_json::from_str(&snapshot_json()).expect("valid JSON");
        for field in ["cpu_percent", "memory_total_bytes", "processes", "cpu_cores", "disks",
            "network_interfaces", "temperature_sensors", "batteries", "gpu_devices", "network_connections", "services", "startup_entries"] {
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
    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn directory_scan_rejects_missing_paths_without_panicking() {
        let value: serde_json::Value = serde_json::from_str(&directory_usage_json("/this/path/should/not/exist/systempilot".into())).unwrap();
        assert_eq!(value["supported"], true);
        assert!(value["error"].is_string());
    }
    #[cfg(target_arch = "wasm32")]
    #[test]
    fn directory_scan_reports_unsupported() {
        let value: serde_json::Value = serde_json::from_str(&directory_usage_json("C:/".into())).unwrap();
        assert_eq!(value["supported"], false);
    }
}
