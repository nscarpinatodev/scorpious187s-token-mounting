# Scorpious187's Token Mounting

Mount tokens onto other tokens. Built on **Foundry VTT v13**'s token movement
system; verified on **v14**.

---

## Why this exists

Rideable does the same job, but has a structural problem. From
`FollowingScript.js:366`:

```js
if ((!game.users.find(vUser => vUser.isGM && vUser.active) && pToken.isOwner)
    || game.user.isGM) {
```

Follower movement executes **on the GM's client whenever a GM is online**, and
falls back to the token's owner only when no GM is connected. So every
player-piloted move round-trips through another person's browser, and the
strategy silently changes depending on who is logged in. That is where the
intermittent "piloting doesn't always work" behaviour comes from.

It also moves tokens with raw `token.update({x, y})`, which predates Foundry
v13's token movement system and bypasses the movement cost accounting that a
mount's speed depends on.

## How this differs

**The GM is in the rare path, not the frequent one.** Mounting changes actor
ownership, so it must be done by a GM — that happens once. Movement happens
constantly, and is a plain token update performed directly by the pilot. Piloting
behaves identically whether or not a GM is online.

**Riders are carried with a purpose-built movement action.** Foundry's built-in
`displace` has the right cost semantics but is `teleport: true`, so riders snap
to their destination while the mount is still animating there — visibly sitting
at the end of the *previous* move until it catches up. This module registers its
own action instead:

```js
teleport: false    // travel with the mount rather than snapping
measure: false     // a passenger spends none of their own movement
walls: null        // the mount already resolved walls
visualize: false   // no ruler for someone who is not steering
costMultiplier: 0  // riding costs nothing
```

Its `getAnimationOptions` reads the mount's current movement action and matches
its pace, so rider and mount stay locked together. A fixed speed would drift the
moment the mount does anything but walk or fly — `swim`, `crawl` and `climb` all
run at half speed, and teleporting actions at infinite.

**Riders replay the mount's path, not its destination.** Matching pace only keeps
two tokens together if they are covering the same ground, so the rider is given
the mount's actual route:

```js
Hooks.on('moveToken', (tokenDoc, movement) => { /* movement.passed.waypoints */ });
```

The obvious hook is `updateToken`, and it is the wrong one. It reports the
*fields that changed*, so a move arrives as a single new x/y — the endpoint,
with the route thrown away. A rider sent straight there cuts every corner the
mount rounded, and since a straight line is shorter than the path it replaces,
matching speed makes the rider arrive early and wait. `moveToken` hands over the
traversed waypoints instead, so the rider covers the same segments, the same
distance, in the same time. A chained passenger is offset from its own rider's
computed route rather than the root mount's, so it follows what it is actually
sitting on.

Auto-rotation is inherited rather than recomputed. Core resolves it from the
*method* of movement — a drag reads the **Token Auto-Rotate** core setting,
while an api move, which is what carrying and steering both issue, defaults it
to `false`. So the mount's decision is passed explicitly to its riders, and the
pilot's is passed to the mount it steers. Riders travel the mount's vector, so
turning when it turns keeps them facing the same way without copying its angle.

Only the waypoints someone *placed* are replayed. A processed movement path
interleaves those with `intermediate` steps Foundry generates along the direct
line between them, and core filters them out itself before treating a path as
user intent. Replaying them as real waypoints makes the rider crawl: each
generated step becomes a waypoint in its own right, Foundry generates further
steps between those, and the rider traces the route square by square while its
mount glides over the two or three corners that were actually drawn.

This matters more on some core versions than others. v13 and v14 batch movement
updates differently: on v13 they arrived finely enough that the straight hops
approximated the real path well enough to look right, and on v14 the whole route
collapses into one update, taking the approximation with it. Following the path
is the correct behaviour on both rather than a workaround for either.

**Mount speed governs the turn for free.** Because the pilot moves the *mount*
token, Foundry and dnd5e measure that movement against the mount's own speed.
Riding a dragon uses the dragon's speed with no special handling.

**One source of truth.** Only the rider stores a link
(`flags.<module>.mount = {tokenId, seat}`). A mount's riders are found by
scanning the scene, so there is no paired list to desynchronise and no orphaned
state to clean up.

## The ownership trade-off — read this

Foundry resolves token permission through the **actor**:
`TokenDocument#testUserPermission` delegates straight to
`Actor#testUserPermission`. There is no token-only permission to grant.

So granting a rider's owner control of the mount also gives them the mount's
character sheet, HP, and rolls. For a dragon its rider commands, that is usually
what you want.

Where it is not, turn off **Grant Mount Ownership** and nothing changes hands. A
GM then drives the mount, because Foundry will not let a player so much as select
a token they do not own — there is no client-side workaround for that, and this
module does not attempt one. Riders are still carried automatically in that mode,
by whichever client already owns each rider.

Prior ownership levels are recorded per user and restored exactly on dismount,
and a grant is only withdrawn once no remaining rider still justifies it — one
passenger stepping off will not strip control from the pilot still aboard.

## Usage

1. Select the token that will ride.
2. **Target** the token to ride (the same gesture as targeting for an attack).
3. Click the horse icon on the token HUD.

Dismount with the same button. Riders are seated automatically, in whichever
*seat layout* the mount uses — see below.

A copy of a mounted token starts unmounted. Copy a rider together with its mount
and the copy arrives standing on the copied mount, ready to be mounted on it.
Before 0.6.2 the copy still rode the original's mount, and was pulled onto it
the next time that mount moved; a token copied by an earlier version is freed by
dismounting it.

Or turn on **Mount by Dragging Onto** for a token, and dragging anything onto it
mounts it — no targeting, no HUD. It is off by default and per-token on purpose:
if every mountable token were a drop target, walking a token across a stabled
horse would put it in the saddle.

### Steering

Once mounted, **drag the rider in seat 0 and you are dragging the mount.**

The drag is handed to the mount before it begins, so everything you see while
dragging is the mount's: its preview, with the riders still on its back; its
ruler, measured from the mount; its route, planned for a token of its size; and
its cost, against its speed. It snaps to the grid as a token of its size snaps.
On the drop it is the mount that moves, and the riders are carried. When the
drag ends, your selection goes back to the rider.

Dragging the mount itself looks the same: its riders ride the preview.

Before 0.6.0 the rider was dragged as its own token and the move was turned
into a move of the mount on the drop. The ruler was the rider's, the route was
planned for the rider's size, and the rider's preview snapped to a grid space
half a space from the saddle (the middle of a horse two spaces wide is a grid
corner).

That older path is still there for the cases a drag cannot be handed over: a
pilot moved by a script, and a user who may move the mount but not select it.
There the mount is sent to where the pilot was heading and asked for its own
route, lands on the grid, and shows its ruler as it travels. Before 0.6.0 that
path read the pilot's route from the wrong half of the movement on v14, and
left the mount half a space off the grid.

### Facing

With core's Token Auto-Rotate on, a mount turns to face the way it travels, its
seats turn with it, and its riders arrive facing exactly as it does. Turn a
mount by hand and its riders turn with it. A mount with Lock Rotation keeps its
art, its seats and its riders as they are.

Seat 0 is whoever mounted first, since seats fill lowest-free-first, and it is
already the position seating.js treats as the driver's. Passengers are blocked
from moving rather than left free: the seat system would drag them back on the
mount's next move anyway, and a token that wanders off and then teleports back
reads as a bug rather than a rule.

Piloting the mount directly still works — this is an additional gesture, not a
replacement. Either way the mount is the token that moves, so the turn is
measured against the mount's speed.

### Seat layouts

Where riders sit is set by the world **Seat Layout** setting, and per token by
**Seat Layout** in Token Config:

| Layout | Riders sit |
|---|---|
| Grid | in rows across the mount, centred — the default, and the only layout before 0.5.0 |
| Centre | all on the middle: a single saddle, or a swarm that should read as one rider |
| Corners | on the four corners, front pair first, then the centre and the middle of each edge |
| Row (side by side) | in a line across the mount |
| Column (nose to tail) | in a line along the mount, with seat 0 — the pilot — at the front |
| Around the edge | evenly round the mount, starting at the front |

**Seats turn with the mount.** A mount's front is the bottom edge of its art at
rotation 0, the convention core's auto-rotate is built on. Turn a mount by hand,
or let it auto-rotate along a route, and its riders swing round with it, so a
column stays nose to tail whichever way the horse faces. A token with **Lock
Rotation** keeps its art upright, so its seats stay put too.

> **Upgrading from 0.4:** turning applies to every layout, Grid included.
> Riders on a mount that is already rotated move to their turned seats the next
> time it moves or is turned. A mount at rotation 0 seats exactly as before.

### Per-token options

In **Token Config → Identity**, under *Mounting*:

| Option | Unset means |
|---|---|
| Rider Capacity | the world **Maximum Riders per Mount** setting |
| **Can Be Mounted** | **no — see below** |
| Mount by Dragging Onto | the world **Mount by Dragging** setting |
| Can Ride | yes |
| Grant Ownership on Mounting | the world **Grant Mount Ownership** setting |
| Seat Layout | the world **Seat Layout** setting |

They live on the TokenDocument rather than the actor, because two tokens of the
same actor can legitimately differ — the wagon being driven has seats, the one
parked in the background is scenery.

The three-way options are selects rather than checkboxes on purpose. A checkbox
cannot express "no opinion", so saving a token config once would pin every
option to whatever the box happened to show and detach it from the world setting
permanently.

### Mounts are opt-in

**Nothing is mountable until it is marked.** Mounts are the exception on a
populated scene, and an opt-out default would make every shopkeeper a legal
mount — and, with drag-to-mount on, a legal drop target.

That would be tedious if it meant a checkbox per horse, so it doesn't.
**Recognise Mounts on Creation** (on by default) checks a token's name against a
list as it is dropped on the scene, and marks a match as mountable:

```
horse, warhorse, steed, pony, mule, donkey, camel, elephant, mammoth,
rhinoceros, giant elk, giant goat, griffon, gryphon, hippogriff, pegasus,
wyvern, giant lizard, riding lizard, dire wolf, saddle
```

The list is editable in settings — clearing it restores these. Matching is on
whole words, so `horse` does not fire on *Horseshoe Crab*, and both the token
and actor names are checked, so a horse renamed *Bréagh* is still recognised
through its actor. Ambiguous creatures are deliberately absent: a false negative
costs one checkbox, a false positive means every wolf in the scene has quietly
become a drop target.

Detection only ever *adds* — a token whose **Can Be Mounted** has already been
set either way is left alone, and detection never sets drag-targeting, which
stays with the world setting.

> **Upgrading an existing world:** this is the one default that is not "behave as
> before". Tokens already placed have no flag, so they become unmountable until
> marked. Detection runs on creation, not retroactively.

### Riders and mounts are not in each other's way (dnd5e)

dnd5e's movement automation stops a creature at the space of another that is
not on its side and close to its size, and charges extra to pass through one.
A rider sits inside its mount's space, so that rule used to turn on the pair:
a rider could not reach the saddle of a mount of another disposition, the mount
could not leave the space its own rider was in, and each paid for difficult
terrain to step off the other.

From 0.6.0 a mount, its riders, and anyone riding those riders are exempt from
each other. Everyone else is blocked by them as before. Nothing needs setting.

Dragging a token onto a mount it would be blocked by is still stopped short by
dnd5e before the drop is seen, so mount that one from the Token HUD.

### Subduing a hostile mount (dnd5e)

On dnd5e, two extra settings appear: **Hostile Mounts Require an Animal Handling
Check** and its **DC**. With it on, riding a token hostile to the rider prompts
an Animal Handling roll first; failing it, or dismissing the dialog, refuses the
mount. The roll happens on the *requesting* player's client, so whoever is
trying to control the animal is the one who sees the dice.

The settings are registered on every system but only shown on dnd5e — an Animal
Handling check is not a meaningful control in Fallout or PF2e.

That check and the exemption above are the only system-specific code in the
module, and the check is a client of the same public gate anyone else can use. `validateMount` answers what can be
settled by inspecting state; anything needing dice or a question goes through
the async gate:

```js
const MODULE = 'scorpious187s-token-mounting';
const api = game.modules.get(MODULE).api;

Hooks.on(`${MODULE}.preMount`, (rider, mount, gate) => {
  if (!api.isHostile(rider, mount)) return;
  // Push a promise; resolving false denies the mount.
  gate.checks.push((async () => {
    const [roll] = (await rider.actor.rollSkill({ skill: 'ani' })) ?? [];
    return (roll?.total ?? 0) >= 15;
  })());
  gate.reason = 'The beast throws you off.';
});
```

Pushing a promise rather than returning one is what lets the hook stay
synchronous while the work behind it is not.

Seats are stored as fractions of the mount's own size rather than fixed grid
offsets, so they stay correct when a mount is resized and work on gridless
scenes — which matters if you are also running Battle Scene Scaling.

## Relationship to Battle Scene Scaling

None required. Battle Scene Scaling adjusts `system.attributes.movement.*` at the
data layer, so a scaled dragon's speed is already scaled by the time this module
reads it. No integration hook is needed unless testing proves otherwise.

## API

```js
const api = game.modules.get("scorpious187s-token-mounting").api;
await api.mount(riderTokenDoc, mountTokenDoc);
await api.dismount(riderTokenDoc);
api.getMount(riderTokenDoc);   // TokenDocument | null
api.getRiders(mountTokenDoc);  // TokenDocument[]
api.allRiders(mountTokenDoc);  // whole chain, nearest first
api.getSeat(riderTokenDoc);    // seat index, or null if it rides nothing
api.isPilot(riderTokenDoc);    // true for the rider whose drag moves the mount
api.ridesTogether(tokenDocA, tokenDocB); // same mount, at any depth
await api.resnap(mountTokenDoc);

api.isHostile(riderTokenDoc, mountTokenDoc);
api.pilotSeat;                 // the seat that steers (0)
api.options.capacityOf(mountTokenDoc);
api.options.isMountable(mountTokenDoc);
api.options.isRideable(riderTokenDoc);
api.options.acceptsDragMount(mountTokenDoc);
api.options.grantsOwnership(mountTokenDoc);
```

Hooks: `scorpious187s-token-mounting.mounted` (rider, mount, seat, userId),
`.dismounted` (rider, mount), and `.preMount` (rider, mount, gate) — see
*Gating a mount behind a check*.

## Building a local release

```powershell
.\build.ps1
.\build.ps1 -Version 0.2.0
```

Runs pre-flight checks (ESM syntax, JSON + BOM, localization keys, seat geometry)
and refuses to build on failure. Produces
`dist\scorpious187s-token-mounting-v<version>.zip` with `module.json` at the
archive root. Unzip on the server into:

```
<FoundryData>\Data\modules\scorpious187s-token-mounting\
```

## Status

Running in a live Foundry **v14** world. Mounting, piloting, steering from the
rider, carrying along a drawn path, and auto-rotation have all been exercised
there.

`compatibility` declares a minimum of v13: every API the module uses exists in
v13, and mounting and piloting did run there before the movement rewrite. That
rewrite has not been re-tested on v13, and `preMoveToken` — which steering and
drag-to-mount both depend on — is unconfirmed on that version. On v13, expect
carrying to work and check steering before relying on it.

Some things remain unexercised in a real world. Chained mounts (a rider that is
itself a mount) are cycle-guarded and covered by the offline harness but have
not been played. Seat layouts and seats turning with the mount, new in 0.5.0,
are pinned by the offline harness for every layout, rotation and route facing.
For 0.6.1 the grid and column layouts were also run in a v14.371 world with two
riders, turning the mount by hand and toggling Lock Rotation — from scripts, on
a GM's and a player's client together, not with the pointer. The other layouts,
and changing the world setting with riders aboard, have not been run live.

The changes in 0.6.0 were run in a v14 world on dnd5e 6.1.1, as GM, on a square
grid, with a human on a Riding Horse: dragging the rider dragged the horse,
measured on the horse, with one rider and with two; with Token Auto-Rotate on,
the riders arrived facing as the horse did, and turned with it when it was
turned by hand; and a rider and a mount of different dispositions no longer
stopped each other. None of it has been run from a player's client, on a hex
grid, or on v13. Handing the drag to the mount relies on core's
`_initializeDragLeft` and `_finalizeDragLeft`; where a version of core does not
call them, a dragged pilot is steered on the drop as before.

Dismounting takes back the ownership it granted. Before 0.5.0 it did not: the
revoke was merged into the actor's ownership rather than replacing it, so
granted OWNER levels survived. That is checked against v14's real ownership
field; the v13 form of the update is checked offline only.

From 0.6.1 an unlinked mount goes back to taking its ownership from its actor
once its last rider leaves. Before, the revoke left a full copy of the actor's
ownership on the token, which then stopped following the actor. The grant, the
revoke and the refusal afterwards were run in a v14.371 world from a player's
client, on an unlinked mount, with the request going to the GM over the socket.

From 0.6.2 a token loses its mount link as it is created. That was run in a
v14.371 world as GM with core's copy and paste: the pasted rider arrived
unmounted, stayed put when the original mount moved, and could be mounted on the
pasted mount. A prototype saved off a mounted token and an undone deletion pass
through the same step and were not run. A copied unlinked mount still carries
any ownership it had been granted for its riders until someone mounts and
dismounts it.
