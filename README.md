# EdgeTabsPlus

An open-source, privacy-first Manifest V3 browser extension for Microsoft Edge that automatically organizes and color-codes tabs into groups using local domain and wildcard rules.

![EdgeTabsPlus](assets/Banner.png)

## Key Features
- **Rule-Based Auto-Grouping & Ungrouping:** Automatically groups tabs matching configured domains or wildcard patterns (e.g., `*.github.com`, `jira.company.com`) and ungroups tabs when navigating away to non-matching URLs or internal browser pages.
- **Color-Coded Tab Groups:** Assigns custom group titles and native Edge tab group colors (`grey`, `blue`, `red`, `yellow`, `green`, `pink`, `purple`, `cyan`, `orange`).
- **One-Click Settings Access:** Click the **EdgeTabsPlus** icon in the toolbar or Extensions menu to open the rules dashboard immediately.
- **100% Local Persistence:** Stores rules on-device in `chrome.storage.local` with zero external servers, accounts, or analytics telemetry.
- **JSON Import / Export:** Back up and restore rule sets (`edgetabsplus-rules.json`) from the Options page with strict schema validation.

## Security & Permissions
EdgeTabsPlus is designed with least-privilege Manifest V3 architecture suitable for enterprise environments:
- `tabs` — Reads tab URLs, group IDs, and window context to apply matching rules.
- `tabGroups` — Creates, updates, and ungroups tab groups in the active window.
- `storage` — Saves and loads user-defined rules locally via `chrome.storage.local`.

No host permissions (`<all_urls>`), content scripts, external network requests, remote code execution, or telemetry are used.

## Installation

### From Microsoft Edge Add-ons
Install directly from the [EdgeTabsPlus store listing](https://microsoftedge.microsoft.com/addons/detail/edgetabsplus/hlhlpagnjigkodiegmfinnbekiecfjdf).

### From Release Archive (Manual / Unpacked)
1. Download `EdgeTabsPlus-v1.2.0.zip` (and optionally verify against `SHA256SUMS.txt`).
2. Extract the archive to a local folder.
3. Open `edge://extensions` in Microsoft Edge.
4. Enable **Developer mode**, click **Load unpacked**, and select the extracted folder.

## Building a Clean Release Package
```bash
zip -r EdgeTabsPlus-v1.2.0.zip manifest.json background.js options.html options.js icons/ LICENSE -x "*.DS_Store" "*__MACOSX*"
shasum -a 256 EdgeTabsPlus-v1.2.0.zip > SHA256SUMS.txt