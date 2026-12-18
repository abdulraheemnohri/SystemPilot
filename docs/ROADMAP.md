# Delivery roadmap

## Milestone 0 — MVP
- [x] NSH TSX application shell and responsive navigation
- [x] Rust native module
- [x] CPU, memory, storage, uptime, hostname and process snapshot on non-WASM targets
- [x] Explicit web unsupported capability response
- [x] Read-only process inventory
- [x] Rust and NSH headless test scaffolds
- [ ] Run NSH checks and tests on a real build host
- [ ] Verify Android, iOS, Windows, Linux, macOS, GPUI and TUI independently

## Milestone 1 — Monitoring
- [x] Opt-in 5/15/30-second refresh cadence with cancellation and lifecycle-aware pause/resume
- [x] Persistent on-device resource sample history (manual capture, last 30 samples)
- [x] Local CPU, memory and storage trend charts (last 12 of up to 30 saved samples) with persistent storage
- [x] Clear local resource history with persistence
- [x] CPU core inventory and frequencies
- [x] Temperature sensor inventory (best-effort OS sensor API)
- [x] Network interfaces and cumulative traffic counters
- [x] Storage volume inventory and capacity breakdown
- [x] Linux sysfs GPU inventory (device IDs and VRAM where exposed); other platforms report unavailable
- [x] Linux sysfs battery status and capacity; other platforms report unavailable
- [x] Native directory usage analyzer with explicit path entry, symlink skipping, depth and entry caps; web reports unsupported
- [ ] OS-managed persistent sampling service (background execution remains platform-specific)

## Milestone 2 — System management
- [x] Read-only process detail inspection
- [x] Process inventory search by name/PID and CPU, memory or name sorting
- [ ] Safe process termination with confirmation and audit trail (intentionally excluded from the read-only MVP)
- [x] Linux read-only systemd unit-file inventory (runtime state is not inferred)
- [ ] Service control (intentionally excluded from the read-only MVP)
- [x] Linux user/system XDG autostart entry inventory
- [ ] File explorer and disk analyzer
- [x] Local app-event audit trail (not an OS security log; no privileged actions exist)

## Milestone 3 — Automation and extensibility
- [x] Foreground local threshold rules for CPU, memory and storage; evaluated on snapshots (no background scheduler)
- [ ] Signed plugin manifests and capability declarations
- [x] Clipboard JSON export for resource history and settings; schema-checked settings import
- [x] Keyboard shortcuts for refresh and page navigation; Urdu navigation labels and accessible input labels
- [x] Offline interface localization foundation with English default and Urdu, Arabic, Spanish and French language choices for translated interface strings
- [ ] Complete translation coverage audit, locale-specific date/number formatting and target-by-target accessibility audit

## Milestone 4 — Permission and platform coverage\n- [x] Local user-controlled permission preferences, deny-by-default, per-capability grant/revoke and settings backup support\n- [x] Explicit non-grantable destructive capabilities: process termination, service enable/disable, startup modification and automatic elevation\n- [x] Windows read-only Service Control Manager state parsing and read-only startup registry inventory\n- [x] Enforce app permission decisions at the native collection boundary; denied collectors are skipped and denied directory scans are rejected\n- [ ] Add native OS permission request/status adapters for Android, iOS, macOS, Windows and Linux where each OS exposes a permission model\n- [ ] Add permission-specific integration tests on every supported platform\n- [ ] Add OS-specific permission status adapters and interactive prompts where supported; app-level grants do not substitute for OS grants\n\n## Milestone 5 — Release
- [ ] Platform-specific CI runners and SDK setup
- [ ] Native screenshots and UI review in light/dark appearances
- [ ] Installers and signed packages
- [ ] Security review and release checklist

## Native permission enforcement
- Native snapshot API requires the locally stored grant map. Missing, malformed or false grants are denied.
- CPU/memory, process, CPU-core, disk, network, sensor, battery, GPU, socket, service and startup collection is conditional on the matching grant.
- Directory usage rejects native calls unless the directory-analysis grant is passed.
- Host OS privacy prompts and sandbox access remain separate platform integration work.
