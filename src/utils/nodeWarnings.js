/**
 * Early Node 22 versions print "ExperimentalWarning: Importing JSON modules…"
 * because one of our dependencies does that. It means nothing to users.
 * Every other warning still shows. Call this before loading anything else.
 * @param {{emitWarning: Function}} [target]
 */
export function hideJsonWarning(target = process) {
  const original = target.emitWarning;
  target.emitWarning = function emitWarning(warning, type, ...rest) {
    if (type === 'ExperimentalWarning' && String(warning).startsWith('Importing JSON modules')) return;
    original.call(this, warning, type, ...rest);
  };
}
