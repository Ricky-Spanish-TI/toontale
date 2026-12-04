# ToonTale

Tell a story in your own words. ToonTale writes a short cartoon script, shows you what it looked up, and makes a video you can save or send from your phone.

You do not pay anything. There is no shop and no subscription.

## What you need

One free key from Google, and nothing else.

Pictures, the voice, and the film do not need a key.

| Piece | What it is | Do you pay? |
| --- | --- | --- |
| The story and the research | Google Gemini, with Google Search when the free model allows it | No. Stay on the free plan. |
| Backup research | Wikipedia, if Google Search is not on the free key | No. No key. |
| The pictures | [Pollinations](https://image.pollinations.ai) cartoon pictures | No. No key. A small mark sits in the corner. |
| The voice | A computer voice (South African English, or Afrikaans if the story is in Afrikaans) | No. No key. |
| The film | The pictures slowly zoom and pan, with words on the screen, joined into one MP4 | No. |

A cartoon with 3 pictures usually takes about 2 or 3 minutes. The free picture service allows one new picture at a time, with a short wait between them. That wait is why it is not instant. It is still free.

Google's free plan has a daily limit. If you hit it, the app says so. Wait and try again later. You are not charged.

Do not turn on billing in Google. If a page asks for a credit card, skip it.

## Get the free key

1. Open [Google AI Studio](https://aistudio.google.com/apikey) on a computer.
2. Sign in with a Google account.
3. Create an API key.
4. If Google asks you to add a card or turn on billing, stop. You do not need that.
5. Copy the key. It looks like a long password. Do not send it to anyone else.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer, and ffmpeg.

On Ubuntu or Debian:

```bash
sudo apt install ffmpeg
```

Then, in this folder:

```bash
npm install
cp .env.example .env.local
```

Open `.env.local` and put your key on this line:

```
GEMINI_API_KEY=paste-the-key-here
```

Start the app:

```bash
npm run dev
```

On the computer, open http://localhost:43123

## Open it on your phone

This is the easy way. The computer and the phone join the **same Wi-Fi**.

1. Leave the app running on the computer.
2. Find the computer's Wi-Fi address.
   - Windows: open Command Prompt and type `ipconfig`. Use the IPv4 address.
   - Mac: System Settings, then Wi-Fi, then Details.
   - Linux: type `hostname -I` and use the first number.
3. On the phone, open `http://` that address, then `:43123`. For example `http://192.168.1.20:43123`.
4. In Chrome, you can use **Speak instead** and talk the story.
5. When the film is ready, tap **Save video** or **Share**. Share is the easy way to send it on WhatsApp.

If the phone cannot open the page, the computer's firewall may be blocking it. Allow port 43123.

You can also tap the browser menu and choose **Add to Home screen**. It then opens like a small app.

## Put it on the internet for free

A home Wi-Fi link only works when the phone is on that Wi-Fi. For a link that works anywhere, use a free [Render](https://render.com) web service. This project includes a `render.yaml` file so Render knows it is a free Docker site.

1. Make a free Render account.
2. In the dashboard, choose **New**, then **Blueprint**.
3. Connect the git repository that contains this project. Render reads `render.yaml`.
4. When it asks for `GEMINI_API_KEY`, paste the free Google key. Leave billing off in Google. Do not put the key in the code.
5. Wait until the service says it is live. Open the `onrender.com` link on the phone.

The free service sleeps after about 15 minutes with nobody using it. The first open after a sleep can take a minute. Tap **Save video** so a copy is on the phone. The service only has a temporary disk, so films disappear when it sleeps or restarts.

Working files for a film (pictures, voice, and the pieces) are kept in `/tmp` and deleted as soon as the MP4 is ready. Only the finished film stays, and only until the service sleeps.

If the link is public, add an environment variable named `APP_PASSWORD` in the Render dashboard and set a password. Then only people with that password can use your free Google limit. On the phone they type it once.

If you use Docker yourself:

```bash
docker build -t toontale .
docker run -p 10000:10000 -e GEMINI_API_KEY=paste-the-key-here toontale
```

Then open http://localhost:10000. The app listens on `0.0.0.0` and on the `PORT` it is given. When `PORT` is not set, it uses port **10000**. Render sets `PORT` for you, so you do not type a start command there.

## How to use it

1. Type what the cartoon should be about, or tap **Speak instead**.
2. Pick a look (storybook, comic, or clay) and a shape (tall for a phone, or wide).
3. Tap **Make the storyboard**. You will see a short note about what was looked up, with links.
4. Change any words you want. What we hear is also the words written on the screen.
5. Tap **Make the video** and wait. You can leave the page. The film stays under **My videos**.
6. Tap **Save video** or **Share**.

The voice is a computer, not a person.

Don't type private secrets. The free picture service can keep the picture description.

On your own computer the last few films sit in `/tmp/toontale`. Removing one in **My videos** deletes that copy. On Render they disappear when the free service sleeps.

## If something goes wrong

- **The story writer is switched off.** The Google key is missing. Add it to `.env.local` and start the app again.
- **Google didn't accept the key.** Check for a stray space, and leave billing off.
- **The free daily limit is used up.** Wait. It did not cost anything.
- **A picture was refused.** Soften that scene and tap Try again.
- **The picture drawer is resting.** That is normal. The page counts down the seconds.
- **The film file is gone.** The free host forgot it, or the app restarted. Tap Try again. It is still free.

## For a helper

The story model is `gemini-2.5-flash`. It is free and can use Google Search (about 500 searches a day on the free plan). Google has said this model name changes after 1 December 2026. If Search stops working, the app looks the facts up on Wikipedia instead and says so. You can set `GEMINI_MODEL` to `gemini-2.5-flash-lite` or `gemini-3.5-flash-lite`. The app never turns on a paid Search tool for the newer models.

The voice name can be changed with `TTS_VOICE`. The picture step is in `src/lib/images.ts`. The zoom, captions, and final MP4 are in `src/lib/render.ts`.

The caption font is Liberation Sans, bundled under the SIL Open Font License. See `assets/fonts/OFL.txt`.
