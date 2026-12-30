# Job Answer Assistant

A lightweight, single-page web app (plain HTML, CSS, and JavaScript) that runs smoothly on 2GB RAM computers. It helps you write honest, natural job application answers using only facts from your own profile.

Your API key, profile, and history are stored **only in your browser** (`localStorage`). Nothing is stored in the code or on GitHub.

## Step 1: Get a Free API Key

Choose either provider:
- **Google Gemini:** Go to [Google AI Studio](https://aistudio.google.com/app/apikey), sign in, click **Create API key**, and copy it.
- **Groq:** Go to [Groq Console](https://console.groq.com/keys), sign in, click **Create API Key**, and copy it.

## Step 2: Upload to GitHub

1. Create a new public repository on GitHub (for example, `job-answer-assistant`).
2. Click **Add file → Upload files**.
3. Drag and drop `index.html`, `style.css`, `app.js`, and `README.md`.
4. Click **Commit changes**.

## Step 3: Turn on GitHub Pages

1. Open your repository **Settings**.
2. In the left sidebar, click **Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Select branch **main** and folder **/ (root)**, then click **Save**.
5. Wait ~1 minute and refresh the page to get your live link.

## First-Time Use

1. Open your live link.
2. Click **Settings**, pick Gemini or Groq, paste your API key, and click **Save Settings**.
3. Fill in **1. My Profile** and click **Save Profile**.