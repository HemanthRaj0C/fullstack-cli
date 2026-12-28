import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Where the number of finished projects is kept. It never leaves this computer. */
export function countFile({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  const configured = platform === 'win32' ? env.APPDATA : env.XDG_CONFIG_HOME;
  const config = configured && path.isAbsolute(configured) ? configured : path.join(home, '.config');
  return path.join(config, 'create-fs-cli', 'projects');
}

/**
 * Add one finished project. Only for an easter egg, so it never throws.
 * @param {string} [file]
 * @returns {number | null} how many there are now, or null if that could not be saved
 */
export function countProject(file) {
  try {
    const target = file ?? countFile();
    const saved = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').trim() : '';
    const count = (/^\d{1,9}$/.test(saved) ? Number(saved) : 0) + 1;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${count}\n`);
    return count;
  } catch {
    return null;
  }
}
