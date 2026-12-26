import { contextBridge, ipcRenderer } from "electron";
import type { KeraApi } from "../shared/types";

const call = (name: string) => (...args: unknown[]) => ipcRenderer.invoke(name, ...args);
const on = (name: string) => (cb: (v: any) => void) => {
  const f = (_: unknown, v: unknown) => cb(v);
  ipcRenderer.on(name, f);
  return () => { ipcRenderer.off(name, f); };
};
const methods = ["status", "startEngine", "openEngineDownload", "pull", "cancelPull", "deleteModel", "saveSettings", "createVault", "unlock", "checkAnswers", "resetPassword", "changePassword", "changeQuestions", "lock", "erase", "chooseBackup", "backupNow", "restore", "exportJournal", "notes", "saveNote", "reminders", "addReminder", "finishReminder", "deleteReminder", "previewAlert", "saveChatReminder", "proposeNote", "proposeReminder", "openReminderLink", "translate", "freeModel", "about", "saveAbout", "forget", "saveChatMemory", "saveChatNote", "setChatJournal", "chats", "chat", "createChat", "renameChat", "deleteChat", "addDoc", "removeDoc", "send", "retry", "stop", "activeChats", "copy"] as const;
const api = Object.fromEntries(methods.map((m) => [m, call(m)]));

contextBridge.exposeInMainWorld("kera", { ...api, 
  touch: () => ipcRenderer.send("touch"),
  flushed: () => ipcRenderer.send("flushed"),
  saveNoteNow: (date: string, text: string) => { ipcRenderer.sendSync("save-note-now", date, text); },
  onLoad: on("load"), onFlush: on("flush"), onReminders: on("reminders"), onPull: on("pull-event"), onChat: on("chat-event"), onCommand: on("command") } as unknown as KeraApi);
contextBridge.exposeInMainWorld("bubble", {
  down: () => ipcRenderer.send("bubble-down"),
  move: () => ipcRenderer.send("bubble-move"),
  up: () => ipcRenderer.send("bubble-up"),
  menu: () => ipcRenderer.send("bubble-menu"),
  toggle: () => ipcRenderer.send("bubble-toggle"),
  onBusy: on("busy"),
  onTheme: on("theme"),
});
contextBridge.exposeInMainWorld("reminder", {
  ready: () => ipcRenderer.send("alert-ready"),
  done: (id: string) => ipcRenderer.send("alert-done", id),
  snooze: (id: string) => ipcRenderer.send("alert-snooze", id),
  open: () => ipcRenderer.send("alert-open"),
  onAlert: on("alert"),
  onTheme: on("theme"),
});
