import { MODULE_ID, FLAG_MOUNT } from './constants.js';
import { mountLink } from './relations.js';
import { deleteKey } from './ownership.js';
import { log } from './logger.js';

/**
 * A token being created rides nothing.
 *
 * The link between a rider and its mount is a flag on the rider that names the
 * mount's token id. Core makes a token from another by cloning its data, flags
 * and all — copy and paste, a mounted token assigned as its actor's prototype,
 * a deleted token brought back by undo — so the new token arrives still naming
 * the *original's* mount. Copy a goblin on a wolf five times and all five
 * copies ride the first wolf: the moment that wolf moves, every one of them is
 * carried onto it, off whatever they were standing on.
 *
 * Nothing that creates a token has mounted it. Mounting takes a seat, grants
 * ownership and raises the rider above its mount, and none of that happened for
 * the new token. So the link is dropped as the token is created, and the draw
 * order the link had put aside is put back.
 *
 * A scene duplicated or imported whole is not affected: its tokens keep their
 * ids and arrive inside the scene, not one by one through this hook, so the
 * riders in the copy still name the mounts in the copy.
 *
 * @param {TokenDocument} tokenDoc  The token about to be created.
 * @returns {object|null} The changes to make to it before it is created, or
 *   null when it carries no link.
 */
export function unmountedOnCreate(tokenDoc) {
  const link = mountLink(tokenDoc);
  if (!link) return null;

  const changes = deleteKey(`flags.${MODULE_ID}`, FLAG_MOUNT);
  // Mounting raised the rider above its mount and kept the order it had before.
  if (Number.isFinite(link.sort)) changes.sort = link.sort;
  return changes;
}

export function registerCreationGuard() {
  Hooks.on('preCreateToken', tokenDoc => {
    try {
      const changes = unmountedOnCreate(tokenDoc);
      if (!changes) return;
      // Into the creation data, not a follow-up update: the token must never
      // be on the canvas, even for a frame, riding something it was not put on.
      tokenDoc.updateSource(foundry.utils.expandObject(changes));
      log.debug(`"${tokenDoc.name}" was created from a mounted token; it starts unmounted`);
    } catch (err) {
      // Never stop a token being created because of this.
      log.error('could not clear a copied mount link; the new token may ride the original mount', err);
    }
  });
}
