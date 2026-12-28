---
name: social-ad-spy
description: "Analyze a competitor's active Meta Ad Library creatives, top TikTok videos and spoken transcripts, and Instagram posts. Use when the user asks for ad creative teardowns, social competitor analysis, paid ad research, or short-form video hook analysis, even without mentioning duang."
---

# Social & Ad Competitor Spy

Analyze a brand's paid creatives and organic short-form video hooks. Uses the `duang` skill for calling, auth, async polling, and error recovery.

## Workflow

1. **Inspect** the target capabilities before calling:
   - `tiktok.user.videos`
   - `tiktok.video.transcript`
   - `instagram.user.posts`
   - `ads.meta.search`
2. **Pull organic baselines** with `tiktok.user.videos` and `instagram.user.posts` (start with 5–10 recent or top posts per handle).
3. **Extract spoken hooks** from the top 2–3 performing TikTok videos via `tiktok.video.transcript`.
4. **Inspect active paid ads** via `ads.meta.search` using the brand name or landing domain.
5. **Verify quotes and URLs**: quote verbatim ad copy and transcript excerpts; treat `no_result` (for instance, no active Meta ads) as a valid finding.

## Output template

```markdown
# Social & Ad Teardown: [Brand]

## Repeating hooks & value propositions
- [Top 3 observed creative angles with evidence]

## Top organic content
| Platform | Post / video URL | Engagement | Opening hook / verbatim excerpt |
| --- | --- | --- | --- |
| TikTok | [URL] | [views/likes] | "[first-line transcript quote]" |
| Instagram | [URL] | [likes/comments] | "[caption excerpt]" |

## Active Meta ads
| Ad / landing URL | Format | Verbatim primary copy / CTA | Status / observation |
| --- | --- | --- | --- |
| [URL] | [video/image/carousel] | "[quote]" | [notes or `no_result`] |
```

## Gotchas

- Confirm exact TikTok and Instagram handles before calling — brand names often differ from social handles.
- Social scraping capabilities can be asynchronous; submit independent profile and ad searches with `wait_s: 0` (CLI: `--no-wait`) and poll each `call_id`.
