# DM Cleanup for Slack: bulk delete your Slack messages

Bulk delete your own messages from a Slack direct message (DM): the whole history, your thread replies, and files you shared there, or only the ones you pick. Free and open source.

It's a single web page. Nothing to install, no server, no sign-up. Your Slack token stays in your browser tab and is sent only to Slack.

## Two ways to use it

- **Online:** open **[dkdineshkumar007.github.io/slack-dm-cleanup](https://dkdineshkumar007.github.io/slack-dm-cleanup/)**. Nothing to download.
- **On your computer:** click the green **Code** button, then **Download ZIP**. Unzip it and double-click `index.html` to open it in your browser. That one file is the whole tool, so you can also open [`index.html`](index.html) here and click the download button to save just that file.

Both work the same way. The downloaded copy keeps working even if this page goes away.

---

## How it works

1. **Connect.**
   - *Create your private Slack app (once, about 2 minutes).* Slack only allows bulk deleting through an app you own. The page's **Open Slack** button opens Slack's "Create app" screen with the settings filled in. Pick your workspace, click **Create**, then **Install** and **Allow**, and copy the **User OAuth Token** (it starts with `xoxp-`). Already have an app? The page lists the [six permissions](#permissions-the-slack-app-needs) it needs.
   - *Paste your token* and click **Connect to Slack**.
2. **Choose.** Pick the person from your direct messages (or type a conversation ID). The side panel shows who you're connected as and checks the app's permissions, naming any that are missing.
3. **Review.** Every message you sent there, thread replies included, grouped by day. Everything is ticked at first. Search, pick dates, or show only main messages, thread replies or flagged ones, and untick anything you want to keep. The summary shows how many items will be deleted.
4. **Delete.** A last check asks you to type `DELETE`. Then a progress screen shows the percentage, the time left and what it's deleting right now. You can stop at any time and carry on later.

**Finish up:** scan again to check, switch off the token, and delete the app in Slack.

The page also flags messages that look like they contain a password, key or token.

## Is it safe?

- **One file you can read.** All the code is in [`index.html`](index.html). There are no outside scripts, fonts, analytics or trackers.
- **It can only talk to Slack.** The page's security policy blocks every connection except `https://slack.com`.
- **Nothing is saved.** The token lives in the tab's memory and is gone when you close it. Nothing is written to your browser's storage.
- **Nothing is deleted until you type `DELETE`.** And only the messages you left ticked.
- **Switch it off afterwards.** The last step cancels the token, and you then delete the app in Slack.

### Permissions the Slack app needs

Add all six under **OAuth & Permissions → User Token Scopes** (not Bot Token Scopes). If you create the app from the page's link or from [`slack-app-manifest.json`](slack-app-manifest.json), they're already there.

| Permission | Why |
|---|---|
| `im:read` | List your direct messages so you can pick one |
| `users:read` | Show people's names instead of IDs |
| `im:history` | Read the conversation to find your messages |
| `chat:write` | Delete your messages (Slack bundles delete with send; the page never sends anything) |
| `files:read` | Find files you uploaded to the conversation |
| `files:write` | Delete those files |

**Already have an app** (for example, one you made by hand with fewer permissions)? Add the missing ones, click **Reinstall**, then **Allow**, and copy the User OAuth Token again. The old token doesn't pick up new permissions.

After you connect, the page checks the token and shows each permission as **Yes**, **Missing**, or **Checked when scanning/deleting**. It checks the read permissions with harmless one-item reads; `chat:write` and `files:write` can't be checked without deleting something, so they show up when you delete.

## Good to know

- **Only your own messages.** The other person's messages stay unless they delete them.
- **Deleting is permanent** and removes the messages for both of you.
- **Your workspace may keep copies.** Paid Slack plans can keep messages for legal or compliance reasons, and admins can export them. This tool can't change that.
- **Free Slack plan:** you can only see, and so only delete, roughly the last 90 days.
- **Speed:** Slack allows about 50 deletions a minute, so 3,000 messages take about an hour. Keep the tab open.
- **Leaked passwords or keys:** deleting the message doesn't make them safe. Change them.
- **Files** are deleted only if you uploaded them and they aren't shared anywhere else.
- **Group DMs and channels** aren't supported yet. You can type any conversation ID you're in, but the tool is built and tested for one-to-one DMs.

## Common questions

**How do I delete all my messages in a Slack DM?**
Slack itself only lets you delete messages one at a time. Open this tool, connect it with your own Slack app's token, pick the person, and leave everything ticked. It deletes them all, thread replies included.

**Can I bulk delete Slack messages without being an admin?**
Yes, for your own messages, as long as your workspace lets members delete what they sent (most do).

**Can it delete the other person's messages?**
No. Slack only lets you delete your own.

**Does it work on the free Slack plan?**
Yes, for the messages you can still see there, roughly the last 90 days.

**Does anyone else see my messages or token?**
No. There's no server: the page runs in your browser and talks only to Slack.

## If something goes wrong

| You see | What to do |
|---|---|
| "Couldn't reach Slack", or Connect seems to do nothing | Open `index.html` in a normal browser (Chrome, Edge, Firefox, Safari), not inside another app's preview window, and check your internet connection. |
| A permission shows **Missing** after Connect, or "Couldn't list your direct messages … im:read" | Your app was made without all six permissions. Add the missing ones (see [Permissions](#permissions-the-slack-app-needs)), reinstall, copy the new token and connect again. Without `im:read` you can still type the conversation ID. |
| "Request to install" in Slack | Your workspace needs an admin to approve apps. Ask them, or use a workspace where you can install apps. |
| "That's a bot token" | Copy the **User OAuth Token** (`xoxp-`), not the Bot token (`xoxb-`) or an App-level token (`xapp-`). |
| "The app is missing the … permission" | Add that permission under **OAuth & Permissions → User Token Scopes**, click **Reinstall**, and copy the token again. |
| "Your workspace may only allow admins to delete messages" | Your workspace has turned off message deletion for members. Only an admin can change that. |
| "Your workspace's retention settings don't allow deleting messages" | Same: an admin setting. |
| It stopped part way | Click **Scan again**; it finds what's left. Then delete again. |
| The "Create app" link didn't fill in the settings | Choose **From a manifest**, then copy the settings from the page (or from `slack-app-manifest.json`) and paste them. |

## Put it on GitHub Pages

1. Create a public repository and add these files.
2. In the repository, go to **Settings → Pages**, set **Source** to **Deploy from a branch**, pick `main` and `/ (root)`, and save.
3. After a minute the page is live at `https://<your-github-name>.github.io/<repository-name>/`.

## For developers

```
index.html                 the whole tool: page, styles, and two scripts
                           (#core talks to Slack and has no page code, so it can be tested on its own)
slack-app-manifest.json    the Slack app settings the page links to
social-preview.png         the picture shown when the link is shared
sitemap.xml                tells search engines where the page is
test/run-tests.mjs         tests the Slack logic against a fake Slack
```

Run the tests (Node 18 or newer, no packages needed):

```
node test/run-tests.mjs
```

How it talks to Slack: form-encoded `POST`s to `https://slack.com/api/<method>` with the token in the body, which Slack accepts from any web page. It reads with `conversations.history` and `conversations.replies` (including threads whose first message was deleted), finds files with `files.list`, deletes with `chat.delete` and `files.delete`, and waits whenever Slack answers `429` with `Retry-After`.

Ideas that would fit: group DMs and channels, exporting your messages to a file before deleting, and resuming automatically after a reload.

## License

MIT. See [LICENSE](LICENSE).

Not made by or affiliated with Slack. "Slack" is a trademark of Slack Technologies, LLC.
