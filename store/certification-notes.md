# Microsoft Partner Center — Notes for Certification

*(Paste the text below into Partner Center → Submission → Properties / Notes for Certification. Enter the reviewer demo email and password ONLY in Partner Center's dedicated **Credentials** table, never inside the Description text.)*

---

Node Desk (by Amity Node) is a cloud-synced double-entry accounting, inventory, and Oman 5% VAT invoicing desktop application for SMEs.

### Sign-In Instructions
1. Launch **Node Desk** from the Start menu (an active internet connection is required).
2. On the **Sign In to Workspace** screen, enter the dedicated Store reviewer account provided in the **Credentials** section below:
   - Email: `[DEMO_REVIEWER_EMAIL]`
   - Password: `[DEMO_REVIEWER_PASSWORD]`
3. Click **Sign In**. Email verification is already completed for this reviewer account (no confirmation code is required).
4. The app opens directly into the isolated sample workspace **Node Desk Demo Trading LLC** (sample data only, pre-populated with current-month unlocked entries).

### What to Test
1. **Executive Gateway Dashboard (`/`):** Verify live Cash & Bank Liquidity, Net Profit Margin, Period Net VAT Payable, Receivables vs. Payables ratio, and Recent Vouchers.
2. **Applications Launcher:** Click the center Node Desk emblem on the bottom dock to open all 24 ERP modules.
3. **Sales & Purchases:** Open **Document Chain (`F8`)**, **Quotations**, **Delivery Notes**, or **Purchase Bills (`F9`)** to create or edit a transaction and verify automatic 3-decimal OMR & 5% VAT calculations.
4. **Double-Entry Vouchers:** Open **Payment (`F5`)**, **Receipt (`F6`)**, **Contra (`F4`)**, or **Journal (`F7`)** and post a balanced entry (`Total Debit = Total Credit`).
5. **Reports & A4 Print/PDF:** Open **Day Book**, **Financial Reports**, or **Oman 5% VAT Return** and test **Preview A4 / Print / Save PDF**.
6. **Encrypted Backup:** Open **Backup & Cloud Sync** and export an AES-256-GCM encrypted `.ndb` backup file to a user folder.

### How the Free Trial & Server-Side Lock Work
- Normal newly created company workspaces receive a **15-day free trial** enforced server-side against the database server clock (users cannot modify their own trial expiry or bypass it by changing the Windows clock).
- After the 15-day trial (plus a 3-day grace period) expires, writes are blocked server-side and the workspace displays a read-only lock screen until renewed with Amity Node; historical data is preserved.
- The dedicated reviewer workspace (**Node Desk Demo Trading LLC**) has its trial validity extended to **12 months** so certification and follow-up reviews are never interrupted.

### Compliance & Support
- Privacy Policy URL: `https://amitynode.com/node-desk-privacy`
- Reviewer support contact: `iqbalussain@gmail.com` | `+968 78301334`

---

### Partner Center Credentials Table (`+ New credential`)
| Name | Value |
| --- | --- |
| `Email` | `[DEMO_REVIEWER_EMAIL]` |
| `Password` | `[DEMO_REVIEWER_PASSWORD]` |
