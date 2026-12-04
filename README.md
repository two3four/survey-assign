# Survey assignment app

Pulls pending survey rows from the **GPC Master** Google Sheet (Status Name = "سروے زیرِ التواء"),
lets the admin assign them to staff, and lets staff copy the Process ID and phone number,
attach 2 screenshots or 1 KML, and add geometry before submitting. The admin then approves or rejects.

Workflow state (assignee, status, attachments, geometry, review) is stored in an **Assignments** tab that the app
creates in the same sheet. The Master Sheet is only read, never changed.

## One-time setup

1. **Google service account**
   - In Google Cloud Console, create a project, enable the *Google Sheets API*, and create a service account.
   - Create a JSON key and paste the whole JSON (one line) into `GOOGLE_SERVICE_ACCOUNT_JSON`.
   - Open the GPC Master sheet, click Share, and add the service account email (ends in `iam.gserviceaccount.com`) as **Editor**.
     The sheet is currently unlisted, so this share is required.
2. **Environment variables**: copy `.env.example` values into Vercel (Project → Settings → Environment Variables). Set real passwords and a random `SESSION_SECRET`.
3. **Attachments storage**: in Vercel, Storage → create a **Blob** store and connect it to the project. This sets `BLOB_READ_WRITE_TOKEN`.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev
```

## Deploy

1. Create a GitHub repo and push this folder.
2. In Vercel, click Add New → Project, import the repo, and deploy. Vercel detects Next.js automatically.

## Rules enforced in code

- A submission needs (at least 2 image files OR 1 KML file) AND geometry (KML coordinates, or at least 3 valid `lat,lng` lines).
- Staff can only see and submit rows assigned to them.
- Approved rows cannot be reassigned or resubmitted.

## Known limits

- Attachment URLs from Vercel Blob are public-but-unguessable. Tell me if you need private storage.
- Uploads are limited to 4 MB per file (Vercel's request body limit is about 4.5 MB total).
- Passwords sit in an environment variable in plain text. Hashing them is a reasonable next step.
- Two admins assigning at the same moment could overwrite each other's row. This is fine for a small team.
