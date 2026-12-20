# SystemPilot

**SystemPilot — Native System Control Center** is a local-first, read-only system monitor built with [Native Shell](https://github.com/longbridge/nsh), TSX and Rust.

## MVP scope

- English-only interface; no language selector or translation layer.

- Native Shell TSX application shell with responsive navigation.
- Rust native module for CPU, physical RAM, available RAM, swap/pagefile, virtual-memory backing, Linux cache/buffer/commit accounting and memory pressure stall metrics (PSI), CPU cores, storage volumes, network counters, best-effort temperature sensors, uptime, hostname and process inventory.
- Read-only process list with search by process name/PID, CPU/memory/name sorting, and selectable process detail inspection (PID, state, CPU and memory).
- Hardware page with per-core utilization/frequency, physical/virtual memory breakdown, Linux PSI memory-pressure signals, swap-device inventory, GPU VRAM capacity/usage where exposed, shared GPU memory where exposed, OS-exposed temperature sensors, GPU inventory and read-only AI accelerator discovery (NPU, TPU, DSP, FPGA and generic accelerator classes where exposed).
- Storage page with mounted volume, filesystem and capacity details.
- Network page with per-interface cumulative receive/transmit counters (not throughput rates).
- History page with configurable local retention of 30, 60, 120 or 500 resource samples (CPU, memory and storage), captured manually or by opt-in automatic monitoring; users can clear saved history.
- Capability flags so unsupported functions are not presented as available.
- Web/WASM fallback explicitly reports host telemetry as unavailable.
- Unit tests for the native snapshot and NSH headless UI tests.
- No telemetry upload, automatic elevation or destructive controls. A fail-closed Ed25519 plugin-manifest policy evaluator is present; plugin execution is deliberately disabled until trust-root provisioning and a platform sandbox are available.
- Opt-in automatic monitoring at 5, 15, 30 or 60 second intervals, with a one-tap off switch and locally persisted preference.
- Resource history persists locally across launches; automatic refreshes add bounded samples. The History screen charts the last 12 CPU, memory and storage samples. OS background execution may pause timers.

## Supported NSH targets

NSH provides iOS, Android, macOS, Windows, Linux, GPUI, Terminal (TUI) and Web targets. The native telemetry adapter uses `sysinfo` on non-WASM targets. The web target intentionally reports host telemetry as unavailable because browsers cannot inspect arbitrary host processes or system resources.

The level of information available on iOS and Android is constrained by their OS sandboxes. Process visibility and hardware sensors differ by platform. SystemPilot does not request root, jailbreak or unrestricted access.

## Requirements

- Native Shell CLI (current version): https://nsh.dev/docs/installation
- Rust stable toolchain
- Platform SDKs required by NSH:
  - Android: Android SDK and JDK
  - iOS: macOS and Xcode
  - macOS: Xcode command-line tools
  - Linux: GTK 4.14 development libraries
  - Windows: Windows 10 1809 or newer

## Build the Android app

The separate package workflow builds an installable **arm64 Android APK** and a **Windows x64 desktop ZIP** only after the SystemPilot CI validation workflow succeeds. Android targets API 35 and supports Android 8.0 (API 26) or newer. Both packages use the NSH packager; the Android build uses the Android SDK/NDK and does not require Gradle.

After a successful GitHub Actions run, open the run's **Artifacts** section and download `SystemPilot-android-arm64-debug-signed` or `SystemPilot-windows-x64`. The APK is debug-key-signed for testing, not a Play Store release. Do not distribute it as a production release.

For a local build:

```sh
rustup target add aarch64-linux-android
nsh package App.tsx --target android --abi arm64-v8a --out .nsh/out
```

The local Android machine also needs JDK 17+, Android SDK platform 35, Android build-tools, and the Android NDK. On Windows 10, install the Native Shell CLI and Rust stable, then run `nsh package App.tsx --target windows --out .nsh/out`.

## Run and verify

```sh
nsh check
nsh test
cargo test --manifest-path ext/systempilot-native/Cargo.toml
nsh run --target windows
nsh run --target linux
nsh run --target macos
nsh run --target android
nsh run --target ios
nsh run --target web
nsh run --target gpui
nsh run --target tui
```

Package on a machine with the corresponding platform toolchain:

```sh
nsh package --target windows
nsh package --target linux
nsh package --target macos
nsh package --target android
nsh package --target ios
nsh package --target web
```

## Security model

1. Least privilege; no automatic elevation.
2. MVP telemetry is read-only.
3. Process termination, service changes, startup edits, firewall changes and file deletion are not exposed.
4. Unsupported APIs return unavailable capability flags; they are not simulated.
5. No remote control server or telemetry upload is enabled.
6. Future privileged operations must require explicit confirmation and an OS permission boundary.

## Architecture

- `App.tsx`: navigation and presentation.
- `ext/systempilot-native`: Rust NSH module and platform telemetry.
- `docs/ARCHITECTURE.md`: platform boundaries and security invariants.
- `docs/ROADMAP.md`: milestone plan.

## Current limitations

SystemPilot is an actively developed read-only monitoring MVP, not a full system-control suite. Linux GPU identity, dedicated VRAM capacity/usage and AMD GTT/shared-memory counters where exported, Linux RAM/swap/commit accounting, PCI/Linux accelerator discovery (including recognized NPU, TPU, DSP and FPGA signatures), battery capacity/status and TCP/UDP socket inventories are best-effort. Windows performs best-effort PnP/CIM accelerator discovery; Android and macOS infer integrated accelerator families from SoC/chip identity. These heuristics do not verify inference runtime support. Accelerator utilization, TOPS, memory bandwidth and active inference workloads are not reported. Read-only service/startup inventories exist for Linux, Windows and macOS; directory analysis and local foreground automation are implemented. Android/iOS native permission bridges and richer hardware adapters remain incomplete. Temperature sensors are best-effort and may be unavailable on mobile or virtualized targets. GPUI and TUI require target-specific verification. Build and runtime checks must be run on each target before claiming release readiness.


## Additional monitoring

Linux builds add best-effort battery, GPU identity/VRAM and TCP/UDP socket inventory from read-only kernel interfaces. GPU utilization is not claimed. Other platforms explicitly show unavailable data until native adapters are implemented. Settings and history can be backed up as JSON through an explicit clipboard action; settings import accepts only the versioned SystemPilot schema. Settings also provide an explicit privacy-filtered diagnostics export containing platform capability states, OS permission diagnostics, app-consent preferences, accelerator metadata and safety invariants; it excludes process lists, socket endpoints and file contents. Monitoring intervals are 5, 15, 30 or 60 seconds.


## Management and automation

- **Storage analyzer:** enter an absolute directory path on native targets. The scanner skips symlinks and is bounded to 5,000 entries and depth 5; capped results are explicitly marked partial.
- **Services:** Linux systemd unit-file inventory, Windows read-only Service Control Manager state inventory, and macOS read-only launchctl loaded-job inventory. These are inventories only; no service is started, stopped, enabled or disabled.
- **Startup:** Linux XDG autostart, Windows Registry Run-key and macOS LaunchAgents/LaunchDaemons inventories. Entries are never changed or executed.
- **Automation:** opt-in local CPU/memory/storage alerts, evaluated during foreground snapshots only. Default limits are 80% / 85% / 90%; each is user-adjustable from 50–99% in 1% or 5% increments and persisted locally. Thresholds are included in schema-checked settings backup/restore.
- **Security:** local app-event audit history (up to 100 events), not an OS-wide security audit log.
- **Keyboard:** refresh and page-navigation shortcuts via NSH keymap; shortcuts do not fire while text fields are being edited.
- **Interface language:** English only. No language selector, translation dictionary or RTL layout is included.


## User-controlled permissions

All 16 optional app capabilities start denied on a fresh installation. The Settings page provides individual grant/revoke controls and stores the permission profile locally; settings backup can include this profile when clipboard access is enabled by the user. Importing a profile also clears dependent UI state when a capability is denied. These controls are app-level consent preferences, not substitutes for OS permissions. Native platform adapters must still obey Android/iOS sandbox and runtime permissions, macOS privacy controls, Windows account/UAC boundaries and Linux file/device permissions. The Permission Center exposes each app-consent setting and clearly labels OS authorization separately. Native collection-boundary enforcement is implemented; per-OS permission request/status adapters remain explicit roadmap work.

The following operations are not grantable: process termination; service start, stop, enable or disable; startup modification; firewall mutation; automatic elevation; or remote telemetry upload. Windows service-state inventory uses read-only Service Control Manager queries. No startup registry values are changed.


## Operating-system permission diagnostics

Native snapshots expose a versioned, read-only permission diagnostic payload. Linux reports effective UID/capability and procfs/sysfs readability. Windows reports token integrity using read-only token-group inspection. macOS TCC, Android runtime permissions, iOS privacy authorization and Android/iOS document-picker grants remain explicitly not_checked until their native UI/framework bridges are integrated. Web reports host permission diagnostics as unsupported. These diagnostics never request access or elevate the process.


## Accelerator reporting boundaries

SystemPilot distinguishes hardware discovery from execution support. Linux accelerator records include `runtime_status: not_checked` and `utilization_status: not_exposed` until a compatible vendor runtime and a supported telemetry API are independently verified. Detection alone never claims that an NPU/TPU/DSP/FPGA can execute a model. No TOPS, utilization, memory capacity, or runtime compatibility is fabricated.


Windows also performs best-effort read-only PnP/CIM discovery for accelerator-class devices and known accelerator labels. Classification recognizes TPU, DSP, FPGA, NPU, VPU and generic AI accelerator signatures, rejects unrelated generic devices, and is covered by platform-independent unit tests. This is heuristic hardware inventory only; runtime compatibility and utilization remain unverified/unexposed.


On macOS, Apple Neural Engine is represented as an integrated capability inferred from Apple M-series chip identity. SystemPilot does not claim that the Neural Engine is separately enumerated, that Core ML can execute a workload, or that utilization is available.


On Android, SystemPilot reads SoC identity properties only and may infer integrated Google Tensor TPU, Qualcomm Hexagon DSP, MediaTek APU, Exynos NPU or Kirin NPU families. This is not direct accelerator enumeration and does not validate NNAPI/vendor runtime support or live utilization.


## Windows and macOS hardware inventory

Windows uses read-only WMI/CIM metadata for battery charge/state and display adapters. macOS uses `pmset -g batt` and `system_profiler SPDisplaysDataType -json` for battery and display-adapter metadata. Each inventory is gated by its own permission grant. VRAM may be unavailable on Windows providers or integrated graphics. Linux reports dedicated VRAM usage and GTT/shared-memory counters only when the DRM driver exports them; Windows reports adapter memory capacity only, while macOS reports System Profiler capacity labels and does not expose live GPU memory use through this adapter. Shared/unified memory is not added to physical RAM a second time. Neither adapter reports GPU utilization or changes system settings.


Windows hardware inventory runs only the WMI query permitted by the corresponding app-level grant. Denying battery access omits the battery query entirely; denying GPU access omits the display-adapter query entirely.


## Read-only file explorer

The Files page lists direct children of an explicitly entered directory path. Native listing requires the Directory analysis app grant, skips symlinks, caps each listing at 200 entries, and returns metadata only. It never opens file contents or mutates files. Browser/WASM reports unsupported. Android SAF and iOS security-scoped picker integrations remain pending; app consent does not bypass OS sandbox restrictions.


Linux kernels that expose `/proc/pressure/memory` also report PSI `some` stall averages (10/60/300 seconds) and cumulative stall time. PSI is a task-stall pressure signal, not memory capacity, utilization, or a forecast. Unsupported platforms show it as unavailable.


## Configurable resource history

The History page keeps the most recent 30, 60, 120 or 500 resource samples, selected by the user. The retention limit is stored locally, applies when restoring and recording samples, and trims older entries immediately when reduced. The selected limit is included in the versioned settings clipboard backup; imports validate the value and default older backups without this field to 30 samples. History remains on-device and is only persisted when Local history permission is granted.
