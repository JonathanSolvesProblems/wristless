// "Saved on this laptop" is not the whole truth in a folder that a cloud drive copies. This names
// the drive when a folder sits inside one, so the consent box and the terminal can say so.
// Folder names as the drives make them: "OneDrive", "OneDrive - Company", "Dropbox (Personal)",
// and on a Mac "OneDrive-Personal" or "GoogleDrive-name" inside CloudStorage.
const DRIVES = [
  ['OneDrive', /[\\/](onedrive( [^\\/]*)?|cloudstorage[\\/]onedrive[^\\/]*)([\\/]|$)/i],
  ['Dropbox', /[\\/](dropbox( [^\\/]*)?|cloudstorage[\\/]dropbox[^\\/]*)([\\/]|$)/i],
  ['Google Drive', /[\\/](google drive|my drive|cloudstorage[\\/]googledrive[^\\/]*)([\\/]|$)/i],
  ['iCloud Drive', /[\\/](iclouddrive|mobile documents)([\\/]|$)/i],
];
export const cloudOf = (dir) => DRIVES.find(([, at]) => at.test(dir))?.[0] ?? null;
