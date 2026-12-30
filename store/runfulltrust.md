# Microsoft Store `runFullTrust` Capability Justification — Node Desk

Node Desk (`AmityNode.NodeDesk`, Product ID `9PLXH228FFHZ`) is packaged as a Desktop Bridge (Electron) Win32 desktop application, which requires the `runFullTrust` restricted capability in `AppxManifest.xml`.

## Specific Reasons `runFullTrust` Is Needed
1. **Electron Desktop Runtime:** The app runs as a sandboxed Chromium/Electron Win32 process (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`) to provide native Windows desktop windowing, keyboard accounting shortcuts (`F2`–`F11`, `Alt+G`, `Ctrl+Up/Down`), and offline-tolerant UI rendering.
2. **Native Windows Printing & PDF Export:** The main process exposes two narrow IPC methods (`nodedesk:print` and `nodedesk:print-to-pdf`) to print A4 tax invoices, delivery orders, and financial statements via the Windows print spooler (`webContents.print`) and to save A4 PDFs to user-selected locations via the standard OS Save File dialog (`dialog.showSaveDialog`).
3. **User-Initiated Local Encrypted Backup (`.ndb`) & CSV Export:** Accountants can export and restore AES-256-GCM encrypted `.ndb` backup files and CSV reports exclusively to/from user-selected folders—never writing to the installation directory.
4. **Opening External Support Links:** External links (`https://amitynode.com`, WhatsApp support, and `mailto:`) are delegated to the user's default system browser via `shell.openExternal`.

## Security Controls
- No elevated/administrator privileges are requested or required.
- No background services, kernel drivers, registry modifications, or self-updaters are included in the Microsoft Store build.
- All cloud accounting data is synced over HTTPS/TLS with server-side Row-Level Security (RLS).
