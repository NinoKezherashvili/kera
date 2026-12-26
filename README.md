# Kera

A private journal, reminders and AI chat for your Mac. The model runs on your computer, and your chats and documents stay there.

## Install

You need a Mac and about 10 GB of free disk space.

1. Install **Node.js** (the LTS version, 22.12 or newer) from https://nodejs.org
2. Install **Ollama** from https://ollama.com/download, move it to Applications and open it once.
3. Unzip this folder on your Desktop, open **Terminal** and paste:

       cd ~/Desktop/kera && npm install && npm run install-app

## Update from an older version

1. Put the old `kera` folder from your Desktop in the Trash, and any old `kera.zip`.
2. Unzip the new one on your Desktop.
3. Run the same command as above. It closes the old Kera, replaces it and opens the new one.

Chats, documents, settings and models are kept. They are not in the `kera` folder.

When Kera is installed you can delete the folder.

## Everyday use

- Click the floating button to open or hide Kera. Drag it anywhere. Right-click it for options.
- Control + Option + K does the same from the keyboard.
- Closing the window only hides it. To quit, right-click the button and choose Quit Kera.

## Remove Kera completely

Open Settings > Start over > Erase everything, then move Kera from Applications to the Trash. Moving only the app to the Trash keeps your data. To free the model's space too, delete the model in Settings first.

## Memory use

The model takes several GB while it answers. Kera gives that memory back two minutes after the last reply (Settings > Model), and when you hide, lock or quit it. If the Mac is short of memory, Kera holds your message and names the apps that use the most.

## Where things are stored

- Chats and document text: `~/Library/Application Support/Kera/data`. Encrypted with AES-256-GCM. The key is locked by your password and, separately, by your three answers (scrypt). Not encrypted: settings, your name, your three questions, reminder times, and the dates in journal file names. Turn on FileVault too.
- Models: in Ollama's folder, `~/.ollama`.

## Development

- `npm start` runs the app without installing it.
- `npm test` runs the logic tests.
- `npm run dmg` makes a .dmg to share. Without a paid Apple signing certificate, other Macs will show a warning.

| Folder | What it holds |
|---|---|
| `src/main/main.ts` | Windows, floating button, privacy lock, downloads, replies |
| `src/main/prompt.ts` | The instructions the model gets, and which document parts go with them |
| `src/main/ollama.ts` | Talks to Ollama on this Mac |
| `src/main/store.ts` | Saves chats and documents |
| `src/main/vault.ts` | Password, answers and encryption |
| `src/main/load.ts` | Reads how full the Mac's memory is |
| `src/main/reminders.ts` | When reminders ring |
| `src/main/backup.ts` | Backup, restore and export |
| `src/shared/translate.ts` | Recognizes "translate this document" |
| `src/shared/about.ts` | Personal details, the lists to choose from, and "remember that" |
| `src/shared/journalNote.ts` | Understands "add to my journal" |
| `src/shared/remind.ts` | Understands "remind me tomorrow at 10" |
| `src/shared/theme.ts` | Colors |
| `src/shared/models.ts` | The model list and recommendation. Add new models here |
| `src/renderer/` | The screens (React) |
