# Rise Review

[**Open Rise-Review.js**](./Rise-Review.js) · [View raw script](https://raw.githubusercontent.com/shalakolee/securityeducation-com-answers/main/Rise-Review.js)

Rise Review is a standalone JavaScript overlay for compatible Articulate Rise lessons on SecurityEducation.com. It highlights suggested answers, draws connections between matching cards and lets you save pages for review. Run it from your browser’s developer console. No extension, build step or API key is required.

## Open the page console

Use the developer tools for the course tab. The shortcuts below open the page console in modern desktop browsers.

| Browser | Windows or Linux | macOS |
| --- | --- | --- |
| [Chrome](https://developer.chrome.com/docs/devtools/shortcuts) or [Edge](https://learn.microsoft.com/en-us/microsoft-edge/devtools/shortcuts/) | Ctrl + Shift + J | Command + Option + J |
| [Firefox Web Console](https://source.firefox.dev/docs/devtools-user/keyboard_shortcuts/index.html) | Ctrl + Shift + K | Command + Option + K |
| [Safari Web Inspector](https://webkit.org/web-inspector/enabling-web-inspector/) | — | Command + Option + I, then select **Console** |

In Safari, first enable **Safari → Settings → Advanced → Show features for web developers**. In other desktop browsers, look for **Developer Tools → Console**. Browser settings, player versions and frame access can affect which features work.

## Run Rise Review

1. Open [Rise-Review.js](./Rise-Review.js), review the code and copy the complete [raw script](https://raw.githubusercontent.com/shalakolee/securityeducation-com-answers/main/Rise-Review.js).
2. Open your course, wait for the lesson to appear and open the page console using the table above.
3. **Target the lesson frame** in the developer tools’ frame or JavaScript context selector. Look for a URL containing `/scormcontent/index.html`. If several match, choose the one containing `#/lessons/`. In Chrome and Edge, the selector usually says **top**. In Firefox, use the [iframe picker](https://source.firefox.dev/docs/devtools-user/working_with_iframes/index.html).
4. Enter `location.pathname` to confirm the selected frame. The lesson path should end in `/scormcontent/index.html`.
5. Paste the whole script into the console and press **Enter**. Look for **Rise Review** in the lower-left corner of the lesson. The **Guide** count appears when the course data loads.

The script can also find the lesson from a same-origin module frame. The outer training portal usually runs on a different origin, which prevents it from reading the lesson directly.

Run the script again after a full reload or when a new module replaces the lesson frame. Running it twice replaces the existing panel and keeps your saved pages.

## Use the overlay

| Tab | What you can do |
| --- | --- |
| **Current** | Review the visible activity, copy its text, save a snapshot, or use the circular arrow to refresh detection. |
| **Guide** | Search the loaded module's indexed questions and sorting cards. Expand an entry to see the associated responses and any available feedback. |
| **Saved** | Revisit saved snapshots, download JSON or CSV, or clear saved records after confirmation. |

Drag the dark header to move the panel. Use **Switch sides** to dock it on the other side, **Minimize** to keep the highlights visible, or **×** to remove the overlay and its markings.

### Activity controls

- **Choices and scenarios** — Green highlights mark the responses identified by the course data. Multiple-response questions can have several highlights. You select and submit responses yourself.
- **Sorting** — Read **Drag to** and move the current card to the indicated category. The destination updates when the next card appears.
- **Matching** — Follow the green arrows or pair the numbered badges. Hover over a card or a row in the panel to isolate one connection. **Show matching arrows** turns the markings on or off. When the cards are too close for an arrow, use the numbers.
- **Video** — Bring the video into view and choose **1×**, **2×**, **4×**, **6×**, or **10×**. **Restore** returns to the previous speed. The player may limit the speed or mute audio. The timer estimates playback time only. The course determines completion.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `Rise Review: no accessible Rise lesson` | Wait for the lesson to load, select the lesson frame in the Console, and run the script again. |
| The Guide shows **!** | Open **Guide** to read the status. Return to **Current** and refresh. The module may use an unsupported format. |
| A question has no highlight | Scroll the prompt and choices into view together. Check the Guide if the script cannot identify a unique match. |
| A matching arrow is missing | Bring both cards into view and check that **Show matching arrows** is on. Duplicate labels can prevent a unique match. |
| Saved pages are missing | Check the browser profile and module host. Browser storage can differ between hosts and private sessions. |

## Compatibility and data

The script targets HTTPS lesson frames on numbered hosts such as `custom-module-01.ws01-securityeducation.com` with paths ending in `/scormcontent/index.html`. It reads supported Rise data embedded in the lesson or requests the language file from the same course origin. Other SCORM players, image-only questions, and fill-in-the-blank activities may not work.

Use it only where you have permission. The script does not automatically submit answers or write completion records. It does not send course content to this repository or to an external AI service.

**Save page** stores lesson text, choices, and related review data in the lesson origin's browser storage. **Clear all** removes all Rise Review snapshots in that storage area, including those from other courses. Export first if you need a backup. Keep exports, course URLs, and screenshots containing private information out of public issues.
