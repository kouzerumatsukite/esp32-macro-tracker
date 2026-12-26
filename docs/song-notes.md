# Song notes

**Story**, the book next to the title, shows what a song is about. Notes are part of the project, like its title, and are saved in its JSON file. A project without notes stays exactly as it was, and notes never reach the chip.

- The text is plain, up to 20,000 characters. `# ` starts a heading.
- A line that starts with a time (`1:07`, `1:02:03`) is a moment of the song. Click it to go there; it lights up while that part plays. Notes have whole seconds, so a click takes the pattern that starts within that second.
- **Edit** opens the text, **Insert time** puts in the playing time, **Done** or Ctrl + Enter keeps it as one undo step, Escape cancels.

## Built-in songs

Their notes are in `dist/song-notes.mjs`, by example id, and are added when an example is opened. The song files stay byte for byte as their composers wrote them. Copies that were saved before songs had notes borrow them by title and artist until they get their own.

A new example needs notes: `tests/song-notes.mjs` checks that every song has some and that every time in them is where a pattern starts. Notes tell the story only if the composer did; otherwise they describe what can be heard.

Data: optional `notes`, a string. Code: `dist/notes-panel.mjs`. Tests: `tests/song-notes.mjs`.
