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
    pub fn snapshot() -> String {
        snapshot_json()
    }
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

    let cpu_cores: Vec<_> = system.cpus().iter().enumerate().map(|(index, cpu)| {
        json!({
            "index": index,
            "name": cpu.name(),
            "usage_percent": cpu.cpu_usage().clamp(0.0, 100.0),
            "frequency_mhz": cpu.frequency()
        })
    }).collect();

    let disks = Disks::new_with_refreshed_list();
    let disk_details: Vec<_> = disks.iter().map(|disk| {
        let total = disk.total_space();
        let available = disk.available_space();
        json!({
            "name": disk.name().to_string_lossy(),
            "mount_point": disk.mount_point().to_string_lossy(),
            "file_system": disk.file_system().to_string_lossy(),
            "total_bytes": total,
            "available_bytes": available,
            "used_bytes": total.saturating_sub(available)
        })
    }).collect();
    let storage_total_bytes: u64 = disks.iter().map(|disk| disk.total_space()).sum();
    let storage_available_bytes: u64 = disks.iter().map(|disk| disk.available_space()).sum();
    let storage_used_bytes = storage_total_bytes.saturating_sub(storage_available_bytes);

    let networks = Networks::new_with_refreshed_list();
    let network_interfaces: Vec<_> = networks.iter().map(|(name, network)| {
        json!({
            "name": name.to_string_lossy(),
            "received_total_bytes": network.total_received(),
            "transmitted_total_bytes": network.total_transmitted()
        })
    }).collect();

    let components = Components::new_with_refreshed_list();
    let sensors: Vec<_> = components.iter().map(|component| {
        json!({
            "label": component.label(),
            "temperature_celsius": component.temperature(),
            "max_temperature_celsius": component.max()
        })
    }).collect();

    let mut processes: Vec<_> = system.processes().iter().map(|(pid, process)| {
        json!({
            "pid": pid.as_u32(),
            "name": process.name().to_string_lossy().into_owned(),
            "cpu_percent": process.cpu_usage(),
            "memory_bytes": process.memory(),
            "status": format!("{:?}", process.status())
        })
    }).collect();

    processes.sort_by(|a, b| {
        let left = a.get("cpu_percent").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let right = b.get("cpu_percent").and_then(|v| v.as_f64()).unwrap_or(0.0);
        right.partial_cmp(&left).unwrap_or(std::cmp::Ordering::Equal)
    });
    processes.truncate(40);

    let has_processes = !processes.is_empty();
    let has_cpu_cores = !cpu_cores.is_empty();
    let has_disks = !disk_details.is_empty();
    let has_network_interfaces = !network_interfaces.is_empty();
    let has_temperature_sensors = sensors.iter().any(|sensor| sensor["temperature_celsius"].is_number());

    json!({
        "platform": std::env::consts::OS,
        "hostname": System::host_name().unwrap_or_else(|| "unknown-device".to_owned()),
        "uptime_seconds": System::uptime(),
        "cpu_percent": cpu_percent,
        "memory_total_bytes": memory_total_bytes,
        "memory_used_bytes": memory_used_bytes,
        "storage_total_bytes": storage_total_bytes,
        "storage_used_bytes": storage_used_bytes,
        "cpu_cores": cpu_cores,
        "disks": disk_details,
        "network_interfaces": network_interfaces,
        "temperature_sensors": sensors,
        "processes": processes,
        "capabilities": {
            "system_metrics": true,
            "process_inventory": has_processes,
            "cpu_core_inventory": has_cpu_cores,
            "disk_inventory": has_disks,
            "network_inventory": has_network_interfaces,
            "temperature_sensors": has_temperature_sensors,
            "process_termination": false,
            "service_control": false
        }
    }).to_string()
}

#[cfg(target_arch = "wasm32")]
fn snapshot_json() -> String {
    serde_json::json!({
        "platform": "web",
        "hostname": "browser-sandbox",
        "uptime_seconds": 0,
        "cpu_percent": 0,
        "memory_total_bytes": 0,
        "memory_used_bytes": 0,
        "storage_total_bytes": 0,
        "storage_used_bytes": 0,
        "cpu_cores": [],
        "disks": [],
        "network_interfaces": [],
        "temperature_sensors": [],
        "processes": [],
        "capabilities": {
            "system_metrics": false,
            "process_inventory": false,
            "cpu_core_inventory": false,
            "disk_inventory": false,
            "network_inventory": false,
            "temperature_sensors": false,
            "process_termination": false,
            "service_control": false
        }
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
    }

    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn native_snapshot_has_resource_and_inventory_fields() {
        let value: serde_json::Value = serde_json::from_str(&snapshot_json()).expect("valid JSON");
        for field in ["cpu_percent", "memory_total_bytes", "processes", "cpu_cores", "disks", "network_interfaces", "temperature_sensors"] {
            assert!(value.get(field).is_some(), "missing {field}");
        }
        assert!(value["processes"].is_array());
        assert!(value["disks"].is_array());
        assert!(value["network_interfaces"].is_array());
    }
}
