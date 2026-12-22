import { MODULE_ID } from './constants.js';
import { isMounted, getMount } from './relations.js';
import { requestMount, requestDismount, validateMount } from './mount.js';
import { addTokenHudButton } from './lib.js';

/**
 * Token HUD controls.
 *
 * Mounting needs two tokens, and the HUD only gives us one. Rather than
 * inventing a modal picker, the second is taken from the user's current
 * *target* — the same gesture used for attacks, so it needs no explanation.
 */
export function registerTokenHUD() {
  const docOf = hud => hud?.document ?? hud?.object?.document;
  const mounted = hud => isMounted(docOf(hud));

  // The library's injector builds the button the way core builds its own HUD
  // controls, and repaints it after a click.
  addTokenHudButton({
    cssClass: `${MODULE_ID}-control`,
    // Mounting works on the token, so a token without an actor gets the button too.
    requireActor: false,
    icon: (_actor, hud) => `fas ${mounted(hud) ? 'fa-person-walking-arrow-right' : 'fa-horse'}`,
    tooltip: (_actor, hud) => game.i18n.localize(mounted(hud) ? 'S187TM.HUD.Dismount' : 'S187TM.HUD.Mount'),
    condition: (_actor, hud) => !!docOf(hud),
    onClick: async (_actor, hud) => {
      const tokenDoc = docOf(hud);
      if (isMounted(tokenDoc)) {
        await requestDismount(tokenDoc);
        hud.render();
        return;
      }

      const target = game.user.targets.first()?.document;
      if (!target) {
        ui.notifications.info(game.i18n.localize('S187TM.HUD.TargetFirst'));
        return;
      }

      const error = validateMount(tokenDoc, target);
      if (error) {
        ui.notifications.warn(game.i18n.localize(error));
        return;
      }

      await requestMount(tokenDoc, target);
      hud.render();
    },
  });
}

/** Small status readout so a GM can see what is riding what. */
export function describeMount(tokenDoc) {
  const mount = getMount(tokenDoc);
  return mount ? game.i18n.format('S187TM.Status.RidingOn', { name: mount.name }) : '';
}
