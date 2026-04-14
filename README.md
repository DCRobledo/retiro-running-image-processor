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

### What You Need

1. **A computer** (Windows, Mac, or Linux)
2. **Node.js** - A program that runs the tool
3. **An OpenAI API key** - For the AI photo selection feature

### Step-by-Step Installation

#### 1. Install Node.js

1. Go to [https://nodejs.org](https://nodejs.org)
2. Click the big green button that says "LTS" (Long Term Support)
3. Run the downloaded installer
4. Click "Next" through all the steps
5. Restart your computer after installation

#### 2. Download This Project

**Option A - Download as ZIP:**
1. On this GitHub page, click the green "Code" button
2. Click "Download ZIP"
3. Extract the ZIP file to a folder (e.g., `Desktop/retiro-running-image-processor`)

**Option B - Using Git (if you have it installed):**
```bash
git clone https://github.com/DCRobledo/retiro-running-image-processor.git
cd retiro-running-image-processor
```

#### 3. Get an OpenAI API Key

1. Go to [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)
2. Create an account or sign in
3. Click "Create new secret key"
4. Copy the key (starts with `sk-...`)
5. Keep this key safe - you'll need it in the next step

#### 4. Configure the Project

1. In the project folder, find the file named `.env.example`
2. Make a copy of it and rename it to `.env.local`
3. Open `.env.local` with a text editor (Notepad, TextEdit, etc.)
4. Replace `your_openai_api_key_here` with your actual OpenAI API key:
   ```
   OPENAI_API_KEY=sk-your-actual-key-here
   ```
5. Save the file

#### 5. Install Dependencies

1. Open a terminal/command prompt:
   - **Windows**: Press `Win + R`, type `cmd`, press Enter
   - **Mac**: Open "Terminal" from Applications > Utilities
2. Navigate to the project folder:
   ```bash
   cd Desktop/retiro-running-image-processor
   ```
   (adjust the path to where you extracted the project)
3. Run this command:
   ```bash
   npm install
   ```
4. Wait for it to finish (may take a few minutes)

#### 6. Start the Tool

1. In the same terminal, run:
   ```bash
   npm run dev
   ```
2. Wait until you see "Ready" in the terminal
3. Open your web browser and go to: [http://localhost:3000](http://localhost:3000)

#### 7. Use the Tool

The tool is now running! Follow the use case example above to process your photos.

**To stop the tool**: Press `Ctrl + C` in the terminal window.

**To start it again later**: Open terminal, navigate to the folder, run `npm run dev`.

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
- [Vercel Blob](https://vercel.com/docs/storage/vercel-blob) - File storage

## Development

This project is linked to [v0](https://v0.app) for continued development:

[Continue working on v0](https://v0.app/chat/projects/prj_m7sBgEaAD1IE9u9Hxjh4Vc5H9vZw)

## License

Copyright 2026 Daniel Cano Robledo / Retiro Running. See [LICENSE](LICENSE) for details.
