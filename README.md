# Behance to PDF

Convert any Behance project into a beautifully formatted PDF document.

![Behance to PDF](https://img.shields.io/badge/Behance-to--PDF-blue)

## Features

- 🎨 **High Quality** - Full resolution images preserved in the final PDF
- ⚡ **Fast Processing** - Projects converted in under a minute
- 🔒 **Private & Secure** - No data stored, direct download
- 🆓 **Free** - No API costs, runs locally with Puppeteer

## How It Works

1. Paste any Behance project URL
2. Click "Generate PDF"
3. Download your PDF

The application uses Puppeteer (headless Chrome) to:
- Load the Behance project page
- Scroll to load all lazy-loaded images
- Clean up unnecessary UI elements
- Generate a clean PDF of the project content

## Installation

```bash
# Install dependencies
npm install

# Start the server
npm start
```

The server will start at `http://localhost:3000`

## Requirements

- Node.js 18 or higher
- ~400MB disk space for Chromium (downloaded by Puppeteer)

## Tech Stack

- **Backend**: Express.js
- **PDF Generation**: Puppeteer (Headless Chrome)
- **Frontend**: Vanilla HTML/CSS/JS

## API Endpoints

### POST /api/generate-pdf

Generate a PDF from a Behance URL.

**Request Body:**
```json
{
  "url": "https://www.behance.net/gallery/123456789/Project-Name"
}
```

**Response:** PDF file download

### GET /api/health

Health check endpoint.

## URL Format

Valid Behance URLs follow this pattern:
```
https://www.behance.net/gallery/{project-id}/{project-name}
```

## License

MIT

## Disclaimer

This tool is for personal use. Please respect copyright and Behance's Terms of Service when downloading content.
