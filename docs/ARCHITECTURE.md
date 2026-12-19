# SystemPilot architecture

```text
NSH App Shell (App.tsx)
  ├── Overview
  ├── Processes (read-only)
  └── Planned feature routes
          │ typed NSH module call
          ▼
systempilot-native (Rust nshm)
  ├── SystemInfo.snapshot()
  ├── CPU core inventory and frequency
  ├── process inventory (read-only)
  ├── mounted disks and capacity
  ├── network interface byte counters
  ├── temperature sensors (best-effort)
  └── explicit unsupported capability report (WASM)
          │
          ▼
Host operating system APIs
```

## Ownership

- TSX owns navigation and ephemeral screen state. The interface is English-only; no runtime translation or locale selector is included.
- Rust owns system inspection and capability reporting.
- The native module returns a point-in-time JSON snapshot. Refresh is manual or opt-in timer-based (5/15/30 seconds). NSH lifecycle state pauses polling in the background and resumes it when active; timer cleanup is owned by the component. This is foreground monitoring, not a guaranteed background service.
- The browser adapter reports unavailable capabilities rather than pretending it can inspect the host OS.

## Platform policy

| Target | MVP behavior | Boundary |
|---|---|---|
| Windows | CPU, memory, disks, processes, network counters, sensors where exposed | No elevation or process termination |
| Linux | CPU, memory, disks, processes, network counters, sensors where exposed | No privileged procfs or service writes |
| macOS | Best-effort CPU, memory, disks, processes, network counters, sensors | Public APIs and user permissions |
| Android | Best-effort CPU, memory, volumes and network counters | Sandboxed; process/sensor visibility varies by OS/device |
| iOS | Best-effort CPU/memory and storage data where exposed | Sandboxed; no arbitrary process inventory; sensor visibility restricted |
| Web | Explicitly unavailable host telemetry | Browser sandbox |
| GPUI | Inherits host platform adapter | Validate on each desktop host |
| TUI | Text UI where supported | Limited display/input capabilities |

## Security invariants

- Never elevate automatically.
- Never terminate processes or mutate services in MVP.
- Never report success before the OS confirms an operation.
- Keep telemetry local.
- Gate each future operation behind a capability and permission check.


## Extended platform adapters

- Linux reads `/sys/class/power_supply` for battery status/capacity and `/sys/class/drm` for GPU identity/VRAM where exposed. This is inventory, not GPU utilization.
- Linux accelerator discovery scans read-only `/sys/bus/pci/devices` and `/sys/class/accel` metadata. It recognizes known Coral/Google TPU, Hailo NPU, Intel/AMD NPU driver/class signatures, Qualcomm DSP signatures, Xilinx/Intel FPGA vendor IDs and generic PCI processing-accelerator classes. Vendor and driver signatures are heuristics, not a guarantee that a runtime can execute workloads on the device.
- The same user-controlled GPU/accelerator inventory grant gates both GPU and accelerator metadata. Windows performs a read-only best-effort PnP/CIM query for accelerator class and recognized accelerator labels. A separate classifier recognizes TPU, DSP, FPGA, NPU, VPU and generic AI accelerator signatures while rejecting unrelated generic devices; this remains heuristic inventory, not runtime validation. macOS reports Apple Neural Engine as an integrated capability inferred from Apple M-series chip identity returned by `system_profiler`; it is not a separately enumerated device and does not establish Core ML runtime availability. Android reads only public system properties (`ro.soc.manufacturer`, `ro.soc.model`, `ro.board.platform`, `ro.hardware`) and may infer a known Google Tensor TPU, Qualcomm Hexagon DSP, MediaTek APU, Exynos NPU or Kirin NPU family. This is SoC identity inference, not device enumeration, NNAPI runtime validation or utilization telemetry. iOS vendor-specific NPU APIs are not inferred from generic CPU/GPU telemetry.
- No accelerator benchmark, model inference, driver installation, firmware operation or device configuration is performed. Utilization, TOPS, NPU memory and runtime availability are not fabricated.
- Linux reads `/proc/net/{tcp,tcp6,udp,udp6}` for endpoint/state inventory. It does not map sockets to processes or inspect packet payloads.
- Other platforms return empty inventories until dedicated native adapters are validated.
- Clipboard JSON backup is opt-in and user-triggered; settings import validates a versioned schema before changing the local refresh preference.


## Linux inventory and analysis extensions

- systemd inventory enumerates unit files in standard systemd unit directories. It does not infer active/running state and never calls systemctl or changes units.
- Startup inventory reads XDG autostart .desktop entries from user and system directories. It reports metadata only; it does not launch or modify startup apps.
- Directory analysis accepts an explicit path from the user on native targets, canonicalizes it, skips symlinks, caps traversal at 5,000 entries and depth 5, and reports partial results when capped. The web target reports unsupported. It never writes or deletes files.
- Local automation evaluates CPU (80%), memory (85%) and storage (90%) thresholds on foreground snapshots only. It is not a persistent background service.
- The local activity log records SystemPilot app events, not OS-wide security events.
- Keyboard shortcuts use NSH's shared keymap and are disabled while editing text.


## User permission and OS access model

SystemPilot keeps an app-level permission profile in local device storage. Every optional capability defaults to denied; the user grants or revokes each capability from Settings. The profile is included in the versioned settings backup. Revocation immediately masks the corresponding inventory and disables dependent features such as automatic monitoring, local automation, directory scans and clipboard transfer. The Permission Center reports OS authorization as not checked; no OS grant is implied.

App-level consent is not an OS permission grant. Each native adapter must separately use the host platform's documented permission and sandbox APIs and report granted, denied, restricted, or unavailable states without requesting elevation. Android runtime permissions, iOS privacy entitlements, macOS TCC prompts, Windows account/UAC boundaries, and Linux file/device permissions are platform-owned. A generic toggle must never claim to grant these OS permissions.

The following actions remain hard-disabled regardless of user preference: process termination, service start/stop/enable/disable, startup entry creation/edit/removal, firewall mutation, privilege escalation, and remote telemetry upload. Windows service state is obtained only through read-only Service Control Manager queries; startup entries are inventory-only.


## Read-only OS permission diagnostics

The native snapshot includes a versioned permission diagnostic payload using schema systempilot.permission-diagnostics.v1. Status values use the documented vocabulary: granted, denied, restricted, not_required, unsupported, not_checked and error.

- Linux reads the current process effective UID and CapEff from /proc/self/status and checks whether procfs and sysfs roots can be enumerated. It does not infer access to arbitrary files from these checks.
- Windows uses the read-only whoami /groups command to report token integrity (low, medium, high or system). This is not a guarantee of access to a specific registry key or service.
- macOS reports the effective UID. TCC authorization remains not_checked; reading the TCC database is not a supported substitute for app-specific public authorization APIs.
- Android reports that the application sandbox is OS-enforced; runtime permissions and Storage Access Framework grants remain not_checked until an Android Activity bridge is present.
- iOS reports that the application sandbox is OS-enforced; privacy authorization and security-scoped file access remain not_checked until native framework integration is present.
- Web reports host permission diagnostics as unsupported.

Diagnostics never launch permission prompts, elevate, write system settings, or change the effective user.


## Accelerator runtime and telemetry contract

Each discovered Linux accelerator includes an explicit `runtime_status` of `not_checked`, a `runtime_detail` explanation, and `utilization_status` of `not_exposed`. These are independent from physical device discovery. A vendor/device signature or kernel driver name is not proof that an inference runtime is installed, compatible, or usable. Live utilization and memory metrics remain absent until a public, supported OS/vendor API is implemented and tested. Never infer TOPS or execution capability from PCI identity.


## Native permission enforcement invariant

Directory-analysis consent is checked in the exported native method on every invocation before path canonicalization or filesystem access. A denied request returns a zero-result denial object and does not call the scanner. This app-level grant is still separate from host OS file permissions. The scanner itself remains bounded, canonicalizes the selected path, skips symbolic links, and never mutates files.

## Platform integration boundary

The current iOS Rust cross-check compiles the platform-neutral fallback adapter only. It is not an iOS app build, Swift bridge, Core ML integration, or privacy-permission integration. Android and macOS OS permission prompts likewise require platform UI bridges and native project configuration not present in this repository. UI permission toggles must not be presented as granting OS authorization.


## Windows and macOS hardware inventory adapters

- Windows battery inventory uses a static, read-only PowerShell query over Win32_Battery and reports device name, reported charge percentage and normalized charging state where exposed.
- Windows GPU inventory uses Win32_VideoController metadata and reports adapter name, vendor, PnP vendor/device identifiers, driver version and adapter RAM where the WMI provider exposes it. AdapterRAM may be width-limited on some systems; missing values remain unavailable. GPU utilization is not reported.
- macOS battery inventory parses the read-only `pmset -g batt` output for percentage and charging state.
- macOS GPU inventory parses `system_profiler SPDisplaysDataType -json` for display adapter identity and VRAM where exposed.
- Battery and GPU collection are independently gated by their existing app grants. These adapters never install drivers, change power settings or launch workloads.


Windows hardware query construction includes only the WMI classes authorized by the corresponding app grant. If battery inventory is denied, the PowerShell script contains no Win32_Battery query; if GPU inventory is denied, it contains no Win32_VideoController query. This is enforced before process launch and covered by unit tests. The script is static apart from selecting these fixed query fragments; no user-supplied path or command is interpolated.


Regression fixes: the Windows PowerShell command now borrows the generated script when building process arguments. macOS battery parsing checks `discharging` before the overlapping `charging` substring, preventing a discharging battery from being mislabeled as charging.


## Read-only file explorer

- The native `directory_entries(path, allowed)` entry point checks the app-level directory-analysis grant before canonicalizing or opening a path.
- It lists direct children only, skips symbolic links, sorts directories before other entries, caps results at 200, and reports truncation explicitly.
- It returns names, entry kinds and file sizes only. It does not read file contents or expose write, rename, copy, move or delete operations.
- Browser/WASM returns an explicit unsupported result. Android Storage Access Framework and iOS security-scoped document URLs still require their platform bridges; typed native paths are not a substitute for those user-mediated pickers.
- Directory access remains subject to OS permissions and application sandbox restrictions. App-level consent does not grant additional OS access.

The Windows adapter passes the generated PowerShell script as an owned process argument using chained `Command::arg` calls. The macOS battery parser regression fixture contains an actual newline between pmset header and battery row.

Settings profile import revokes directory-analysis results and clears the file explorer listing whenever the imported profile denies that capability.


## Memory telemetry model

The memory inventory uses separate fields so different memory pools are not added together or mislabeled:

- Physical RAM: `memory_total_bytes`, `memory_used_bytes` and `memory_available_bytes` from the host telemetry provider.
- Swap/pagefile: `swap_total_bytes` and `swap_used_bytes`. Linux also enumerates up to 32 active swap devices from `/proc/swaps`, including zram devices when configured.
- Virtual-memory backing: `virtual_memory_backing_total_bytes` and `virtual_memory_backing_used_bytes` are physical RAM plus swap capacity/usage. This is a backing-capacity summary, not process virtual address-space consumption or the kernel commit limit.
- Linux memory detail: `/proc/meminfo` supplies cache, buffers, `Committed_AS` and `CommitLimit` where exposed. Values are parsed as KiB and converted to bytes.
- GPU memory: per-adapter `vram_bytes`, `vram_used_bytes` and `vram_free_bytes` are populated only where a driver or OS interface exposes them. Linux DRM reads `mem_info_vram_total` and `mem_info_vram_used`; AMD GTT counters are surfaced separately as shared GPU memory when exported. Windows WMI adapter RAM is capacity-only and may be width-limited. macOS System Profiler memory labels are capacity metadata; live GPU memory use remains unavailable.
- Shared/unified GPU memory is not counted as a separate physical pool when it is part of system RAM. A missing metric is `null`/not exposed, never a fabricated zero or estimate.

Memory collection remains behind the existing System metrics and GPU inventory app-consent grants. The collector is read-only and does not allocate, reserve, clear, benchmark or stress memory.


## Linux memory pressure stall information

When `/proc/pressure/memory` is readable and the System metrics app grant is enabled, SystemPilot parses the `some` line and reports `avg10`, `avg60`, `avg300` percentages and cumulative `total` microseconds. Values are range-checked and malformed/missing fields remain unavailable. PSI indicates the proportion of time tasks are stalled due to memory pressure; it is not equivalent to RAM usage, swap occupancy, or a predictive health score. `full` stall data is intentionally not merged with `some` data. Non-Linux adapters return null for these fields until a documented native source is implemented.


## Plugin trust and revocation management

The Security page provides a local trust store for Ed25519 public keys and a revocation list keyed by signing-key ID. Public keys are validated as 32-byte hexadecimal values and key IDs are bounded to a conservative character set. Revocation removes a key from the trusted map and adds its ID to the deny list; a revoked ID cannot be re-added through the current UI. Manifest evaluation calls the native fail-closed policy evaluator with these stores. The evaluator checks signature, revocation and the capability allow-list, but always returns `runtime_enabled: false`. No plugin code is downloaded, loaded or executed. The UI waits for trust-store loading before accepting mutations or evaluating manifests, refuses key-ID replacement, and enforces 256-entry limits without silently truncating revocation history. Malformed persisted trust data is treated as unusable and the evaluator receives empty trust/revocation state, so manifests remain denied. The signed payload is parsed as JSON and its plugin ID, version and requested capability array must exactly match the outer manifest fields; capability or identity edits outside the signed bytes are rejected.

Trust-root provisioning currently relies on explicit user entry and ordinary app-local storage. It is not hardware-backed, administrator-protected or independently authenticated. Users must verify a publisher's public-key fingerprint through an independent trusted channel. Protected provisioning, cross-device trust synchronization and a runtime sandbox remain unimplemented.

## Resource history trend analytics

The History page computes average, minimum, maximum, latest and first-to-latest change for CPU, physical-memory and storage utilization across the currently retained samples. Change is expressed in percentage points. Statistics use only saved samples already present in the local history; they do not interpolate missing samples or imply a continuous time series. The selected retention limit bounds the analytics window, and clearing history removes the data used by these summaries.

## Resource intelligence

The Overview derives a local, point-in-time diagnostic summary from available measurements. It evaluates aggregate CPU load, physical RAM use, swap/pagefile occupancy, Linux PSI `some avg10`, and dedicated VRAM only when the corresponding capacity and usage counters are exposed. Thresholds are heuristic indicators, not an operating-system diagnosis, forecast, proof of a memory leak, or a replacement for workload-specific analysis. Missing measurements are excluded and displayed as unavailable elsewhere; they are never treated as zero. The summary performs no workload, benchmark, allocation, or system mutation.
