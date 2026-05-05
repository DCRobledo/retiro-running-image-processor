# RR Image Processing Tool

A photo processing pipeline for **Retiro Running** club that automatically selects and edits the best photos from race events for Instagram publication.

## What Does This Tool Do?

This tool helps running club photographers process large batches of race photos by:

1. **Smart Photo Selection**: Uses AI to analyze each photo and select only the best ones based on composition, faces, and Instagram potential
2. **Automatic Editing**: Detects people and faces in photos, applies smart cropping for Instagram's square format, and adds professional color grading
3. **Batch Processing**: Process dozens of photos at once instead of editing each one manually

## Features

- Drag-and-drop image upload
- AI-powered photo filtering using GPT-4o-mini
- Person and face detection using TensorFlow.js
- Smart cropping optimized for Instagram (1080x1080)
- Professional color grading with vignette effect
- Download all edited photos as a ZIP file

---

## Use Case Example

**Scenario**: You just photographed a marathon with 200+ photos and need to select and edit the best 20 for Instagram.

### Step 1: Prepare Your Selection Criteria

Create a text file (e.g., `prompt.txt`) describing what makes a good photo:

```
Select photos that show:
- Runners with visible faces and open eyes
- Good composition (not cut off at awkward angles)
- Action shots showing movement
- Clear, non-blurry images
- Prefer photos with the Retiro Running logo visible

Reject photos with:
- Backs of heads only
- Blurry or out-of-focus subjects
- Poor lighting or overexposed areas
- Awkward cropping of people
```

### Step 2: Upload and Process

1. Open the tool in your browser
2. Click "Upload images" and select your race photos (JPG/PNG)
3. Upload your `prompt.txt` file as the selection prompt
4. Click "Run pipeline"
5. Wait for processing (AI analysis + editing)
6. Click "Download edited" to get your Instagram-ready photos

### Step 3: Review Results

- **Uploaded**: All photos you uploaded
- **Filtered**: Photos that passed AI selection
- **Edited**: Final Instagram-ready photos (cropped + color graded)

---

## Local Setup Guide (For Non-Technical Users)

### Quick Start (Easiest Method)

We've created launcher scripts that handle everything automatically!

#### Step 1: Install Node.js (One-Time Setup)

1. Go to [https://nodejs.org](https://nodejs.org)
2. Click the big green button that says "LTS" (Long Term Support)
3. Run the downloaded installer and click "Next" through all steps
4. **Restart your computer** after installation

#### Step 2: Download This Project

1. On this GitHub page, click the green **"Code"** button
2. Click **"Download ZIP"**
3. Extract the ZIP file to a folder (e.g., your Desktop)

#### Step 3: Run the App

- **Windows**: Double-click `start-app.bat`
- **Mac**: Double-click `start-app.command`
  - If Mac asks for permission, right-click the file, select "Open", then click "Open" again

The script will:
1. Check if Node.js is installed
2. Install dependencies automatically (first time only)
3. Ask you to add your API keys (first time only)
4. Start the app and open your browser

#### Step 4: Get Your OpenAI API Key

The first time you run the app, it will ask for your API key:

1. Go to [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)
2. Create an account or sign in
3. Click "Create new secret key"
4. Copy the key (starts with `sk-...`)
5. Paste it into the `.env.local` file that opens automatically
6. Save the file and continue

That's it! The app will open in your browser at [http://localhost:3000](http://localhost:3000)

---

### Manual Setup (Alternative Method)

If the launcher scripts don't work, follow these manual steps:

#### 1. Install Node.js
Same as above - download from [nodejs.org](https://nodejs.org) and install.

#### 2. Download and Extract the Project
Same as above.

#### 3. Configure API Keys

1. In the project folder, find `.env.example`
2. Make a copy and rename it to `.env.local`
3. Open `.env.local` with a text editor
4. Add your OpenAI API key:
   ```
   OPENAI_API_KEY=sk-your-actual-key-here
   ```
5. Save the file

#### 4. Install Dependencies

1. Open a terminal/command prompt:
   - **Windows**: Press `Win + R`, type `cmd`, press Enter
   - **Mac**: Open "Terminal" from Applications > Utilities
2. Navigate to the project folder:
   ```bash
   cd Desktop/retiro-running-image-processor
   ```
3. Run:
   ```bash
   npm install
   ```

#### 5. Start the Tool

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

**To stop**: Press `Ctrl + C` in the terminal.

**To start again**: Run `npm run dev` or double-click the launcher script.

---

## Troubleshooting

### "npm is not recognized"
Node.js wasn't installed correctly. Restart your computer and try again, or reinstall Node.js.

### "OPENAI_API_KEY is not set"
Make sure you created the `.env.local` file (not `.env.example`) and added your API key.

### "Port 3000 is already in use"
Another program is using that port. Run on a different port:
```bash
npm run dev -- -p 3001
```
Then open [http://localhost:3001](http://localhost:3001) instead.

### Photos not uploading
Make sure your photos are JPG or PNG format. Other formats are not supported.

### AI filtering not working
Check that your OpenAI API key is valid and has available credits at [https://platform.openai.com/usage](https://platform.openai.com/usage).

---

## Technical Details

Built with:
- [Next.js](https://nextjs.org) - React framework
- [AI SDK](https://ai-sdk.dev) - AI integration
- [TensorFlow.js](https://www.tensorflow.org/js) - Person/face detection
- [Sharp](https://sharp.pixelplumbing.com) - Image processing

Uploaded and processed images are stored on the local filesystem under `.data/<sessionId>/{input,filtered,edited,debug,meta}/`. Override the location by setting `STORAGE_DIR` in `.env.local`.

## Development

This project is linked to [v0](https://v0.app) for continued development:

[Continue working on v0](https://v0.app/chat/projects/prj_m7sBgEaAD1IE9u9Hxjh4Vc5H9vZw)

## License

Copyright 2026 Daniel Cano Robledo / Retiro Running. See [LICENSE](LICENSE) for details.
