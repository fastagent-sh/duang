---
name: youtube-content-research
description: "Search YouTube videos by topic, extract timestamped transcripts, and mine viewer comments for recurring pain points and objections. Use when the user asks for YouTube topic research, video content analysis, or voice-of-customer insights from YouTube, even without mentioning duang."
---

# YouTube Content & Transcript Research

Turn top YouTube videos and comment threads into a structured content and voice-of-customer brief. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `youtube.videos.search`
   - `youtube.video.transcript`
   - `youtube.video.comments`
2. **Find high-signal videos** with `youtube.videos.search` (start with 5–10 results; prioritize relevance, recency, and engagement).
3. **Extract transcripts** for the top 2–5 videos via `youtube.video.transcript`.
4. **Mine viewer questions and objections** via `youtube.video.comments` (cap per-video comment limit to keep context focused).
5. **Attribute every quote** to its exact video URL; treat `no_result` when captions or comments are disabled as a valid finding.

## Output template

```markdown
# YouTube Research Brief: [Topic]

## Recurring viewer pain points & unanswered questions
1. [Pain point / question] — observed in [video URL]
2. [Pain point / question] — observed in [video URL]

## Video breakdown
| Video title | Channel & date | Views | Key angles from transcript | URL |
| --- | --- | --- | --- | --- |
| [title] | [channel, date] | [views] | [summary or `no_result` if no captions] | [verbatim URL] |

## Notable verbatim viewer quotes
- "[exact comment]" — [video URL]
```

## Gotchas

- Check whether `youtube.video.transcript` and `youtube.video.comments` expect a video ID or full URL via `inspect` before calling.
- Disabled captions or comments legitimately return `no_result` — move on to the remaining selected videos instead of retrying the same video.
