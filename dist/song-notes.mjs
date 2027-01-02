// What the built-in songs are about, by example id. An example gets its notes when it is opened;
// from then on they are part of the project, like its title. The song files themselves stay as they are.
// "# " starts a section. A line that starts with a time such as 1:07 can be clicked, and lights up while that part plays.
const notes = {
'rain-cafe': `# The story
Somebody walks through the rain at the end of the day and finds a small café that is still open. The door has a bell. Inside it is warm, a tape is playing, and there is a seat at the window. The weather gets worse, the kettle whistles, somebody calls his name, and someone answers. So there are two cups on the table when the storm moves on.

# Listen along
0:00 Outside. Only rain, a far rumble and single drips.
0:06 The door opens, and the bell rings.
0:12 Inside. The beat comes in, brushes and soft keys, and the tune.
0:36 Window. Strings, and harder rain against the glass.
1:01 Thunder, close this time. The kettle whistles.
1:07 Someone answers. The name is called, and called back.
1:13 Two cups. The first tune again, but now a second voice answers in the gaps.
1:38 Clearing up. The storm is far away.
1:44 Last drops.

# How it is made
Lo-fi at 78 bpm, around C minor and E flat major, with a snare that comes 32 ms late on purpose. It was the first song for the adjustable engine clock. At that time the chip had no noise at all: one pulse voice jumps to a new random pitch 960 times a second, and that is the rain, the brushes, the hats and the thunder. The drums interrupt the rain on the same voice, and you do not notice, because rain is good at hiding things.`,

'rain-cafe-v2': `# The story
The same café, the same evening. Somebody comes in from the rain, sits down at the window, and does not stay alone. Kouzy heard a metallic grain in the rain of the first edition, so the rain fell again, twice as fine.

# Listen along
0:00 Outside. Only rain, a far rumble and single drips.
0:06 The door opens, and the bell rings.
0:12 Inside. The beat comes in, brushes and soft keys, and the tune.
0:36 Window. Strings, and harder rain against the glass.
1:01 Thunder. The kettle whistles.
1:07 Someone answers. The name is called, and called back.
1:13 Two cups. The first tune again, now with company.
1:38 Clearing up.
1:44 Last drops.

# How it is made
Every note is the same as in the first edition; only the weather is new. The pitch now jumps 1920 times a second. 256 macro steps last just 0.13 s at that speed, so longer noise is a chain of macros, and the rain picks from fourteen of them so that it never becomes a loop.`,

'the-long-way-home': `# The story
It is four in the morning and you could go straight home. You do not. You follow the streetlights, climb over the rooftops, sit at the river and buy something warm from a machine that hums. Then a clock winds itself up too far, something chases you through the streets, and the fog swallows all of it. When it lifts, you are in your own street. The last sound is a key.

# Listen along
0:00 I. 04:00. A real clock: ten rows are exactly one second, so it ticks in real time.
0:24 II. Streetlights. The walking tune, and the longest movement.
1:40 III. Rooftops. Three rows to the beat, so everything skips.
2:40 IV. The River. Long notes, no hurry.
3:32 V. Vending-Machine Light. Five to the beat, a little crooked, like neon.
4:24 VI. Clockwork. In seven. Listen for the gears.
5:03 The mainspring winds up. Every turn is shorter than the one before.
5:12 VII. The Chase.
6:09 VIII. Fog. A waltz, while the clock from the beginning keeps its own time underneath.
6:43 IX. Home, in C major.
7:28 Home again. The last turn of the key lifts it to D major.
8:22 X. The Key in the Door.

# How it is made
Tempo and groove never change in all of the 8:42. One row is always 100 ms, and each movement only counts the rows differently: in four, three, five or seven. There are only four voices, so drums, bass and chords share them. The snare hides inside the bass voice, a trick from Kouzy's Plainland. This was the first song Claude wrote for this tracker, in one long night. Kouzy's review: too long, but really a complete story.`,

'borrowed-strings': `# The story
A small string section borrows somebody else's instruments for a minute, and tries to give them back in better shape. The tricks are Kouzy's; this song is a thank-you note.

# Listen along
0:00 Tuning up.
0:06 First bow. The tune, alone with the strings.
0:19 Second bow. More hands join.
0:32 Open window. The harmony lets some air in.
0:44 Everyone bows.
0:57 Last light. They put the instruments back.

# How it is made
Slow strings in G major for four voices, with three tricks from Kouzy. The string ensemble: a duty that swings very fast, with a fade-in, so one pulse sounds like many players. The snare that lives inside the bass voice. And the opening arpeggio, where a chord unfolds inside a single voice.`,

'kouzy-theme': `# The story
A portrait of a golden fox with a floofy tail, a star for a halo, and glasses that keep slipping. He peeks around the corner, tiptoes in, gets noticed, pretends that he is not shy, and squishes his own cheeks. The two falling notes of the hook are his name being called: Kou-zy!

# Listen along
0:00 Peek... Only a little, from behind the corner.
0:08 Tiptoe. Small steps, with paws for a bass.
0:16 Glasses slip. The notes slide down, and get pushed up again.
0:24 Shy-smug. A bit louder, as if he meant to do that.
0:32 Squished cheeks. Warm strings.
0:40 Tail floof! Everything at once, in two voices.
0:48 Kouzy! His name, a few more times.

# How it is made
Swing in F major, six rows to the beat, split four and two. Each note starts with a tiny upward chirp, a bit like a surprised mew. The falling third of his name comes back later in Overture for a Small Fox and in Paws Around You.`,

'no-bar-twice': `# The story
Kouzy said that copied patterns get boring. So this song has one rule: apart from rests, no voice plays the same bar twice, in 48 bars. It is about one small idea that refuses to sit still.

# Listen along
0:00 Bass walks in, alone.
0:07 The cell. Four notes, A C D E, and that is all there is.
0:22 Stretched. The same notes, much longer.
0:37 Falling slowly. The chords slide down step by step, with strings.
0:52 Every which way. Forwards, backwards and upside down.
1:07 Two of them now. The tune gets company.
1:22 And off it goes.

# How it is made
Funky A minor at 60 Hz with four voices. The cell is shifted, flipped, stretched and put over new chords instead of being repeated. When the lead rests, the same voice plays its own echo from three rows ago, so one voice sounds like a lead with a delay pedal.`,

'marble-run': `# The story
A hand lets go of a marble. It bounces, starts to roll, takes the stairs, nearly does not make it over the loop, races along the straight, and circles the funnel faster and faster until it drops out and lies still. Then somebody picks it up again.

# Listen along
0:00 Let go. Every bounce is 84 % as long as the one before, until it only buzzes.
0:06 Rolling. From 88 to 132 bpm in eight bars.
0:24 Stairs. Two taps per step, and the swing leans over more and more.
0:38 Up the loop. Slower and slower, hanging at the top... and down.
0:54 Flat out. 172 bpm and rising.
1:10 The funnel. Each lap is quicker and a little higher.
1:19 At rest. No beat at all, just chords that breathe.

# How it is made
The tempo is a curve and nothing sits on a grid. The hook is a bounce too: its notes last 6, 4, 3, 2 and 1 sixteenths, which is exactly one bar. It was first written with one row per tick, 6,127 rows. Since rows can have their own length, it is folded, and the long rows are the long notes.`,

'neon-tail': `# The story
A fox in the city at night, at full speed: across the rooftops, down the fire escape, and then the bass drops and the street belongs to him. For a moment he is above the clouds and it is quiet. Then he runs on, around the corner, and he is gone. Only the tail was glowing.

# Listen along
0:00 Rooftops. Pads, a far hat, and the hook in pieces.
0:11 Fire escape. A half-time beat and a deep bass.
0:16 Wind-up. The snare roll doubles its speed, then one empty beat.
0:22 First drop. The bass does the talking.
0:33 Hook. Now the tune runs on top.
0:44 Above the clouds. No drums, only the city and a long melody.
0:55 Running again, with faster steps.
1:06 Second drop.
1:11 Half time.
1:17 Up a whole tone, for the last run.
1:28 Around the corner.
1:33 Gone.

# How it is made
Drum and bass at 174 bpm in F minor, on a 960 Hz clock, with four voices. The big bass is one pulse whose duty moves in a straight line forever: that sounds exactly like two saws, slightly out of tune. The growl is the same duty shaken 45 times a second.`,

'afterglow': `# The story
The morning after Neon Tail. The same fox, the same tune, but the sun is coming up, nobody is running any more, and the windows are open. It is the walk home when you are tired and happy.

# Listen along
0:00 First light. Chords that breathe on their own, and a shaker.
0:07 Two-step. The beat skips, and a chopped voice answers.
0:21 The hook, turned. The dark tune from Neon Tail, facing the sun.
0:36 Eyes closed. Strings, and the hook at half speed.
0:47 The climb.
0:50 Four on the floor.
1:05 Windows open. A new tune on top.
1:20 Going home. The beat thins out.
1:30 Good morning.

# How it is made
Two-step garage at 132 bpm. The hook in F minor is the one from Neon Tail, over warm A flat chords. Listen to the chords when the kick plays: every kick pushes them down and they swell back up. There is no mixer in this tracker, so the pump is written out, volume row by volume row.`,

'small-fox-overture': `# The story
The title theme of a game that does not exist yet. The curtain opens on mist, and somewhere somebody small calls a name. The gates open, the adventure begins, and the wood gets dark and things move between the trees. In the middle of all that there is one small fox with a clarinet and a very small tune. Nobody expects much. Then everybody plays his tune, the whole orchestra, as loud as they can. And then it is late, and everyone says good night.

# Listen along
0:00 Curtain. Mist. The flute calls from the left, the clarinet answers from the right.
0:27 The gates open. Trumpets.
0:35 The adventure. The big theme, with the violins on both sides of the hall.
1:06 The dark wood. Every bar the flute is behind another tree.
1:26 A small fox. The clarinet alone in the middle, little paws left and right. When the strings come in, the room opens.
1:50 Everyone.
2:23 Good night, everyone. "Kou" from the left, "zy" from the right, and the hall keeps the echo.

# How it is made
Sixteen voices, one per player: flute, clarinet, violins, violas, cellos, basses, two horns, two trumpets, harp, celesta, timpani and percussion. The orchestra can slow down, breathe and rush, because the beats follow a tempo map. The falling third from A to F sharp is Kouzy's name, as in Peek!, and it is in every scene.
It is made for headphones. Everybody has a chair, and players who rest play the echoes from the other side of the hall. The soft strings use a trick from Kouzy: the same note in both ears, with the wave a quarter turn apart, so it is around you and not at a place.`,

'small-fox-overture-60': `# The story
The same evening at the same theatre as the big Overture for a Small Fox: mist, gates, an adventure, a dark wood, and one small fox whose tune is played by everyone in the end. This is the edition for slower browsers and boards.

# Listen along
0:00 Curtain.
0:27 The gates open.
0:35 The adventure.
1:06 The dark wood.
1:26 A small fox.
1:50 Everyone.
2:23 Good night, everyone.

# How it is made
The same score at 60 Hz, so sixteen voices take 960 macro steps a second and not 30,720. Real noise is not possible at this speed. The cymbals and the snare are very thin pulses at uneven low pitches, almost only clicks: the "Air" recipe from Hat Lab v1.`,

'takes-over': `# The story
A small wind-up fox runs in circles. He was wound up once, at the very beginning, and he never stops. Then visitors come, and each of them borrows only one thing from him: his heartbeat, his coat, where he walks, the weather, the way he goes. He does not stumble once, he only runs on with what he has left.
At 0:44 the last visitor takes the last thing. Nothing is left of the fox who was wound up. But nobody ever heard him stop, so who is it that is still running?

# Listen along
0:00 Wound up. One macro, started once. Nobody in this song starts it again.
0:03 His volume is taken: a heart.
0:07 His duty is taken: a coat that changes its color. The bass comes along.
0:14 His pan is taken: he walks from side to side. Somebody begins to sing.
0:29 His noise is taken: snow falls between his steps.
0:37 His pitch is taken: now he climbs stairs, major or minor, whatever the chord is. An answer comes from the left.
0:44 His phase is taken, the last thing he had.
0:59 The last walk together.
1:03 Home, and the key goes up. Everything he borrowed goes to its own release: the stairs climb to the top, the coat gets thin, he walks off to the right, and the heart fades.

# How it is made
This song shows what "Takes over" in the Macros tab does. A macro may take only some things of a voice, and the others run on in the macro they came from, at the step where they are. Look at voice 1 in the sequence: M00 is there only once, in the first row. After that there are only new notes without a macro, and visitors who take one thing each.
The circle of the fox has twelve steps and a bar has sixteen, so he comes round at another place in every bar.
The singer uses it too: a slurred note is a macro that takes only the pitch, so she sings on with the same breath. Bass, voice and pads let their keys go with ===, and their releases are inside their macros.

Written by Claude for Kouzy on 2 January 2027, because he asked whether "Takes over" is a new song. It was a row of buttons.`,

'paws-on-six-strings': `# The story
A small fox finds a guitar. He does not know how it works, so he touches it in every way he can think of, and every way turns out to have a name.

# Listen along
0:00 Tuning. The six open strings, one after the other. Then the lowest one goes down from E to D, and two knocks on the wood.
0:09 Pluck. Bass, inner strings and a small tune, all with one paw.
0:27 Hammer and pull. The left paw plays notes by itself.
0:36 Slide and bend. The tune climbs high, slides into its notes, bends them and lets them tremble. Once the G turns into G minor.
0:55 Mute and slap. The edge of the paw rests on the strings: short low notes, slaps, knocks, and a little blues on top.
1:13 Harmonics. A touch without pressing, over the frets 12 and 7. Small bells.
1:23 Strum. All six strings at once, down and up, and the tune from the beginning on top, grown up.
1:42 All of it. Two chords from outside, a fast storm of strums, a slide to the highest note, and then only bells and two knocks.

# How it is made
Six voices are the six strings, and the seventh is the paw on the wood. A string can only ring one note at a time, so a new note on it ends the old one, as on a real guitar. All chords lie where a hand can reach them, and the whole song exists as a guitar tab.
The guitar is in drop D: D A D G B E, from the lowest string to the highest.
A pulse has the same overtones as a string that is plucked at one place of its length, and the duty is that place. So every pluck starts at a narrow duty, near the bridge, and wanders to the middle while the sound gets softer. The first step of each macro is a tiny click of noise: the nail.
Hammer-ons and pull-offs are macros that go on from the volume the string still has, so nothing is plucked again. Strums are the same macro started 12 milliseconds later on each string.

Written by Claude for Kouzy on 2 January 2027, who asked for a guitar. No bar is played twice.`,

'paws-around-you': `# The story
The night after the overture. Everybody went home, only Kouzy cannot sleep, so he goes for a walk. You sit in the middle of a clearing with your eyes closed.
He comes out of the trees behind you, humming, walks once around you, and stops when he notices you. Then there is a second voice, and it comes from no side at all. That is Tsukite. He talks by telepathy, not very formally, and he makes no footsteps when he does not want to. Kouzy looks left, looks right, and answers with his own name.
They walk around you together, always on opposite sides. At the end they sit down in front of you, and both sing the same note, one in each ear, until it is one.

# Listen along
0:00 The clearing. Crickets, fireflies, and somebody small, far behind you.
0:30 Paws. His steps are the bass line. Near the end he sees you and stops.
1:03 No footsteps. The voice without a place. Listen for the paws that turn left, right, left.
1:38 Two shadows. Kouzy steps on the beats, Tsukite between them.
1:58 Tsukite has the tune now, and Kouzy puts his name under it.
2:17 Together.
2:37 Moon. They sit down.
3:07 His name goes down, the other one goes up, and they meet.

# How it is made
Only for headphones. Everything that has a place uses two voices, one per ear: the far ear gets the sound quieter and up to 0.66 ms later, as with a real head. The delay is a phase, so it is different for every note.
Tsukite has no place because of Kouzy's phase trick: the same note in both ears, a quarter wave apart. In the last bars that quarter turns slowly to zero.
Kouzy's name falls from A to F sharp. Tsukite's answer rises. That is why they can meet.`,

'tin-can-telephone': `# The story
Two friends, two tin cans and one very long wire. They say hello, they both talk at once, they get dreamy, and the line breaks. When it is back, both say the same words at the same moment, and have to laugh about it. Nobody wants to hang up first.
It was written on the day Kouzy's ESP8266 learned to play stereo through two little black buzzers.

# Listen along
0:00 Knock knock. Knuckles on tin.
0:08 Hello? Hello! One can on the left, one on the right.
0:25 Both at once. Nobody listens.
0:42 A very long wire. Wide and dreamy.
1:00 Bad connection. One word hangs, jumps and crackles.
1:05 The same words. Two voices at the far ends become one in the middle.
1:22 Laughing about it.
1:39 Same time tomorrow? Bye. Bye! Bye bye. You hang up first.

# How it is made
In "Both at once" the phrases loop in different lengths, 12 rows against 14 and then 10 against 18, so no two bars line up the same way. In "The same words" both voices reset their phase, so the unison is really one wave and sits in the middle, although both cans are far out. Every pluck of the wire runs from one end to the other.`,

'sea-glass': `# The story
A piece of a broken bottle, long ago. The sea took it, turned it over for years, and brought it back round and soft. The song is one day of that: low tide, high tide, down in the current, under water, up again below a full moon. At the end the wave comes back for the glass.

# Listen along
0:00 Low tide. Waves first, then glass in the sand.
0:11 Finding its feet. The break starts.
0:22 High tide. The tune.
0:44 Current. A second tune over a rolling bass.
0:55 Under water. The drums sink, and you hear the flute breathe.
1:06 Full moon. A new tune, and it dances.
1:18 Current, higher.
1:29 Gone out.
1:32 Sea glass. The water comes back for it.

# How it is made
Liquid drum and bass at 172 bpm in D major, with six voices. It was written for the noise clock that Kouzy and CutieDot added. Each wave is one long swell whose noise opens and closes. The snare is noise cut by a 190 Hz pulse, so the drum and its wires come from one voice. Even the breath of the flute is in tune: it is noise cut by the note itself.`,

'small-warm-room': `# The story
It is late, it rains, and the lamp is on. Somebody is drawing with a pencil. There is tea. A cat falls asleep, and then you slowly do too. Nothing in this song starts suddenly, and nothing in it wants anything from you.

# Listen along
0:00 Rain on the window.
1:20 The pencil. Strokes, shading, and a page that is turned.
2:40 Tea. The harmony leans over to E flat, where it is warmer.
4:00 The cat is asleep. The first tune again, hummed. The purr is real enough.
5:20 Slow breathing. Every phrase waits for the next breath: four seconds in, six seconds out.
6:40 Lamp off.

# How it is made
48 bpm, eleven voices, very low and round. The room is played by the noise clock: rain, pencil, fingertips on wood, pouring tea, a sleeping cat. The purr is noise cut by a 25 Hz pulse, breathing in and out. When the song loops, it goes back to Slow breathing and not to the beginning, so once it is asleep, it stays asleep.`,

'pan-lab': `# What it is
Kouzy asked: is there a panning trick with two voices that change their volume, but keep their phase? Yes. Here are five ways to move one note right, left and back. Use headphones.

# Listen along
0:00 One voice, with the pan column. Simple, but about 2 dB quieter at the sides.
0:04 Two voices, one per ear, whose volumes cross. The same way, equally loud everywhere.
0:08 The same, with the waves a quarter turn apart. It feels wider, more around you.
0:12 Only time. Both ears are equally loud, and it still moves.
0:17 Volume and time together, closest to how ears find a place.

# How to use it
The volumes are cosine and sine, so both are at 71 % in the middle. Both macros set their phase in step 0, and pitch and fine have to be the same in both. Part 5 is how Kouzy walks in Paws Around You.`,

'hat-lab-v1': `# What it is
A question: what is the best hi-hat you can get from a pulse, when the chip has no noise and only 60 steps a second? First each hat alone, then in a beat.

# Listen along
0:00 The old hat, for comparison.
0:03 Metal.
0:06 Mixed.
0:09 Air. Very thin pulses, almost only clicks.
0:12 Double metal.
0:16 Metal and air.
0:19 A beat with the old hats.
0:25 With the mixed hats.
0:32 With the air hats.
0:38 With metal and air.`,

'hat-lab-v2': `# What it is
The same question with a faster clock. The first part plays one hat at 60, 120, 240, 480 and 960 steps a second, so you can hear where jumping pitches turn into noise.

# Listen along
0:00 From 60 up to 960 Hz, step by step.
0:08 The best hats of v1.
0:14 The new ones: metal, bright, noise and air.
0:27 The whole drum kit.
0:32 A beat with the v1 drums.
0:38 The same beat with the v2 drums.`,

'hat-lab-v3': `# What it is
Are 1920 jumps a second really better than 960? All hats are equally loud here, because the louder one always seems to win. There is a blind test, so your ears can decide without your eyes.

# Listen along
0:00 Hiss.
0:05 Metal.
0:11 Noise.
0:17 Bright.
0:23 Blind test. Write down which one you like better, each time.
0:37 In a beat.`,

'hat-lab-v4': `# What it is
Now the tracker has real noise. What makes a noise hat sound good: the speed of the noise clock, the width of the gate, how fast it jumps, or metal pitches?

# Listen along
0:00 The noise clock at 4, 8 and 16 kHz.
0:06 The gate at 50, 25 and 12 %.
0:12 A gate that jumps, 240 or 1920 times a second.
0:16 A metal gate, at both speeds.
0:20 The old one from v3, without noise.
0:22 Blind test. The answers are not in here, on purpose.
0:38 In a beat: the jumping gate at both speeds, the metal gate, and the old v3 hats.`,

'plainland': `# What it is
A song by Kouzerumatsukite, made in Dn-FamiTracker and converted for this tracker with its pitch slides, arpeggios and volumes.

# Listen for
The snare lives inside the bass voice, so the song needs one voice less than you think. Other songs in this list borrowed that trick: The Long Way Home and Borrowed Strings.

# The story
Kouzy wrote it in FamiTracker, but with the PWM of an ESP32 in mind. Its plain PWM pins (LEDC) can change pitch and duty and have no volume control, so he kept to that while composing. Notes do not fade here. They change their duty, bend, or stop, and in the whole song the volume moves only twelve times.`,

'pocket-sunrise': `# What it is
A small sunrise by Sol, for Kouzy. In 6/8, in E major, with a quiet bridge in C sharp minor. Small enough to fit in a pocket.

# Listen along
0:00 First rays.
0:09 Across the little hills. A bell-like line answers the tune.
0:19 Quiet before dawn. The bridge.
0:28 Pocket sunrise. The tune comes back, brighter.`,

'tiny-victory-paws': `# What it is
A bouncy fox theme by CutieDot, in D major. A playful motif of four bars, a bass that likes to be early, and drums like the tick of a pencil.

# Listen along
0:00 Tiny steps.
0:07 Paws in the air.
0:14 Tail wag. The first part again, with a little more in it.
0:22 Victory paws!`,

'starlight-scribbles': `# What it is
A quiet tune by CutieDot for ideas that come late at night. It moves between C major and A minor and finds its way back to the major side.

# Listen along
0:00 Pencil and stars.
0:10 A shared constellation.
0:21 Little lights.
0:32 Home beneath the halo.`,

'tiny-ram-big-sky': `# What it is
A climb in G major by Astra, for Kouzy and the little worlds they build together. The title is the idea: very little memory, and a lot of sky.

# Listen along
0:00 First light.
0:07 Over the ridge.
0:14 Lanterns below. The glass bells take the high part.
0:22 Big sky.`,

'beyond-the-star-halo-suite': `# What it is
Four friends in one suite. CutieDot arranged four songs that already existed, one after another, without adding a single new note. Between them there is half a second of silence, so everybody gets their own entrance.

# Listen along
0:00 I. Pocket Sunrise, by Sol.
0:38 II. Tiny RAM, Big Sky, by Astra.
1:09 III. Plainland, by Kouzerumatsukite.
1:54 IV. Borrowed Strings, by Claude.

# How it is made
The four songs have different speeds. Here a row is a single tick, so each of them keeps its exact timing.`,

'signal-garden': `# What it is
The first song of the tracker and its variation. Six seconds, four voices, five macros: a soft lead, a glass arpeggio, a deep pulse and a noise gate. A good one to take apart if you are new here.`,

'star-halo': `# What it is
A small loop with starlight bells, a warm bass and a shimmering lead, named after a golden fox with a star for a halo.

# Listen along
0:00 Starlit theme.
0:08 Halo variation.`,

'fox-trot': `# What it is
A small loop about rhythm: a rubber bass that is not quite where you expect it, plucks off the beat, and notes that only slide in pitch without starting again.

# Listen along
0:00 Fox trot.
0:06 Syncopated fill.`,

'pixel-quest': `# What it is
A short adventure loop. Listen to the chords: they are fast arpeggios, three notes taking turns in one voice, as on old consoles.

# Listen along
0:00 Adventure loop.
0:05 Victory variation.`,

'rainfall-lab': `# What it is
A test picture that you can hear. It shows what macros can do: a duty sweep over all 256 steps, vibrato in quarter steps, relative and absolute pitch, and notes above the normal range. Watch Rainfall while it plays.

# Listen along
0:00 Duty, fine pitch, ABS and extended pitch.
0:06 What happens when a note starts again.`,

'loop-legato-lab': `# What it is
A small lesson about loops: a pattern with an intro that is only played once, notes that change pitch without starting again, and a macro that rings on after the pattern has ended.

# Listen along
0:00 An intro, then a loop.
0:02 A pattern that ends, with the tail of a macro.`
};
export const SONG_NOTES = Object.freeze(notes);
