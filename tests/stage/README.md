# Virtual Stage browser tests

Headless Chromium runs of the room at `/meet/stage-branding-test`, against the dev server.
They join the test meeting on RealtimeKit, so the dev server's Worker needs its RealtimeKit
secrets (`.dev.vars`). They never touch Supabase.

Every run uses a fake camera and microphone and `--mute-audio`: nothing plays out loud.
A host leaves by closing the browser, never with "End meeting for all".

## Run

Start the dev server (`pnpm dev`, port 5180), then one test at a time:

```
node tests/stage/phone-text.test.mjs
```

Each prints PASS or FAIL per check and exits non-zero when anything failed. Screenshots go to
`tests/stage/out/<test>/` (ignored by git).

`rig.mjs` holds the shared setup. Override it with:

| Variable | Default |
|---|---|
| `PLAYWRIGHT_FROM` | a folder with `playwright-core` installed (the project, then the npx cache) |
| `STAGE_CHROME` | the Playwright Chromium on this machine |
| `STAGE_ORIGIN` | `http://localhost:5180` |

## Tests

| File | What it checks | People |
|---|---|---|
| `backgrounds.test.mjs` | Each person's background photo is their own in a shared browser; the photo can be removed | green room only |
| `present-screen.test.mjs` | Desktop screen share, Meet style: the share fills the stage, zoom, full screen, share something else | host |
| `present-file.test.mjs` | A phone presents a PDF, PowerPoint, Word file and photos; a laptop attendee sees them at 1920×1080; swipe, errors, Stop; desktops keep Share screen | host on a phone, attendee on a laptop |
| `phone-dock.test.mjs` | The smart phone dock: chat and poll buttons grow in and leave, the island previews them, More shows a dot | host on a laptop, attendee (`?as=guest-2`) on a phone |
| `phone-text.test.mjs` | Every kit text box on a phone is 16 px or more, so iPhone Safari doesn't zoom the page | host on a phone |
| `resume-camera.test.mjs` | Coming back from the home screen: a camera the phone took away comes back on; one switched off stays off | host |

`samples/` holds the sample files the presenting test uses (all marked "Sample");
`present-file.test.mjs` makes the PDF and photos afresh each run. `long.html` is the page the
screen-share test shares.

Not covered here: real iPhones and Android phones (picture-in-picture, background audio,
the camera after the home screen). Try those on a device.
