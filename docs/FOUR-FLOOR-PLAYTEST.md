# Four-floor build route playtest

Start a new standard run. Do not expect an old save whose first camp was
already cleared to respawn the Apprentice. The default title-screen Start
still jumps straight into play; extra starters are in the optional kit picker.

Follow the Apprentice from the first camp into the next encounter. Try a
different program from the bench to feel the difference between placing
conductive liquid and starting a fire. Later relics are optional; compare
their physical triggers and watch the active wand slot before replacing one.
The first two slots are hardware frames and are not displaced by relics.

At the shrine a pact previews what will change on the next depth. It does not
change the current floor. You can clear the selection; a pact is not a
condition for progress or archiving a victory. Start the next floor before
testing Save / Continue: this pass intentionally does not add shrine saves.

## Release smoke

Run the baseline gates, then exercise the combined route from a built page:

```sh
npm run check:hygiene
node scripts/check-kernel-boundary.cjs
npm test
npm run verify:puzzles
npm run build:release
FLOW_PROGRESSION=1 node scripts/verify-standard-save.mjs /tmp/four-floor-save.json
```

The browser route uses the production floor factory, pickup input, shrine,
boss callbacks, IndexedDB save and title-screen Continue. It stages position
and applies controlled boss stimuli; it does not substitute maps or saves.
The separate first-hour route exercises the first camp with normal controls.
Chromium touch emulation does not certify an Android handset.
