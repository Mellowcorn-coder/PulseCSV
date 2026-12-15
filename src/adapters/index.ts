import { webFileIOAdapter } from './webFileIOAdapter';
import { webStorageAdapter } from './webStorageAdapter';

/**
 * Central adapter registry. For a macOS Tauri/Electron build, detect the
 * desktop runtime here and swap in native filesystem / SQLite adapters.
 */
export const storageAdapter = webStorageAdapter;
export const fileIOAdapter = webFileIOAdapter;
