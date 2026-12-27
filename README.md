# Clip Factory

An AI editing studio for paid clipping campaigns (Whop Content Rewards and similar). Hand it a campaign's brief and
footage; it reads the rules, finds the moments, cuts and captions them, checks each clip against the brief, and
queues it for you to watch, post and submit.

The interface comes from [marshal-factory-v2](https://github.com/ski043/marshal-factory-v2), a dashboard that turns
tickets into pull requests. Here the ticket is a brief plus footage, and the job is a clip. The timeline editor is
[FilmCraft](https://github.com/storytold/filmcraft), embedded for hand edits.

## The line

| Step | What happens | Who |
|---|---|---|
| Intake | Paste the brief (and its link) and drop the footage on Home | You |
| Brief | Pay terms and every rule become a checklist. Anything the brief does not say reads Unknown; nothing is guessed. The campaign is scored on rate, budget left, cap per clip, minimum views and whether it is talking content | Factory |
| Research | The creator's most-viewed TikTok clips are pulled and turned into patterns and hook ideas | Factory |
| Transcribe | Every word with its time | Factory |
| Moments | Moments that match the hooks are picked on sentence boundaries, inside the campaign's length limits | Factory |
| Edit | Each moment is cut, cropped to 9:16 around the speaker, captioned word by word, and titled with the hook | Factory |
| Check | Stills are checked for captions over a face or a speaker cut off, the clip is checked against the checklist, and the caption, hashtags, disclosure and submission title are written | Factory |
| Review | Watch the clip. Approve it, talk to the editor ("start one sentence earlier", "bigger captions, moved up"), or open it in the timeline editor | You |
| Post | Post it yourself and paste the link. The studio never posts for you: platforms flag automated posting | You |
| Submit | Submit the link on the campaign page; the clip shows the time left in the campaign's submit window | You |
| Results | Paste your dashboard each morning. Views and outcomes land on the clips, a rejection reason becomes a checklist rule, and you get what is working and what to cut next | Both |

## Run it

Needs [Bun](https://bun.sh) (or Node 22+) and `ffmpeg` built with libass and libx264.

```bash
bun install
```

```bash
cp .env.example .env.local
```

Fill in `OPENROUTER_API_KEY` (required), and `FIRECRAWL_API_KEY` and `SCRAPECREATORS_API_KEY` if you want campaign
links read and hook research. Then:

```bash
bun run dev
```

Open http://localhost:3000. Settings shows which services are connected.

Everything is kept in `workspace/`: one folder per campaign with its footage, finished clips (`clip-1.mp4`) and each
clip's caption file (`clip-1.txt`).

## The editor

Open a clip and choose **Open in editor**: the clip loads on a FilmCraft timeline inside the studio. **Export and
save** exports the timeline and replaces the clip with it.

The editor is a browser build of FilmCraft and is not committed here, because the build is about 100 MB (34 MB over
the wire). Build it once; it needs Rust and takes around half an hour the first time:

```bash
bun run build:editor
```

If [binaryen](https://github.com/WebAssembly/binaryen)'s `wasm-opt` is on your PATH the build uses it and comes out
about 40 MB smaller. Until the editor is built, everything else works and the editor page says how to install it.

At the pinned FilmCraft version, its browser build cannot encode H.264, so the studio has it export ProRes and
converts that to an H.264 MP4 when it saves. Exporting runs in the browser tab at a few frames a second without a
GPU, faster with one; keep the tab open and in front while it runs.

## Things to know

- Use the campaign's own footage. Clips made from other copies get rejected.
- Watch every clip before posting. The checks read stills and the transcript; they do not watch the video.
- Once a clip is submitted, do not edit or delete the post.
- Earnings on Results are worked out from the views you record and the brief's pay terms. The campaign's dashboard is
  the record of what is owed.
- This is a single-user local tool with no sign-in. Do not expose it to the internet as it is.

Third-party code and licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
