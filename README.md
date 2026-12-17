# Wardrobe

A personal clothes catalogue that runs as an installable web app (PWA). It has no backend, and all data and photos live in the browser's IndexedDB on the phone.

## Setup (one time)
1. Create a **public** GitHub repo (free GitHub Pages needs one) and push this folder to it.
2. In the repo, go to Settings → Pages → Source: "Deploy from a branch", choose `main` and `/ (root)`.
3. On your Android phone, open `https://<user>.github.io/<repo>/` in Chrome, then ⋮ → "Add to home screen" / "Install app".

The repo only holds the app code. Your clothes, outfits and photos never leave the phone unless you export a backup.

## Backups
Settings → "Export backup file" downloads a `.json` file with everything, photos included. Upload it to Google Drive.
"Restore from backup file" replaces all data on the phone with the file's contents.
If you clear Chrome's site data or uninstall the app, the data on the phone is gone and only a backup brings it back.

## Customising
Default lists (categories, fibres and their class, weaves, colours) are in `config.js`. You can also edit them in-app under Settings, where they're saved on the phone.
"Plastic" means the fibres listed under `synthetic`.

## Run locally
    python3 -m http.server 8000   # then open http://localhost:8000
