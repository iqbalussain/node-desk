# Privacy Policy & End-User License Agreement (EULA) — Node Desk ERP

**Public URL (enter in Microsoft Partner Center):** `https://amitynode.com/node-desk-privacy`  
**Effective Date:** December 30, 2026 (Version `2026-12-30`)  
**Publisher:** Amity Node ([https://amitynode.com](https://amitynode.com)), operated by Seyed Ussain Iqbal, Muscat, Sultanate of Oman  
**Support & Privacy Contact:** `iqbalussain@gmail.com` | WhatsApp: `+968 78301334`

---

## 1. Overview
This Privacy Policy and End-User License Agreement (EULA) explains how Amity Node collects, stores, secures, shares, and processes data when you download, install, or use **Node Desk ERP** (Windows Desktop / Microsoft Store, Web, or Mobile). By creating an account or checking "I Agree", you consent to these terms.

## 2. Information We Collect
To provide cloud-synced double-entry accounting, inventory, and Oman 5% VAT invoicing services, we collect and process:
- **Account & Identity Data:** Your full name, email address, encrypted login credentials, assigned workspace role (**Admin**, **Accountant**, or **Viewer**), and privacy-policy consent timestamps.
- **Company Profile Data:** Company legal name, Commercial Registration (CR No.), VATIN/TRN, address, phone number, business email, and uploaded company logo.
- **Financial & Operational Records:** Vouchers (Contra, Payment, Receipt, Journal, Sales, Purchase), quotations, delivery orders, tax invoices, credit/debit notes, chart of accounts/ledgers, stock items, godowns, and customer/supplier directories entered by authorized users.
- **Subscription & Audit Data:** Subscription status, plan name, trial/validity dates, grace period status, and immutable activity audit logs (user ID, action, timestamp, before/after JSON snapshots) for security and accountability.

## 3. How We Use Your Data
Your data is processed strictly to:
- Operate, sync, and back up your company workspace across your authorized devices.
- Generate A4/PDF tax invoices, delivery orders, financial statements, and Oman 5% VAT returns.
- Enforce multi-tenant company isolation, role-based access control (**Admin**, **Accountant**, **Viewer**), and server-side 15-day free trial or active monthly subscription status.
- Provide customer support and security auditing.

We **do not** sell, rent, or share your personal or business data with advertisers, data brokers, or unrelated third parties.

## 4. Data Storage, Third-Party Service Providers & Security
Your data is processed only by the following infrastructure providers necessary to deliver the service:
- **Cloud Database & Authentication — Supabase (AWS Europe — Ireland, `eu-west-1`):** All account, company, and accounting data is stored in PostgreSQL hosted by **Supabase** in the `eu-west-1` (Ireland) region. All network traffic is encrypted in transit using HTTPS/TLS, and each company workspace is strictly isolated using database-level Row-Level Security (RLS).
- **Transactional Email (SMTP) — Supabase Built-In Auth Email Service:** Used solely to send account confirmation and password-reset emails to your registered email address.
- **Fonts & Icons — Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`):** Used to load interface fonts and icons. Receives standard HTTP request headers only; no financial or account records are sent to Google.
- **User-Initiated External Links (`amitynode.com` and WhatsApp `wa.me`):** Opened in your default browser only when you explicitly click a support or share button.
- **Encrypted Local Backups (`.ndb`):** Optional local backups exported by Admins are encrypted with **AES-256-GCM** and **SHA-256** integrity verification and saved only to folders you choose on your device.

## 5. Free Trial, Subscription & Account Lock
- New company workspaces include a **15-day free trial** with full access, enforced by the server clock.
- After the trial or monthly billing period expires (plus any configured grace period), the workspace automatically switches to **Read-Only / Locked** status until renewed with Amity Node.
- Locking a workspace does not delete your data; historical records remain preserved until you renew or request deletion.

## 6. Your Rights & Data Control (Oman PDPL)
Under applicable data protection laws—including Oman's Personal Data Protection Law (Royal Decree No. 6/2022)—you have the right to:
- **Access & Export:** View your company records and export encrypted `.ndb` backups or CSV/PDF reports while your workspace is active.
- **Correction:** Update inaccurate company or user details directly inside the app.
- **Withdrawal of Consent & Account Deletion:** Request permanent deletion of your account and associated personal data by emailing `iqbalussain@gmail.com` from your registered email address. Requests are typically processed within 30 days, subject to applicable legal or tax record-retention obligations.

## 7. Changes to This Policy
Material updates will be reflected by updating the Effective Date above and, where required, requesting renewed acceptance inside Node Desk ERP.
