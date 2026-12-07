// Prefix internal paths with the configured base (COSMIC_MOUNT_PATH).
const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');

export function url(path = '/'): string {
  return BASE + '/' + path.replace(/^\//, '');
}
