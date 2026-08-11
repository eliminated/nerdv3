# Phase 3 spike — R1: programmatic Focus / Do Not Disturb on Windows 11

**Date:** 2026-08-11 · **Machine:** Windows 11 Home 10.0.26200.8875 · **Status:** ANSWERED
**Question (masterplan §9 R1, §7 Phase 3):** can Focus Assist / Do Not Disturb be enabled
programmatically from an Electron main process — and if not, can its state at least be
detected honestly?

## The answer

| Capability | Verdict | Evidence |
|---|---|---|
| **Enable DND / a focus session** | **NO — partner-gated** | `Windows.UI.Shell.FocusSessionManager` exists and reports `IsSupported=True`, but `TryStartFocusSession` throws `UnauthorizedAccessException: Feature com.microsoft.windows.focussessionmanager.1 is not available` and `DeactivateFocus` throws `Access is denied`. It is a **Limited Access Feature**; `LimitedAccessFeatures.TryUnlockFeature` with a placeholder token returns status `Unknown` — tokens are issued by Microsoft to approved partners (the Clock app), with no public path. |
| **Detect DND state** | **NO — the documented reads are blind** | With Do Not Disturb manually ON (verified by Isaac at the keyboard): `SHQueryUserNotificationState` returns **5** (`QUNS_ACCEPTS_NOTIFICATIONS`) and `FocusSessionManager.IsFocusActive` returns **False**. The only signal that moves at all is one 116-byte **undocumented binary blob** (`windows.data.donotdisturb.quiethourssettings` under a per-machine GUID in `CloudStore`), confirmed by registry diff across a manual toggle. |
| **Deep-link the user to the DND page** | **YES** | `ms-settings:quiethours` opens Settings on the Focus / Do Not Disturb page on build 26200 — verified by Isaac. |
| **Suppress the app's OWN notifications** | **YES, trivially** | They are ours; today the app emits none at all. |

R1 anticipated only the first row ("no documented public API to *enable*"). The spike's real
finding is the second: **the masterplan's fallback — "detect Focus Assist state and warn when
it is off" — is also unimplementable honestly on current Windows 11.** `SHQueryUserNotificationState`
tracks the legacy Win10-era states and fullscreen/presentation modes, not the Win11 DND toggle;
`IsFocusActive` tracks focus *sessions* (and its manager is partner-gated anyway).

## Routes considered and rejected

- **Parsing the CloudStore blob.** Undocumented format, undocumented store, per-machine GUID in
  the key path. This is precisely the "fragile hook" class focus-enforcement.md tells us to
  avoid, and a wrong parse would make the app *claim* a state it cannot know — an honesty-rule
  violation with no recovery story. Rejected.
- **The WNF route** (`NtUpdateWnfStateData` on `WNF_SHEL_QUIET_MOMENT_...`, the Win10 trick).
  Undocumented NT internals, known to have churned across Win11 builds, and write-shaped —
  everything the fail-open rule exists to keep out of a study app. Rejected without probing.
- **Waiting on the LAF token.** `TryStartFocusSession(endTime)` is a *documented, clean, one-call*
  API that fits our session model exactly (it takes an end time; `DeactivateFocus` on early end).
  If Microsoft ever opens the feature, adopting it is a day's work. Recorded as the future path,
  not a plan.

## What this decides for Phase 3 (Tier 1)

Notification-suppression scope, per masterplan §7 Phase 3 ("the spike's result determines the
notification-suppression scope"):

1. **Ship:** suppression of the app's own notifications (it already emits none; keep it that way
   during focused sessions by construction).
2. **Ship:** a **deep link** to `ms-settings:quiethours` from the focused-session flow, with
   honest copy — *"Windows doesn't let apps turn on Do Not Disturb. Turn it on here."*
3. **Cut:** Focus Assist / DND **state detection**, and with it the planned "warn when it is
   off". The UI must not claim to know the state, in either direction. (Deviation recorded in
   masterplan §10; capability matrix row corrected.)
4. **Unchanged:** everything else in the Phase 3 scope is Win32 and verified available —
   borderless fullscreen topmost, `SetThreadExecutionState`, focus-loss detection via blur
   events, exit friction, fail-open watchdog.

## Bridge note (for whichever Phase 3 task first needs Windows APIs)

WinRT projection works from **Windows PowerShell 5.1** (`powershell.exe`) and does **not** work
from PowerShell 7 (`pwsh`). Win32 calls (`SHQueryUserNotificationState`) work from either via
`Add-Type` P/Invoke. Nothing in the revised Tier 1 scope needs either bridge at runtime — the
deep link is `shell.openExternal('ms-settings:quiethours')`, which Electron does natively.

## Probe transcript (condensed; all run on this machine, output seen)

```
SHQueryUserNotificationState        → hr=0 state=5            (DND off)
FocusSessionManager.IsSupported     → True
FocusSessionManager.GetDefault()    → ok; IsFocusActive=False
TryStartFocusSession(now+2min)      → UnauthorizedAccessException:
                                      "Feature com.microsoft.windows.focussessionmanager.1
                                       is not available"
DeactivateFocus()                   → "Access is denied."
LimitedAccessFeatures.TryUnlockFeature('com.microsoft.windows.focussessionmanager', …)
                                    → Status=Unknown
ms-settings:quiethours              → opens Focus / DND page   (verified by Isaac)
SHQueryUserNotificationState        → state=5                  (DND ON — blind)
FocusSessionManager.IsFocusActive   → False                    (DND ON — blind)
registry diff across manual toggle  → exactly one value changes:
  CloudStore\…{GUID}$windows.data.donotdisturb.quiethourssettings\…\unsetenv (116-byte blob)
```
