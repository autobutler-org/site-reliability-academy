# Recording checklist

Use this checklist for every video based on its [brief](../brief-template.md). The setup below is a
consistent starting recommendation; the project has not measured or validated these values against
a specific room, microphone, or encoder.

## OBS setup

- Create a `Camera + diagram` scene with the speaker camera and diagram area, and a `Diagram` scene
  for full-screen diagrams. Keep both scenes free of academy or game screens.
- Set base canvas and output resolution to 1920 by 1080, with 30 frames per second.
- Use the platform's hardware H.264 encoder when available; otherwise use x264. A video bitrate of
  8,000 kbps is a starting recommendation for 1080p30. Check the result for legible diagram edges.
- Set audio sample rate to 48 kHz.
- Aim for speech peaks near -6 dBFS and integrated loudness around -16 loudness units relative to
  full scale). This is a recommended
  targets, not measurements from this project.
- Add a high-pass filter near 80 Hz, gentle noise suppression, and a compressor to the microphone.
  Set a limiter at -1 dBFS. Adjust suppression so it does not distort consonants.

## Before recording

- [ ] Confirm the brief has the one thing, hook, three or four beats, diagram descriptions, and
      handoff line.
- [ ] Export diagrams using the [diagram conventions](diagram-conventions.md); verify labels at
      phone size.
- [ ] Confirm the microphone, camera, scene transitions, and recording folder.
- [ ] Record and listen to a short test for clipping, room noise, and sync.
- [ ] Close notifications and unrelated apps; frame the camera and set even lighting.

## During recording

- [ ] Tell the hook in your own words and keep the explanation focused on concepts, stories, and
      judgment.
- [ ] Follow the brief's beats and show each diagram when its idea is introduced.
- [ ] Keep tool walkthroughs and academy or game screens out of the video; those belong in lesson
      text.
- [ ] Pause, then repeat a sentence or beat after a stumble so the edit has a clean take.

## After recording and handoff

- [ ] Review the full recording for clear speech, complete beats, and legible diagrams.
- [ ] Export the final video using the lesson ID as the filename: `<lesson-id>.mp4`.
- [ ] Create and review captions and a transcript. Both are required before the video can go in the
      manifest.
- [ ] Hand off the video, captions, transcript, and diagram sources together, all labeled with the
      lesson ID. The receiving editor can then update the manifest.

Track progress in the [video tracker](tracker.md).
