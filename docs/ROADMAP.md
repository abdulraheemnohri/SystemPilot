# Delivery roadmap

## Milestone 0 — MVP and verification
- [x] NSH TSX application shell and responsive navigation
- [x] Rust native module and read-only telemetry snapshots
- [x] Explicit browser/WASM unsupported capability response
- [x] Read-only process inventory and detail inspection
- [x] Rust and NSH headless test scaffolds
- [ ] Verify CI on the latest commit and fix all failures
- [ ] Verify Android, iOS, Windows, Linux, macOS, GPUI and TUI builds independently

## Milestone 1 — Monitoring
- [x] Opt-in 5/15/30-second foreground refresh with lifecycle-aware pause/resume
- [x] Local resource history capped at 30 samples and user-controlled persistence
- [x] CPU, memory and storage trend visualization
- [x] CPU core inventory and frequencies where exposed
- [x] Best-effort temperature sensor inventory
- [x] Network interface counters and mounted volume capacity
- [x] Linux GPU identity/VRAM, best-effort NPU/TPU/DSP/FPGA accelerator identification, battery and TCP/UDP endpoint inventory
- [x] Windows read-only Win32_Battery and Win32_VideoController inventory, independently gated at query construction by battery/GPU grants
- [x] macOS read-only pmset battery state and System Profiler display adapter inventory, independently gated by battery/GPU grants
- [x] Regression coverage for Windows command argument ownership and macOS discharging-state parsing
- [x] Separate accelerator hardware detection from unverified runtime and unavailable utilization status
- [x] Bounded directory usage analysis with symlink skipping and traversal limits
- [ ] OS-managed background sampling service, subject to platform lifecycle rules

## Milestone 2 — Read-only system inventory
- [x] Process search, sorting and detail inspection
- [x] Linux systemd unit-file inventory
- [x] Windows Service Control Manager state inventory (read-only)
- [x] macOS launchctl loaded-job inventory (read-only)
- [x] Linux, Windows and macOS startup-entry inventory (read-only)
- [x] Local app-event audit history
- [ ] Expand native GPU, AI accelerator, battery, service and startup adapters on iOS; validate on real devices
- [x] Add Android read-only SoC identity inference for Google Tensor, Qualcomm, MediaTek, Exynos and Kirin integrated AI accelerator families
- [x] Add macOS Apple Neural Engine integrated-capability inference from Apple M-series chip identity, clearly separated from device enumeration and runtime validation
- [x] Add best-effort read-only Windows PnP/CIM accelerator discovery with explicit runtime-not-checked status
- [x] Add cross-platform unit coverage for Windows accelerator family classification and unknown-device rejection
- [x] Read-only direct-child file explorer with native permission enforcement, symlink skipping and 200-entry cap
- [x] Add client-side file explorer name/path search, folder/file filters and stable name/size sorting without additional filesystem reads
- [x] Richer disk analysis (read-only): per-volume used/free percentages, filesystem type, storage media kind and removable-media status where the OS exposes them; zero-capacity percentages are bounded safely

## Milestone 3 — Automation and extensibility
- [x] English-only interface; translation and language-selection layers removed
- [x] Foreground local CPU/memory/storage threshold rules
- [x] Clipboard JSON export and schema-checked settings import
- [x] Keyboard shortcuts and accessible input labels
- [ ] Signed plugin manifests, capability declarations and runtime enforcement
- [ ] Accessibility audit on every target

## Milestone 4 — Permissions and platform coverage
- [x] Central catalog of 16 user-configurable app capabilities
- [x] Deny-by-default app consent, individual grant/revoke and local persistence
- [x] Permission profile included in settings backup/restore
- [x] Native collector enforcement for OS telemetry inventories
- [x] Directory scanner rejects calls without an explicit app grant
- [x] Destructive capabilities are not grantable
- [x] Permission Center explains app consent versus OS authorization
- [x] Platform limitation guidance for Android, iOS, Windows, macOS, Linux, Web, GPUI and TUI
- [x] Confirm current Android read-only inventory requires no additional runtime permissions; SAF access is granted explicitly through the system document picker
- [x] Add Android Storage Access Framework folder picker using NSH Activity result bridge; request and persist read-only URI grants in app-private storage
- [x] Enumerate SAF document-tree children using metadata-only ContentResolver queries, capped at 200 results
- [x] Add nested folder navigation and saved-grant restoration in the Files page
- [x] Add explicit persisted URI grant revocation and local grant-record removal
- [ ] Validate SAF behavior, revoked-grant recovery and provider compatibility on Android devices
- [ ] Implement iOS privacy usage descriptions and supported entitlement/status reporting (requires Xcode target configuration)
- [ ] Implement macOS TCC status/request integration through app-specific public APIs (requires signed app target and entitlement configuration)
- [x] Read-only Windows token-integrity reporting; per-key registry access remains unchecked
- [x] Read-only Linux effective UID, capability-mask and procfs/sysfs readability diagnostics
- [x] Add versioned OS diagnostic schema and status vocabulary: granted, denied, restricted, not_required, unsupported, not_checked, error
- [ ] Add Android/iOS/macOS permission integration tests on physical/emulated targets
- [ ] Add cross-platform NPU/TPU/DSP/VPU/FPGA detection through supported OS APIs and vendor SDKs without mandatory runtime dependencies
- [x] Add native-boundary directory-consent regression test proving denied scans do not resolve or read the requested path
- [x] Add native collector-gate regression tests proving denied source closures are never invoked; platform-specific OS-source instrumentation remains pending

## Milestone 5 — Release engineering
- [ ] Platform-specific CI runners, SDK setup and artifact builds
- [ ] Native screenshots and light/dark UI review
- [ ] Installers, package signing and update strategy
- [ ] Threat model, dependency audit and independent security review
- [ ] Release checklist and documented platform support matrix

## Security invariants
- All optional app capabilities default to denied.
- App consent is not represented as an operating-system permission grant.
- Native collection is gated at the Rust boundary; missing or malformed grants are denied.
- Directory scans require an explicit grant on every native call.
- No automatic privilege escalation, process termination, service mutation, startup mutation, firewall mutation or remote telemetry upload.
- Unsupported platform capabilities are reported honestly, never simulated.


## Permission diagnostics implementation update

- [x] Versioned, read-only OS permission diagnostic payload included in native snapshots.
- [x] Linux effective UID, effective capability mask, procfs and sysfs readability checks.
- [x] Windows token integrity inspection without elevation.
- [x] macOS TCC explicitly remains not_checked rather than reading private TCC databases.
- [x] Android/iOS sandbox status disclosed; runtime permission and file-picker APIs remain not_checked until platform UI bridges are added.
- [x] Web host permission diagnostics explicitly unsupported.


## UI refresh

- [x] Updated responsive navigation with compact icon tiles and active-page state.
- [x] Added persistent local-only and read-only status indicators.
- [x] Added a dashboard overview hero with runtime platform and permission count.
- [x] Refined metric cards with visual indicators, bounded progress bars and clearer hierarchy.
- [x] Improved desktop sidebar, mobile navigation spacing and top-bar hierarchy.


## Platform integration readiness (honest support boundary)

- Android runtime permission prompts still require integration through NSH permission APIs. The Android Storage Access Framework folder picker now uses NSH’s Activity-result bridge and persists read-only URI grants; document-tree enumeration, revocation UI and device validation remain pending.
- iOS privacy authorization, security-scoped document access and Core ML device enumeration require a native Swift/Xcode target and NSH bridge. The Rust iOS cross-check is not an iOS application build and does not provide those APIs.
- macOS TCC authorization must use each framework's public authorization APIs in a signed app target. Generic TCC database inspection is prohibited.
- Windows resource access is path/key/service-specific. Token integrity alone is not proof of access; diagnostics must probe only user-selected resources and must never elevate.
- GPU, battery and accelerator inventories remain platform-specific best-effort data. Empty results mean not detected or unsupported, not proof that hardware is absent.
- No OS-managed background sampler is claimed until a platform service/worker is implemented and validated against OS lifecycle restrictions.
- Plugin execution remains disabled until a signed manifest format, trust-root management, capability allow-list, revocation and sandbox enforcement are implemented and tested.
- Release artifacts remain unverified until each target has a native build, signing configuration, install test and artifact retention workflow.

- [x] Fix Windows PowerShell owned-String argument construction and macOS battery fixture newline before final platform verification.
